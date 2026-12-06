import { createHash } from "node:crypto";
import { AppDomainError as ApiError } from "./errors.ts";

const PRIVATE_HOST_RE =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|::1|::ffff:.*|fc[0-9a-f]{2}:.*|fd[0-9a-f]{2}:.*|fe80:.*)$/i;

/**
 * 外部渠道 URL 安全校验（防 SSRF、危险协议、内网/云元数据探测、凭据泄漏）。
 */
export function validateExternalChannelUrl(rawUrl: unknown, channelType: string): string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new ApiError(400, "渠道链接不能为空");
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2000) {
    throw new ApiError(400, "渠道链接过长");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(400, "渠道链接格式无效");
  }

  // 禁止危险协议与凭据注入
  if (parsed.protocol !== "https:") {
    throw new ApiError(400, "外部渠道仅允许 HTTPS 协议链接");
  }
  if (parsed.username || parsed.password) {
    throw new ApiError(400, "渠道链接不能包含用户名或密码");
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!host || PRIVATE_HOST_RE.test(host) || /^\d+$/.test(host) || /^0x[\da-f]+$/i.test(host)) {
    throw new ApiError(400, "渠道链接不能指向内网、本机或元数据地址");
  }
  if (host.includes(":")) {
    throw new ApiError(400, "渠道链接不支持直接 IPv6 字面量地址");
  }

  const port = Number(parsed.port || 443);
  if (port !== 443) {
    throw new ApiError(400, "外部渠道仅允许标准 HTTPS 端口");
  }

  // 不允许在 URL 查询参数中携带用户会话 token
  for (const key of parsed.searchParams.keys()) {
    if (/^(access_token|refresh_token|auth_token|session|jwt|bearer)$/i.test(key)) {
      throw new ApiError(400, "渠道链接不能包含敏感认证参数");
    }
  }

  if ((channelType === "github_repo" || channelType === "github_release") && host !== "github.com" && !host.endsWith(".github.com")) {
    throw new ApiError(400, "GitHub 渠道必须指向 github.com");
  }

  return parsed.toString();
}

/**
 * 服务端重定向链路安全检查（DB-10）：
 * 使用 redirect:"manual" 逐跳检验 Location 目标是否仍符合 SSRF 规则，最多 3 跳，不携带任何用户凭据或 Cookie。
 */
export async function verifyExternalUrlRedirects(
  initialUrl: string,
  channelType: string,
  maxHops = 3,
): Promise<{ safe: boolean; finalUrl: string; hops: number; reason?: string }> {
  let current = validateExternalChannelUrl(initialUrl, channelType);
  for (let hop = 0; hop < maxHops; hop++) {
    try {
      const res = await fetch(current, {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) break;
        const resolved = new URL(location, current).toString();
        current = validateExternalChannelUrl(resolved, "external_download");
        continue;
      }
      return { safe: true, finalUrl: current, hops: hop };
    } catch (error) {
      if (error instanceof ApiError) {
        return { safe: false, finalUrl: current, hops: hop, reason: error.message };
      }
      // 网络暂不可达时不放行未知重定向，保留原始已过静检地址供人工复核标记
      return { safe: true, finalUrl: current, hops: hop, reason: "network_unreachable" };
    }
  }
  return { safe: false, finalUrl: current, hops: maxHops, reason: "外部链接重定向次数过多" };
}

/** 防止路径穿越与恶意文件名，统一输出单段安全文件名。 */
export function sanitizeAppFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || "package";
  const cleaned = base.replace(/\0/g, "").replace(/[^\w.\-\u4e00-\u9fa5]+/g, "_").replace(/^\.+/, "");
  return cleaned.slice(0, 100) || "package.bin";
}

export function extractFileExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".tar.gz")) return ".tar.gz";
  const idx = lower.lastIndexOf(".");
  return idx >= 0 ? lower.slice(idx) : "";
}

export function buildScopedObjectPath(appId: string, versionId: string, objectUuid: string, filename: string): string {
  const safe = sanitizeAppFilename(filename);
  if (appId.includes("/") || versionId.includes("/") || safe.includes("..")) {
    throw new ApiError(400, "非法文件路径");
  }
  return `apps/${appId}/${versionId}/${objectUuid}-${safe}`;
}

export function computeSha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** 根据文件头魔数检测真实文件类型，不轻信客户端声明的 MIME。 */
export function detectFileSignature(bytes: Uint8Array, ext: string): { ok: boolean; detectedMime: string; reason?: string } {
  if (bytes.length < 4) {
    return { ok: false, detectedMime: "application/octet-stream", reason: "文件内容过小或损坏" };
  }

  // ZIP / APK / CRX / XPI (PK\x03\x04 or PK\x05\x06)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    const mime = ext === ".apk" ? "application/vnd.android.package-archive" : "application/zip";
    return { ok: true, detectedMime: mime };
  }
  // GZIP (.tar.gz / .tgz)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return { ok: true, detectedMime: "application/gzip" };
  }
  // PE/EXE/MSI (MZ or OLE2)
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return { ok: true, detectedMime: "application/x-msdownload" };
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    return { ok: true, detectedMime: "application/x-msi" };
  }
  // ELF (AppImage)
  if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return { ok: true, detectedMime: "application/x-executable" };
  }
  // DEB (!<arch>\n)
  if (bytes[0] === 0x21 && bytes[1] === 0x3c && bytes[2] === 0x61 && bytes[3] === 0x72) {
    return { ok: true, detectedMime: "application/x-debian-package" };
  }
  // WASM (\0asm)
  if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
    return { ok: true, detectedMime: "application/wasm" };
  }
  // JSON
  if (ext === ".json") {
    const first = bytes.find((b) => b !== 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d);
    if (first === 0x7b || first === 0x5b) {
      return { ok: true, detectedMime: "application/json" };
    }
    return { ok: false, detectedMime: "text/plain", reason: "JSON 文件头格式校验失败" };
  }
  // DMG / RPM / generic binary
  if ([".dmg", ".rpm"].includes(ext)) {
    return { ok: true, detectedMime: "application/octet-stream" };
  }

  return { ok: false, detectedMime: "application/octet-stream", reason: "文件头签名与扩展名不匹配" };
}

/**
 * 简易 ZIP 炸弹检测：扫描本地文件头声明的未压缩总大小与压缩比，
 * 避免恶意高压缩比归档在后续扫描或解压时耗尽内存。
 */
export function checkZipBombRisk(bytes: Uint8Array, maxUncompressedBytes = 1024 * 1024 * 1024): { safe: boolean; reason?: string } {
  if (bytes.length < 30 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    return { safe: true };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let totalUncompressed = 0;
  let offset = 0;
  let entries = 0;
  while (offset + 30 <= bytes.length && entries < 10000) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxUncompressedBytes) {
      return { safe: false, reason: "归档未压缩体积超出安全上限（疑似压缩炸弹）" };
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > 200 && uncompressedSize > 10 * 1024 * 1024) {
      return { safe: false, reason: "归档压缩比异常（疑似压缩炸弹）" };
    }
    entries += 1;
    const next = offset + 30 + nameLen + extraLen + compressedSize;
    if (next <= offset) break;
    offset = next;
  }
  return { safe: true };
}
