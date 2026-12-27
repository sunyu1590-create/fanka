import { createReadStream, statSync } from "node:fs";
import { basename } from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import {
  createQuotaThrottledStream,
  extractDownloadClientIp,
  formatQuotaLimitHeader,
  getQuotaStatus,
} from "@/lib/server/dl-quota";

/**
 * 安装包下载出口。
 *
 * 以前 /dl/* 由 Caddy 直接读文件，管理中心的「暂停 APK 下载」只能隐藏按钮，
 * 直链照样能下。这里把下载收回到应用层：
 * 1. 先过功能开关（.apk），再校验文件名与路径边界；
 * 2. 支持标准 HTTP Range（206 Partial Content / 416 Range Not Satisfiable）与 HEAD；
 * 3. 对安装包（.apk / .exe）按 IP + UTC+8 自然日执行分层配额与平滑限速
 *    （1 GiB 全速 / 1~10 GiB 平滑 1 MB/s / >=10 GiB 返回 429）。
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROOT = "/srv/dl";
const APK_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.apk$/;
const DESKTOP_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(exe|msi)$/;
/** 允许透传的静态清单文件（不受 apk 功能开关控制） */
const MANIFEST_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(json|webmanifest)$/;

type ParsedRange =
  | { kind: "none" }
  | { kind: "unsatisfiable" }
  | { kind: "range"; start: number; end: number };

function safeDecodeFileName(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw || "");
    if (!decoded || basename(decoded) !== decoded) return null;
    if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) return null;
    return decoded;
  } catch {
    return null;
  }
}

function isQuotaControlled(name: string): boolean {
  return name.endsWith(".apk") || name.endsWith(".exe");
}

function parseRangeHeader(rangeHeader: string | null, totalSize: number): ParsedRange {
  if (!rangeHeader) return { kind: "none" };
  const trimmed = rangeHeader.trim();
  if (!trimmed) return { kind: "none" };
  // 暂不支持多段 Range，交由调用方按完整文件响应。
  if (trimmed.includes(",")) return { kind: "none" };
  if (totalSize <= 0) return { kind: "unsatisfiable" };

  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) return { kind: "unsatisfiable" };

  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return { kind: "unsatisfiable" };

  if (!startStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: "unsatisfiable" };
    const start = Math.max(0, totalSize - suffix);
    return { kind: "range", start, end: totalSize - 1 };
  }

  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) {
    return { kind: "unsatisfiable" };
  }

  if (!endStr) {
    return { kind: "range", start, end: totalSize - 1 };
  }

  const rawEnd = Number(endStr);
  if (!Number.isSafeInteger(rawEnd) || rawEnd < start) {
    return { kind: "unsatisfiable" };
  }

  return { kind: "range", start, end: Math.min(rawEnd, totalSize - 1) };
}

function createAbortSafeWebStream(fileStream: NodeJS.ReadableStream, signal: AbortSignal): ReadableStream<Uint8Array> {
  const destroy = () => {
    const d = fileStream as NodeJS.ReadableStream & { destroy?: () => void };
    if (typeof d.destroy === "function") {
      try {
        d.destroy();
      } catch {
        /* ignore */
      }
    }
  };
  if (signal.aborted) {
    destroy();
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(signal.reason ?? new DOMException("Download aborted", "AbortError"));
      },
    });
  }
  const onAbort = () => destroy();
  signal.addEventListener("abort", onAbort, { once: true });
  fileStream.once("close", () => signal.removeEventListener("abort", onAbort));
  fileStream.once("error", () => signal.removeEventListener("abort", onAbort));
  return Readable.toWeb(fileStream as Readable) as ReadableStream<Uint8Array>;
}

function buildBlockedResponse(retryAfterSeconds: number, bodyOnly = false): NextResponse {
  const headers: Record<string, string> = {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "retry-after": String(retryAfterSeconds),
    "x-content-type-options": "nosniff",
    "x-heika-dl-limit": formatQuotaLimitHeader(),
    "x-heika-dl-tier": "blocked",
  };
  if (bodyOnly) {
    return new NextResponse(null, { status: 429, headers });
  }
  return new NextResponse(
    "今日安装包下载流量已达单 IP 上限（10 GiB），请于北京时间次日 00:00（UTC+8）重置后再试。",
    { status: 429, headers },
  );
}

function serveStaticFile(name: string, mime: string, req: NextRequest, cacheMaxAge = 0) {
  const path = `${ROOT}/${name}`;
  let size = 0;
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return null;
    size = stat.size;
  } catch {
    return null;
  }

  const range = parseRangeHeader(req.headers.get("range"), size);
  if (range.kind === "unsatisfiable") {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "content-range": `bytes */${size}`,
        "accept-ranges": "bytes",
        "x-content-type-options": "nosniff",
      },
    });
  }

  const isPartial = range.kind === "range";
  const length = isPartial ? range.end - range.start + 1 : size;
  const fileStream = createReadStream(path, isPartial ? { start: range.start, end: range.end } : undefined);
  const stream = createAbortSafeWebStream(fileStream, req.signal);

  const headers: Record<string, string> = {
    "content-type": mime,
    "content-length": String(length),
    "accept-ranges": "bytes",
    "cache-control": `public, max-age=${cacheMaxAge}`,
    "x-content-type-options": "nosniff",
  };
  if (isPartial) {
    headers["content-range"] = `bytes ${range.start}-${range.end}/${size}`;
  }
  return new NextResponse(stream, { status: isPartial ? 206 : 200, headers });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const name = safeDecodeFileName(file);
  if (!name) return new NextResponse("安装包不存在", { status: 404 });

  // manifest.json / .webmanifest 等清单文件不受 apk 开关与下载配额控制，直接返回
  if (MANIFEST_NAME.test(name)) {
    const res = serveStaticFile(name, name.endsWith(".webmanifest") ? "application/manifest+json" : "application/json", req, 300);
    if (res) return res;
    return new NextResponse("文件不存在", { status: 404 });
  }

  const isApk = APK_NAME.test(name);
  const isDesktop = DESKTOP_NAME.test(name);
  if (!isApk && !isDesktop) return new NextResponse("安装包不存在", { status: 404 });

  if (isApk) {
    try {
      await requireFeature("apk");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "APK 下载当前已暂停";
      return new NextResponse(message, {
        status: 503,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
      });
    }
  }

  const path = `${ROOT}/${name}`;
  let size = 0;
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return new NextResponse("安装包不存在", { status: 404 });
    size = stat.size;
  } catch {
    return new NextResponse("安装包不存在", { status: 404 });
  }

  const applyQuota = isQuotaControlled(name);
  const ip = applyQuota ? extractDownloadClientIp(req.headers) : "";
  const quota = applyQuota ? getQuotaStatus(ip) : null;
  if (quota && quota.tier === "blocked") {
    return buildBlockedResponse(quota.retryAfterSeconds);
  }

  const range = parseRangeHeader(req.headers.get("range"), size);
  if (range.kind === "unsatisfiable") {
    const headers: Record<string, string> = {
      "content-range": `bytes */${size}`,
      "accept-ranges": "bytes",
      "x-content-type-options": "nosniff",
    };
    if (quota) {
      headers["x-heika-dl-limit"] = formatQuotaLimitHeader();
      headers["x-heika-dl-tier"] = quota.tier;
    }
    return new NextResponse(null, { status: 416, headers });
  }

  const isPartial = range.kind === "range";
  const length = isPartial ? range.end - range.start + 1 : size;
  const fileStream = createReadStream(path, isPartial ? { start: range.start, end: range.end } : undefined);
  const stream = applyQuota
    ? createQuotaThrottledStream(fileStream, ip, { signal: req.signal })
    : createAbortSafeWebStream(fileStream, req.signal);

  const headers: Record<string, string> = {
    "content-type": isDesktop ? "application/octet-stream" : "application/vnd.android.package-archive",
    "content-length": String(length),
    "accept-ranges": "bytes",
    "content-disposition": `attachment; filename="${name}"`,
    // 安装包大小会变，交给客户端按需校验，不做长缓存。
    "cache-control": "public, max-age=0, must-revalidate",
    "x-content-type-options": "nosniff",
  };
  if (isPartial) {
    headers["content-range"] = `bytes ${range.start}-${range.end}/${size}`;
  }
  if (quota) {
    headers["x-heika-dl-limit"] = formatQuotaLimitHeader();
    headers["x-heika-dl-tier"] = quota.tier;
  }

  return new NextResponse(stream, {
    status: isPartial ? 206 : 200,
    headers,
  });
}

export async function HEAD(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const name = safeDecodeFileName(file);
  if (!name) return new NextResponse(null, { status: 404 });

  // manifest.json 等清单文件直接返回 HEAD
  if (MANIFEST_NAME.test(name)) {
    try {
      const stat = statSync(`${ROOT}/${name}`);
      if (!stat.isFile()) return new NextResponse(null, { status: 404 });
      return new NextResponse(null, {
        status: 200,
        headers: {
          "content-type": name.endsWith(".webmanifest") ? "application/manifest+json" : "application/json",
          "content-length": String(stat.size),
          "accept-ranges": "bytes",
          "x-content-type-options": "nosniff",
        },
      });
    } catch {
      return new NextResponse(null, { status: 404 });
    }
  }

  const isApk = APK_NAME.test(name);
  const isDesktop = DESKTOP_NAME.test(name);
  if (!isApk && !isDesktop) return new NextResponse(null, { status: 404 });

  if (isApk) {
    try {
      await requireFeature("apk");
    } catch {
      return new NextResponse(null, { status: 503, headers: { "cache-control": "no-store" } });
    }
  }

  let size = 0;
  try {
    const stat = statSync(`${ROOT}/${name}`);
    if (!stat.isFile()) return new NextResponse(null, { status: 404 });
    size = stat.size;
  } catch {
    return new NextResponse(null, { status: 404 });
  }

  const headers: Record<string, string> = {
    "content-type": isDesktop ? "application/octet-stream" : "application/vnd.android.package-archive",
    "content-length": String(size),
    "accept-ranges": "bytes",
    "content-disposition": `attachment; filename="${name}"`,
    "cache-control": "public, max-age=0, must-revalidate",
    "x-content-type-options": "nosniff",
  };

  if (isQuotaControlled(name)) {
    const quota = getQuotaStatus(extractDownloadClientIp(req.headers));
    if (quota.tier === "blocked") {
      return buildBlockedResponse(quota.retryAfterSeconds, true);
    }
    headers["x-heika-dl-limit"] = formatQuotaLimitHeader();
    headers["x-heika-dl-tier"] = quota.tier;
  }

  return new NextResponse(null, { status: 200, headers });
}
