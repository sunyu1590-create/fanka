import { createReadStream } from "node:fs";
import { lstat, readFile, realpath, stat } from "node:fs/promises";
import { sep } from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const FONTS_ROOT = "/srv/dl/fonts";
const SHA256_RE = /^[0-9a-f]{64}$/i;

const FONT_FILE_MAP: ReadonlyMap<string, string> = new Map([
  ["lxgw_wenkai", "LXGWWenKai-Regular.ttf"],
  ["zhuque_fangsong", "ZhuqueFangsong-Regular.ttf"],
  ["zhi_mang_xing", "ZhiMangXing-Regular.ttf"],
  ["ma_shan_zheng", "MaShanZheng-Regular.ttf"],
  ["smiley_sans", "SmileySans-Oblique.ttf"],
  ["yozai", "Yozai-Regular.ttf"],
]);

type ParsedRange =
  | { kind: "none" }
  | { kind: "unsatisfiable" }
  | { kind: "range"; start: number; end: number };

async function resolveSafeFontFile(fileName: string): Promise<{ path: string; size: number } | null> {
  if (!fileName || fileName.includes("/") || fileName.includes("\\") || fileName.includes("\0")) {
    return null;
  }
  const candidate = `${FONTS_ROOT}/${fileName}`;
  try {
    const linkInfo = await lstat(candidate);
    if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) return null;

    const [rootReal, targetReal] = await Promise.all([realpath(FONTS_ROOT), realpath(candidate)]);
    const rootPrefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
    if (!targetReal.startsWith(rootPrefix)) return null;

    const targetInfo = await stat(targetReal);
    if (!targetInfo.isFile()) return null;
    return { path: targetReal, size: targetInfo.size };
  } catch {
    return null;
  }
}

async function lookupFontSha256(id: string, fileName: string): Promise<string | null> {
  const manifest = await resolveSafeFontFile("manifest.json");
  if (!manifest) return null;
  try {
    const parsed = JSON.parse(await readFile(manifest.path, "utf8")) as unknown;
    const matchFromList = (list: unknown[]): string | null => {
      for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        if ((rec.fileName === fileName || rec.id === id) && typeof rec.sha256 === "string" && SHA256_RE.test(rec.sha256)) {
          return rec.sha256.toLowerCase();
        }
      }
      return null;
    };
    if (Array.isArray(parsed)) return matchFromList(parsed);
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.fonts)) return matchFromList(obj.fonts);
      for (const key of [fileName, id]) {
        const val = obj[key];
        if (typeof val === "string" && SHA256_RE.test(val)) return val.toLowerCase();
        if (val && typeof val === "object" && typeof (val as { sha256?: unknown }).sha256 === "string") {
          const h = (val as { sha256: string }).sha256;
          if (SHA256_RE.test(h)) return h.toLowerCase();
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function parseRangeHeader(rangeHeader: string | null, totalSize: number): ParsedRange {
  if (!rangeHeader) return { kind: "none" };
  const trimmed = rangeHeader.trim();
  if (!trimmed || trimmed.includes(",")) return { kind: "none" };
  if (totalSize <= 0) return { kind: "unsatisfiable" };

  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) return { kind: "unsatisfiable" };
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return { kind: "unsatisfiable" };

  if (!startStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: "unsatisfiable" };
    return { kind: "range", start: Math.max(0, totalSize - suffix), end: totalSize - 1 };
  }

  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) {
    return { kind: "unsatisfiable" };
  }
  if (!endStr) return { kind: "range", start, end: totalSize - 1 };

  const end = Number(endStr);
  if (!Number.isSafeInteger(end) || end < start) return { kind: "unsatisfiable" };
  return { kind: "range", start, end: Math.min(end, totalSize - 1) };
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

function fontContentType(fileName: string): string {
  return fileName.toLowerCase().endsWith(".otf") ? "font/otf" : "font/ttf";
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fileName = FONT_FILE_MAP.get(String(id || "").trim());
  if (!fileName) {
    return NextResponse.json({ error: "未知的字体 ID", code: "font_not_found" }, { status: 404 });
  }

  const fileInfo = await resolveSafeFontFile(fileName);
  if (!fileInfo) {
    return NextResponse.json(
      { error: "该字体文件尚未上架", code: "font_reserved", id, status: "reserved" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const sha256 = await lookupFontSha256(id, fileName);
  const range = parseRangeHeader(req.headers.get("range"), fileInfo.size);
  if (range.kind === "unsatisfiable") {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "content-range": `bytes */${fileInfo.size}`,
        "accept-ranges": "bytes",
        "x-content-type-options": "nosniff",
      },
    });
  }

  const isPartial = range.kind === "range";
  const length = isPartial ? range.end - range.start + 1 : fileInfo.size;
  const fileStream = createReadStream(
    fileInfo.path,
    isPartial ? { start: range.start, end: range.end } : undefined,
  );
  const stream = createAbortSafeWebStream(fileStream, req.signal);

  const headers: Record<string, string> = {
    "content-type": fontContentType(fileName),
    "content-length": String(length),
    "accept-ranges": "bytes",
    "content-disposition": `inline; filename="${fileName}"`,
    "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
    "x-content-type-options": "nosniff",
  };
  if (isPartial) {
    headers["content-range"] = `bytes ${range.start}-${range.end}/${fileInfo.size}`;
  }
  if (sha256) {
    headers["x-heika-font-sha256"] = sha256;
  }

  return new NextResponse(stream, { status: isPartial ? 206 : 200, headers });
}

export async function HEAD(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fileName = FONT_FILE_MAP.get(String(id || "").trim());
  if (!fileName) {
    return new NextResponse(null, { status: 404, headers: { "content-type": "application/json" } });
  }

  const fileInfo = await resolveSafeFontFile(fileName);
  if (!fileInfo) {
    return new NextResponse(null, {
      status: 404,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }

  const sha256 = await lookupFontSha256(id, fileName);
  const headers: Record<string, string> = {
    "content-type": fontContentType(fileName),
    "content-length": String(fileInfo.size),
    "accept-ranges": "bytes",
    "content-disposition": `inline; filename="${fileName}"`,
    "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
    "x-content-type-options": "nosniff",
  };
  if (sha256) {
    headers["x-heika-font-sha256"] = sha256;
  }

  return new NextResponse(null, { status: 200, headers });
}
