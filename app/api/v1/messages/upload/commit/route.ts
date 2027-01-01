import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { resolveDmSenderPolicy } from "@/lib/server/dm-retention";
import { dmFileExtension, dmKindFromName, dmKindLabel, formatDmBytes } from "@/lib/dm-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADER_SAMPLE_BYTES = 64;
const KNOWN_SIGNATURE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "pdf", "doc", "docx"]);
const DANGEROUS_INLINE_EXTENSIONS = new Set([
  "html", "htm", "xhtml", "svg", "svgz", "xml", "js", "mjs", "cjs", "css", "php", "jsp", "asp", "aspx",
]);

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  tar: "application/x-tar",
  gz: "application/gzip",
  xz: "application/x-xz",
  bz2: "application/x-bzip2",
  apk: "application/vnd.android.package-archive",
  apks: "application/octet-stream",
  xapk: "application/octet-stream",
  apkm: "application/octet-stream",
  aab: "application/octet-stream",
  exe: "application/vnd.microsoft.portable-executable",
  msi: "application/x-ms-installer",
  msix: "application/msix",
  appx: "application/appx",
  dmg: "application/x-apple-diskimage",
  pkg: "application/x-newton-compatible-pkg",
  deb: "application/vnd.debian.binary-package",
  rpm: "application/x-rpm",
  appimage: "application/x-executable",
  flatpak: "application/octet-stream",
  snap: "application/octet-stream",
  crx: "application/x-chrome-extension",
  xpi: "application/x-xpinstall",
  ipa: "application/octet-stream",
  hap: "application/octet-stream",
};

function asciiAt(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function looksLikeFile(bytes: Uint8Array, ext: string) {
  if (ext === "jpg" || ext === "jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (ext === "png") return bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (ext === "webp") return bytes.length >= 12 && asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "WEBP";
  if (ext === "gif") return bytes.length >= 4 && asciiAt(bytes, 0, 4) === "GIF8";
  if (ext === "pdf") return bytes.length >= 5 && asciiAt(bytes, 0, 5) === "%PDF-";
  if (ext === "docx") return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (ext === "doc") return bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  return false;
}

function safeDisplayName(name: string) {
  return (name || "文件").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "文件";
}

function toInternalStorageUrl(signedUrl: string): string | null {
  const idx = signedUrl.indexOf("/storage/v1/object/sign/");
  if (idx === -1) return null;
  const suffix = signedUrl.slice(idx + "/storage/v1".length);
  return `http://storage:5000${suffix}`;
}

function parseTotalSizeFromHeaders(res: Response): number | null {
  const contentRange = res.headers.get("content-range");
  if (contentRange) {
    const match = /\/(\d+)\s*$/.exec(contentRange);
    if (match) {
      const total = Number(match[1]);
      if (Number.isFinite(total) && total >= 0) return total;
    }
  }
  if (res.status === 200) {
    const contentLength = Number(res.headers.get("content-length") || "");
    if (Number.isFinite(contentLength) && contentLength >= 0) return contentLength;
  }
  return null;
}

async function fetchHeaderBytes(
  signedUrl: string,
): Promise<{ headBytes: Uint8Array; totalSize: number | null }> {
  const requestHeaders = { Range: `bytes=0-${HEADER_SAMPLE_BYTES - 1}` };
  let res: Response | null = null;
  const internalUrl = toInternalStorageUrl(signedUrl);
  if (internalUrl) {
    try {
      const candidate = await fetch(internalUrl, {
        headers: requestHeaders,
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
      if (candidate.ok && candidate.body) {
        res = candidate;
      } else {
        await candidate.body?.cancel().catch(() => undefined);
      }
    } catch {
      /* fall back to public URL outside docker network */
    }
  }
  if (!res) {
    const fallback = await fetch(signedUrl, {
      headers: requestHeaders,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    if (!fallback.ok || !fallback.body) {
      await fallback.body?.cancel().catch(() => undefined);
      throw new ApiError(400, "无法读取已上传的文件，请重新上传");
    }
    res = fallback;
  }

  const totalSize = parseTotalSizeFromHeaders(res);
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let collected = 0;
  try {
    while (collected < HEADER_SAMPLE_BYTES) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      const take = Math.min(value.byteLength, HEADER_SAMPLE_BYTES - collected);
      chunks.push(value.subarray(0, take));
      collected += take;
    }
    await reader.cancel().catch(() => undefined);
  } finally {
    reader.releaseLock();
  }

  const headBytes = new Uint8Array(collected);
  let offset = 0;
  for (const chunk of chunks) {
    headBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { headBytes, totalSize };
}

/**
 * 确认私聊文件预签直传落盘：
 * 仅读取对象头部 64 字节校对已知格式签名（绝不将 300MB 整包读入 Node 内存），
 * 并按发送者等级复核实际大小上限。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("dm");
    const { user } = await context(req);
    if (!user) throw new ApiError(401, "请先登录");
    await requireAbility(user.id, "dm");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const conversationId = uuid(body.conversation, "会话参数");
    const storagePath = String(body.storagePath || "").trim();
    const pathRe = new RegExp(`^${conversationId}/${user.id}/[0-9a-f-]{36}\\.[a-z0-9]{1,8}$`, "i");
    if (!pathRe.test(storagePath)) {
      throw new ApiError(400, "上传路径无效，请重新上传");
    }

    const originalName = safeDisplayName(String(body.fileName || body.name || "文件"));
    const ext = dmFileExtension(originalName);
    const pathExt = storagePath.split(".").pop()?.toLowerCase() || "";
    if (!ext || ext !== pathExt) {
      throw new ApiError(400, "文件扩展名与上传路径不一致");
    }

    const rawMimeType = typeof body.mimeType === "string" ? body.mimeType.trim().slice(0, 120) : "";
    const kind = dmKindFromName(originalName, rawMimeType);
    const mime = DANGEROUS_INLINE_EXTENSIONS.has(ext)
      ? "application/octet-stream"
      : (MIME_BY_EXT[ext] || "application/octet-stream");

    const policy = await resolveDmSenderPolicy(user.id);
    const admin = adminClient();
    const { data: room } = await admin
      .from("dm_conversations")
      .select("id,user_a,user_b")
      .eq("id", conversationId)
      .maybeSingle();
    if (!room || (room.user_a !== user.id && room.user_b !== user.id)) {
      throw new ApiError(404, "会话不存在");
    }

    const folder = `${conversationId}/${user.id}`;
    const fileKey = storagePath.split("/").pop() || "";
    const { data: objects, error: listErr } = await admin.storage
      .from("heika-chat")
      .list(folder, { limit: 100, search: fileKey });
    dbError(listErr);
    const storedObj = (objects || []).find((o) => o.name === fileKey);
    if (!storedObj) {
      throw new ApiError(404, "未找到已上传的文件，请重新上传");
    }

    const removeObject = () => admin.storage.from("heika-chat").remove([storagePath]).catch(() => undefined);
    const reportedSize = Number((storedObj.metadata as { size?: number } | undefined)?.size ?? 0);
    if (!Number.isFinite(reportedSize) || reportedSize <= 0) {
      await removeObject();
      throw new ApiError(400, "文件内容为空，请重新上传");
    }
    if (reportedSize > policy.maxBytes) {
      await removeObject();
      throw new ApiError(
        413,
        `当前会员等级单个私聊文件不能超过 ${formatDmBytes(policy.maxBytes)}（升级 Plus / Pro 可提升上限）`,
      );
    }

    let actualSize = reportedSize;
    if (KNOWN_SIGNATURE_EXTENSIONS.has(ext)) {
      const { data: signed, error: signErr } = await admin.storage
        .from("heika-chat")
        .createSignedUrl(storagePath, 120);
      dbError(signErr);
      if (!signed?.signedUrl) {
        throw new ApiError(503, "签发校验读取地址失败，请稍后重试");
      }

      let sample: { headBytes: Uint8Array; totalSize: number | null };
      try {
        sample = await fetchHeaderBytes(signed.signedUrl);
      } catch (err) {
        await removeObject();
        throw err;
      }

      if (sample.totalSize !== null) {
        if (sample.totalSize <= 0) {
          await removeObject();
          throw new ApiError(400, "文件内容为空，请重新上传");
        }
        if (sample.totalSize > policy.maxBytes) {
          await removeObject();
          throw new ApiError(
            413,
            `当前会员等级单个私聊文件不能超过 ${formatDmBytes(policy.maxBytes)}（升级 Plus / Pro 可提升上限）`,
          );
        }
        actualSize = sample.totalSize;
      }

      if (!looksLikeFile(sample.headBytes, ext)) {
        await removeObject();
        throw new ApiError(400, "文件内容与格式不一致，请重新选择");
      }
    }

    return {
      path: storagePath,
      name: originalName,
      size: actualSize,
      mime,
      kind,
      label: dmKindLabel(kind),
      ext,
      expiresAt: policy.expiresAt,
      retentionDays: policy.days,
      tier: policy.tier,
    };
  });
}
