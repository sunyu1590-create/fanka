import { createReadStream } from "node:fs";
import { lstat, realpath, stat } from "node:fs/promises";
import { basename, sep } from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { ApiError, guardAccess } from "@/lib/server/api";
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
const MANIFEST_STAT_CACHE_TTL_MS = 10_000;
const MAX_MANIFEST_CACHE_ENTRIES = 20;
const manifestStatCache = new Map<string, { resolvedPath: string | null; size: number | null; expiresAt: number }>();

/** 仅允许这三个受控的同目录版本软链；其它任何软链或越界路径一律拦截。 */
const ALLOWED_LATEST_SYMLINKS = new Set([
  "heika-native-latest.apk",
  "heika-lite-latest.apk",
  "heika-windows-latest.exe",
]);

async function resolveSafeRegularFile(name: string, useManifestCache = false): Promise<{ path: string; size: number } | null> {
  const candidate = `${ROOT}/${name}`;
  const now = Date.now();
  if (useManifestCache) {
    const cached = manifestStatCache.get(candidate);
    if (cached && now < cached.expiresAt) {
      return cached.size === null || !cached.resolvedPath ? null : { path: cached.resolvedPath, size: cached.size };
    }
  }
  const setCache = (resolvedPath: string | null, size: number | null) => {
    if (!useManifestCache) return;
    manifestStatCache.delete(candidate);
    manifestStatCache.set(candidate, { resolvedPath, size, expiresAt: now + MANIFEST_STAT_CACHE_TTL_MS });
    while (manifestStatCache.size > MAX_MANIFEST_CACHE_ENTRIES) {
      const oldest = manifestStatCache.keys().next().value;
      if (oldest === undefined) break;
      manifestStatCache.delete(oldest);
    }
  };
  try {
    const linkInfo = await lstat(candidate);
    if (linkInfo.isSymbolicLink()) {
      if (!ALLOWED_LATEST_SYMLINKS.has(name)) {
        setCache(null, null);
        return null;
      }
    } else if (!linkInfo.isFile()) {
      setCache(null, null);
      return null;
    }
    const [rootReal, targetReal] = await Promise.all([realpath(ROOT), realpath(candidate)]);
    const rootPrefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
    if (!targetReal.startsWith(rootPrefix)) {
      setCache(null, null);
      return null;
    }
    const targetInfo = await stat(targetReal);
    if (!targetInfo.isFile()) {
      setCache(null, null);
      return null;
    }
    setCache(targetReal, targetInfo.size);
    return { path: targetReal, size: targetInfo.size };
  } catch {
    setCache(null, null);
    return null;
  }
}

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
  return name.endsWith(".apk") || name.endsWith(".exe") || name.endsWith(".msi");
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

async function serveStaticFile(name: string, mime: string, req: NextRequest, cacheMaxAge = 0) {
  const fileInfo = await resolveSafeRegularFile(name, true);
  if (!fileInfo) return null;
  const { path, size } = fileInfo;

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
    const res = await serveStaticFile(name, name.endsWith(".webmanifest") ? "application/manifest+json" : "application/json", req, 300);
    if (res) return res;
    return new NextResponse("文件不存在", { status: 404 });
  }

  const isApk = APK_NAME.test(name);
  const isDesktop = DESKTOP_NAME.test(name);
  if (!isApk && !isDesktop) return new NextResponse("安装包不存在", { status: 404 });

  if (isApk) {
    try {
      await guardAccess(req, "download");
      await requireFeature("apk");
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 503;
      const message = error instanceof ApiError ? error.message : "APK 下载当前已暂停";
      return new NextResponse(message, {
        status,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          ...(error instanceof ApiError && error.headers ? error.headers : {}),
        },
      });
    }
  }

  if (isDesktop) {
    try {
      await guardAccess(req, "download");
      await requireFeature("download");
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 503;
      const message = error instanceof ApiError ? error.message : "桌面安装包下载当前已暂停";
      const headers: Record<string, string> = {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        ...(error instanceof ApiError && error.headers ? error.headers : {}),
      };
      return new NextResponse(message, { status, headers });
    }
  }

  const fileInfo = await resolveSafeRegularFile(name);
  if (!fileInfo) {
    return new NextResponse("安装包不存在", { status: 404 });
  }
  const { path, size } = fileInfo;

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
    const fileInfo = await resolveSafeRegularFile(name, true);
    if (!fileInfo) return new NextResponse(null, { status: 404 });
    return new NextResponse(null, {
      status: 200,
      headers: {
        "content-type": name.endsWith(".webmanifest") ? "application/manifest+json" : "application/json",
        "content-length": String(fileInfo.size),
        "accept-ranges": "bytes",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }

  const isApk = APK_NAME.test(name);
  const isDesktop = DESKTOP_NAME.test(name);
  if (!isApk && !isDesktop) return new NextResponse(null, { status: 404 });

  if (isApk) {
    try {
      await guardAccess(req, "download");
      await requireFeature("apk");
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 503;
      return new NextResponse(null, {
        status,
        headers: {
          "cache-control": "no-store",
          ...(error instanceof ApiError && error.headers ? error.headers : {}),
        },
      });
    }
  }

  if (isDesktop) {
    try {
      await guardAccess(req, "download");
      await requireFeature("download");
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 503;
      return new NextResponse(null, {
        status,
        headers: {
          "cache-control": "no-store",
          ...(error instanceof ApiError && error.headers ? error.headers : {}),
        },
      });
    }
  }

  const fileInfo = await resolveSafeRegularFile(name);
  if (!fileInfo) {
    return new NextResponse(null, { status: 404 });
  }
  const { size } = fileInfo;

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
