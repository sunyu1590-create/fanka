import { MAX_LIVE_PHOTO_RAW_BYTES } from "./video-compression";

export type MotionPhotoSplitResult = {
  coverBuffer: Buffer;
  coverExt: "jpg" | "png" | "webp";
  motionBuffer: Buffer;
  motionExt: "mp4" | "mov";
};

const MAX_TAIL_SCAN_BYTES = MAX_LIVE_PHOTO_RAW_BYTES;
const MAX_XMP_SCAN_BYTES = 2 * 1024 * 1024;
const MIN_COVER_BYTES = 1024;
const MIN_MOTION_BYTES = 2048;

const FTYP_BRANDS = new Set([
  "mp41", "mp42", "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
  "qt  ", "avc1", "hvc1", "hev1", "M4V ", "M4VP", "3gp4", "3gp5",
]);
const BOX_TYPE_FTYP = Buffer.from("ftyp", "ascii");
const BOX_TYPE_MOOV = Buffer.from("moov", "ascii");
const BOX_TYPE_MDAT = Buffer.from("mdat", "ascii");

function detectCoverExt(buf: Buffer): "jpg" | "png" | "webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "png";
  }
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

function isValidIsoBmffHeader(slice: Buffer): { valid: boolean; ext: "mp4" | "mov" } {
  if (slice.length < 24) return { valid: false, ext: "mp4" };
  const boxSize = slice.readUInt32BE(0);
  const type = slice.subarray(4, 8);
  if (!type.equals(BOX_TYPE_FTYP)) return { valid: false, ext: "mp4" };
  if (boxSize !== 1 && (boxSize < 16 || boxSize > 256 || boxSize > slice.length)) {
    return { valid: false, ext: "mp4" };
  }
  const brand = slice.subarray(8, 12).toString("ascii");
  if (!FTYP_BRANDS.has(brand)) return { valid: false, ext: "mp4" };
  return { valid: true, ext: brand === "qt  " ? "mov" : "mp4" };
}

function hasMoovAndMdatBoxes(slice: Buffer): boolean {
  let offset = 0;
  let hasMoov = false;
  let hasMdat = false;
  let boxes = 0;
  while (offset + 8 <= slice.length && boxes < 64) {
    let size = slice.readUInt32BE(offset);
    const type = slice.subarray(offset + 4, offset + 8);
    let headerLen = 8;
    if (size === 1) {
      if (offset + 16 > slice.length) return false;
      const hi = slice.readUInt32BE(offset + 8);
      const lo = slice.readUInt32BE(offset + 12);
      const extSize = hi * 0x1_0000_0000 + lo;
      if (!Number.isSafeInteger(extSize) || extSize < 16) return false;
      size = extSize;
      headerLen = 16;
    } else if (size === 0) {
      size = slice.length - offset;
    }
    if (size < headerLen || offset + size > slice.length) return false;
    if (type.equals(BOX_TYPE_MOOV)) hasMoov = true;
    if (type.equals(BOX_TYPE_MDAT)) hasMdat = true;
    if (hasMoov && hasMdat) return true;
    offset += size;
    boxes += 1;
  }
  return false;
}

function tryBuildResult(
  fullBuf: Buffer,
  videoStart: number,
  videoEnd = fullBuf.length,
): MotionPhotoSplitResult | null {
  if (videoStart <= MIN_COVER_BYTES || videoEnd > fullBuf.length || videoEnd - videoStart < MIN_MOTION_BYTES) {
    return null;
  }
  const coverBuffer = fullBuf.subarray(0, videoStart);
  const coverExt = detectCoverExt(coverBuffer);
  if (!coverExt) return null;
  const motionBuffer = fullBuf.subarray(videoStart, videoEnd);
  const hdr = isValidIsoBmffHeader(motionBuffer);
  if (!hdr.valid || !hasMoovAndMdatBoxes(motionBuffer)) return null;
  return {
    coverBuffer,
    coverExt,
    motionBuffer,
    motionExt: hdr.ext,
  };
}

/**
 * Parse Google Motion Photo v2 / Xiaomi / OPPO / vivo Container:Directory XMP items.
 */
function parseContainerDirectoryOffset(xmp: string, totalLength: number): { start: number; end: number } | null {
  const dirMatch = xmp.match(/<Container:Directory\b[^>]*>([\s\S]*?)<\/Container:Directory>/i);
  if (!dirMatch) return null;
  const body = dirMatch[1];
  const itemMatches = body.match(/<Container:Item\b[^>]*?(?:\/>|>[\s\S]*?<\/Container:Item>)/gi)
    || body.match(/<rdf:li\b[^>]*>[\s\S]*?<\/rdf:li>/gi);
  if (!itemMatches?.length) return null;

  const items: Array<{ semantic: string; mime: string; length: number; padding: number }> = [];
  for (const rawItem of itemMatches) {
    const semantic = (
      rawItem.match(/Item:Semantic\s*=\s*["']([^"']+)["']/i)?.[1]
      || rawItem.match(/<Item:Semantic[^>]*>([^<]+)<\/Item:Semantic>/i)?.[1]
      || ""
    ).trim();
    const mime = (
      rawItem.match(/Item:Mime\s*=\s*["']([^"']+)["']/i)?.[1]
      || rawItem.match(/<Item:Mime[^>]*>([^<]+)<\/Item:Mime>/i)?.[1]
      || ""
    ).trim().toLowerCase();
    const lenRaw =
      rawItem.match(/Item:Length\s*=\s*["'](\d+)["']/i)?.[1]
      || rawItem.match(/<Item:Length[^>]*>(\d+)<\/Item:Length>/i)?.[1];
    const padRaw =
      rawItem.match(/Item:Padding\s*=\s*["'](\d+)["']/i)?.[1]
      || rawItem.match(/<Item:Padding[^>]*>(\d+)<\/Item:Padding>/i)?.[1];
    const length = lenRaw ? Number(lenRaw) : 0;
    const padding = padRaw ? Number(padRaw) : 0;
    items.push({ semantic, mime, length, padding });
  }

  const motionIdx = items.findIndex(
    (item) =>
      /^motionphoto$/i.test(item.semantic) ||
      item.mime === "video/mp4" ||
      item.mime === "video/quicktime",
  );
  if (motionIdx < 0) return null;
  const motionItem = items[motionIdx];
  if (!Number.isSafeInteger(motionItem.length) || motionItem.length < MIN_MOTION_BYTES) return null;

  let trailingBytes = 0;
  for (let i = motionIdx; i < items.length; i += 1) {
    if (items[i].length > 0) trailingBytes += items[i].length;
    if (items[i].padding > 0) trailingBytes += items[i].padding;
  }
  if (trailingBytes <= 0 || trailingBytes >= totalLength - MIN_COVER_BYTES) return null;
  const start = totalLength - trailingBytes;
  const end = start + motionItem.length;
  return { start, end };
}

/**
 * Parse Google Motion Photo v1 XMP (GCamera:MicroVideoOffset).
 */
function parseMicroVideoOffset(xmp: string, totalLength: number): number | null {
  const m =
    xmp.match(/GCamera:MicroVideoOffset\s*=\s*["'](\d+)["']/i)
    || xmp.match(/<GCamera:MicroVideoOffset[^>]*>(\d+)<\/GCamera:MicroVideoOffset>/i);
  if (!m) return null;
  const offset = Number(m[1]);
  if (!Number.isSafeInteger(offset) || offset < MIN_MOTION_BYTES || offset >= totalLength - MIN_COVER_BYTES) {
    return null;
  }
  return totalLength - offset;
}

/**
 * Safe tail scan for an embedded ISO BMFF (`....ftyp<brand>`) trailer inside the last 30 MB.
 */
export function findTrailingMotionVideoOffset(buf: Buffer): { start: number; ext: "mp4" | "mov" } | null {
  if (buf.length <= MIN_COVER_BYTES + MIN_MOTION_BYTES) return null;
  const scanStart = Math.max(MIN_COVER_BYTES, buf.length - MAX_TAIL_SCAN_BYTES);
  let searchFrom = scanStart;
  while (searchFrom + 16 < buf.length) {
    const ftypPos = buf.indexOf(BOX_TYPE_FTYP, searchFrom);
    if (ftypPos < 0 || ftypPos < 4) break;
    const boxStart = ftypPos - 4;
    if (boxStart > MIN_COVER_BYTES && buf.length - boxStart >= MIN_MOTION_BYTES) {
      const candidate = buf.subarray(boxStart);
      const hdr = isValidIsoBmffHeader(candidate);
      if (hdr.valid && hasMoovAndMdatBoxes(candidate)) {
        return { start: boxStart, ext: hdr.ext };
      }
    }
    searchFrom = ftypPos + 4;
  }
  return null;
}

/**
 * Splits a JPEG/PNG/WebP Motion Photo buffer into its still cover image and embedded MP4/MOV clip.
 * Supports:
 * 1. Google Motion Photo v2 / Xiaomi / OPPO / vivo (`Container:Directory` `Item:Semantic="MotionPhoto"`)
 * 2. Google Motion Photo v1 (`GCamera:MicroVideoOffset`)
 * 3. Safe tail scan for `....ftyp(mp41|mp42|isom|qt  |avc1|M4V )` with valid box size and `moov`+`mdat`
 */
export function splitMotionPhotoBuffer(buf: Buffer): MotionPhotoSplitResult | null {
  if (!Buffer.isBuffer(buf) || buf.length <= MIN_COVER_BYTES + MIN_MOTION_BYTES) return null;
  if (!detectCoverExt(buf)) return null;

  const headText = buf.subarray(0, Math.min(buf.length, MAX_XMP_SCAN_BYTES)).toString("latin1");

  const v2 = parseContainerDirectoryOffset(headText, buf.length);
  if (v2) {
    const res = tryBuildResult(buf, v2.start, v2.end);
    if (res) return res;
  }

  const v1Start = parseMicroVideoOffset(headText, buf.length);
  if (v1Start !== null) {
    const res = tryBuildResult(buf, v1Start, buf.length);
    if (res) return res;
  }

  const tail = findTrailingMotionVideoOffset(buf);
  if (tail) {
    const res = tryBuildResult(buf, tail.start, buf.length);
    if (res) return res;
  }

  return null;
}
