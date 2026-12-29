/**
 * Client-side Motion Photo detector & splitter + animated GIF/WebP detector.
 *
 * CRITICAL: Always run this BEFORE passing an image file through canvas/compressUploadImage(),
 * otherwise the trailing MP4 payload in Android Motion Photos (Google/Pixel, Xiaomi,
 * OPPO, OnePlus, Realme, vivo) or animated frames in GIF/WebP will be stripped.
 */

export type MotionPhotoDetectionResult =
  | { kind: "motion_photo"; coverFile: File; motionFile: File }
  | { kind: "animated_image" };

const MAX_TRAIL_SCAN_BYTES = 30 * 1024 * 1024;
const MAX_MOTION_BYTES = 30 * 1024 * 1024;
const MIN_MEDIA_BYTES = 1024;

const ALLOWED_FTYP_BRANDS = new Set([
  "mp41",
  "mp42",
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "qt  ",
  "avc1",
  "hvc1",
  "hev1",
  "M4V ",
  "M4VP",
  "3gp4",
  "3gp5",
]);

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    (bytes[offset] << 24) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  ) >>> 0;
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function readUint64BE(bytes: Uint8Array, offset: number): number {
  if (offset + 8 > bytes.length) return 0;
  const hi = readUint32BE(bytes, offset);
  const lo = readUint32BE(bytes, offset + 4);
  if (hi > 0x1fffff) return Number.MAX_SAFE_INTEGER;
  return hi * 0x100000000 + lo;
}

function baseFileName(name: string): string {
  const trimmed = (name || "live-photo").trim();
  const dot = trimmed.lastIndexOf(".");
  return (dot > 0 ? trimmed.slice(0, dot) : trimmed) || "live-photo";
}

function isGifHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 14) return false;
  const sig = readAscii(bytes, 0, 6);
  return sig === "GIF87a" || sig === "GIF89a";
}

function isAnimatedGifBytes(bytes: Uint8Array): boolean {
  if (!isGifHeader(bytes)) return false;
  let pos = 6;
  const packed = bytes[pos + 4];
  pos += 7;
  if (packed & 0x80) {
    const gctSize = 3 * (1 << ((packed & 0x07) + 1));
    pos += gctSize;
  }

  let imageDescriptors = 0;
  let gceCount = 0;

  while (pos < bytes.length) {
    const introducer = bytes[pos];
    pos += 1;
    if (introducer === 0x3b) break; // Trailer
    if (introducer === 0x2c) {
      // Image Descriptor
      imageDescriptors += 1;
      if (imageDescriptors >= 2) return true;
      if (pos + 9 > bytes.length) break;
      const imgPacked = bytes[pos + 8];
      pos += 9;
      if (imgPacked & 0x80) {
        pos += 3 * (1 << ((imgPacked & 0x07) + 1));
      }
      if (pos >= bytes.length) break;
      pos += 1; // LZW minimum code size
      while (pos < bytes.length) {
        const subLen = bytes[pos];
        pos += 1;
        if (subLen === 0) break;
        pos += subLen;
      }
    } else if (introducer === 0x21) {
      // Extension block
      if (pos >= bytes.length) break;
      const label = bytes[pos];
      pos += 1;
      if (label === 0xf9) {
        gceCount += 1;
        if (gceCount >= 2 && imageDescriptors >= 1) return true;
      }
      while (pos < bytes.length) {
        const subLen = bytes[pos];
        pos += 1;
        if (subLen === 0) break;
        pos += subLen;
      }
    } else {
      // Unknown/corrupt block — stop cleanly.
      break;
    }
  }
  return imageDescriptors >= 2 || gceCount >= 2;
}

function isWebpHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  return readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP";
}

function isAnimatedWebpBytes(bytes: Uint8Array): boolean {
  if (!isWebpHeader(bytes)) return false;
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, pos, 4);
    const size = readUint32LE(bytes, pos + 4);
    const payload = pos + 8;
    if (fourcc === "VP8X" && size >= 1 && payload < bytes.length) {
      // Bit 1 (0x02) in the first VP8X flags byte indicates animation.
      return (bytes[payload] & 0x02) !== 0;
    }
    if (fourcc === "ANIM") return true;
    const padded = size + (size & 1);
    const next = payload + padded;
    if (next <= pos || next > bytes.length) break;
    pos = next;
  }
  return false;
}

function verifyIsoBmffSlice(bytes: Uint8Array, startOffset: number, endOffset: number): { valid: boolean; brand: string } {
  const available = endOffset - startOffset;
  if (available < 24 || startOffset < 0 || endOffset > bytes.length) {
    return { valid: false, brand: "" };
  }
  const ftypType = readAscii(bytes, startOffset + 4, 4);
  if (ftypType !== "ftyp") return { valid: false, brand: "" };
  const ftypSize = readUint32BE(bytes, startOffset);
  if (ftypSize < 16 || ftypSize > 256 || startOffset + ftypSize > endOffset) {
    return { valid: false, brand: "" };
  }
  const brand = readAscii(bytes, startOffset + 8, 4);
  if (!ALLOWED_FTYP_BRANDS.has(brand)) return { valid: false, brand: "" };

  let pos = startOffset;
  let hasMoov = false;
  let hasMdat = false;
  let boxCount = 0;

  while (pos + 8 <= endOffset && boxCount < 64) {
    const rawSize = readUint32BE(bytes, pos);
    const boxType = readAscii(bytes, pos + 4, 4);
    let boxSize = rawSize;
    if (rawSize === 1) {
      if (pos + 16 > endOffset) return { valid: false, brand: "" };
      boxSize = readUint64BE(bytes, pos + 8);
      if (boxSize < 16) return { valid: false, brand: "" };
    } else if (rawSize === 0) {
      boxSize = endOffset - pos;
    } else if (rawSize < 8) {
      return { valid: false, brand: "" };
    }
    if (pos + boxSize > endOffset) return { valid: false, brand: "" };

    if (boxType === "moov") hasMoov = true;
    else if (boxType === "mdat") hasMdat = true;
    if (hasMoov && hasMdat) return { valid: true, brand };

    pos += boxSize;
    boxCount += 1;
  }

  return { valid: hasMoov && hasMdat, brand };
}

function extractPrimaryXmpFromJpeg(bytes: Uint8Array): string {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return "";
  const xmpSig = "http://ns.adobe.com/xap/1.0/\0";
  const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { fatal: false }) : null;
  let pos = 2;

  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) break;
    while (pos < bytes.length && bytes[pos] === 0xff) pos += 1;
    if (pos >= bytes.length) break;
    const marker = bytes[pos];
    pos += 1;

    // SOS (Start of Scan) or EOI ends the metadata header region.
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (pos + 2 > bytes.length) break;
    const segLen = (bytes[pos] << 8) | bytes[pos + 1];
    if (segLen < 2 || pos + segLen > bytes.length) break;

    if (marker === 0xe1 && segLen > 2 + xmpSig.length) {
      const payloadStart = pos + 2;
      const sig = readAscii(bytes, payloadStart, xmpSig.length);
      if (sig === xmpSig) {
        const xmlBytes = bytes.subarray(payloadStart + xmpSig.length, pos + segLen);
        if (decoder) return decoder.decode(xmlBytes);
        return readAscii(xmlBytes, 0, xmlBytes.length);
      }
    }
    pos += segLen;
  }
  return "";
}

type XmpMotionRange = { startFromEnd: number; length: number };

function parseXmpMotionRange(xmp: string): XmpMotionRange | null {
  if (!xmp) return null;

  // 1) Google Motion Photo v2 / Xiaomi / OPPO / OnePlus / Realme / vivo Container:Directory
  const directoryRegex = /<(?:Container|GContainer):Item\b[^>]*>/gi;
  const itemMatches: { semantic: string; mime: string; length: number; padding: number }[] = [];
  let match: RegExpExecArray | null;

  // Attribute form: <Container:Item Item:Semantic="MotionPhoto" Item:Mime="video/mp4" Item:Length="12345" />
  while ((match = directoryRegex.exec(xmp)) !== null) {
    const tag = match[0];
    const semantic = tag.match(/Item:Semantic\s*=\s*["']([^"']+)["']/i)?.[1] || "";
    const mime = tag.match(/Item:Mime\s*=\s*["']([^"']+)["']/i)?.[1] || "";
    const lengthRaw = tag.match(/Item:Length\s*=\s*["'](\d+)["']/i)?.[1];
    const paddingRaw = tag.match(/Item:Padding\s*=\s*["'](\d+)["']/i)?.[1];
    const length = lengthRaw ? Number.parseInt(lengthRaw, 10) : 0;
    const padding = paddingRaw ? Number.parseInt(paddingRaw, 10) : 0;
    if (semantic || mime || length) {
      itemMatches.push({ semantic, mime, length, padding });
    }
  }

  // rdf:li attribute form: <rdf:li Item:Semantic="MotionPhoto" .../>
  if (itemMatches.length === 0) {
    const liBlockRegex = /<rdf:li\b[^>]*>([\s\S]*?)<\/rdf:li>/gi;
    while ((match = liBlockRegex.exec(xmp)) !== null) {
      const inner = match[1];
      const semantic =
        inner.match(/Item:Semantic\s*=\s*["']([^"']+)["']/i)?.[1] ||
        inner.match(/<Item:Semantic>\s*([^<]+?)\s*<\/Item:Semantic>/i)?.[1] ||
        "";
      const mime =
        inner.match(/Item:Mime\s*=\s*["']([^"']+)["']/i)?.[1] ||
        inner.match(/<Item:Mime>\s*([^<]+?)\s*<\/Item:Mime>/i)?.[1] ||
        "";
      const lengthRaw =
        inner.match(/Item:Length\s*=\s*["'](\d+)["']/i)?.[1] ||
        inner.match(/<Item:Length>\s*(\d+)\s*<\/Item:Length>/i)?.[1];
      const paddingRaw =
        inner.match(/Item:Padding\s*=\s*["'](\d+)["']/i)?.[1] ||
        inner.match(/<Item:Padding>\s*(\d+)\s*<\/Item:Padding>/i)?.[1];
      const length = lengthRaw ? Number.parseInt(lengthRaw, 10) : 0;
      const padding = paddingRaw ? Number.parseInt(paddingRaw, 10) : 0;
      if (semantic || mime || length) {
        itemMatches.push({ semantic, mime, length, padding });
      }
    }
  }

  const motionIdx = itemMatches.findIndex(
    (entry) =>
      /^(?:MotionPhoto|MicroVideo)$/i.test(entry.semantic.trim()) &&
      entry.length >= MIN_MEDIA_BYTES &&
      (!entry.mime || /^video\//i.test(entry.mime.trim())),
  );
  if (motionIdx >= 0) {
    let trailingBytes = 0;
    for (let i = motionIdx + 1; i < itemMatches.length; i += 1) {
      trailingBytes += Math.max(0, itemMatches[i].length) + Math.max(0, itemMatches[i].padding);
    }
    const motionLen = itemMatches[motionIdx].length;
    return {
      startFromEnd: motionLen + trailingBytes,
      length: motionLen,
    };
  }

  // 2) Google Motion Photo v1: GCamera:MicroVideoOffset
  const microVideoFlag =
    xmp.match(/GCamera:MicroVideo\s*=\s*["']([01])["']/i)?.[1] ??
    xmp.match(/<GCamera:MicroVideo>\s*([01])\s*<\/GCamera:MicroVideo>/i)?.[1];
  if (microVideoFlag !== "0") {
    const offsetRaw =
      xmp.match(/GCamera:MicroVideoOffset\s*=\s*["'](\d+)["']/i)?.[1] ??
      xmp.match(/<GCamera:MicroVideoOffset>\s*(\d+)\s*<\/GCamera:MicroVideoOffset>/i)?.[1];
    if (offsetRaw) {
      const offset = Number.parseInt(offsetRaw, 10);
      if (Number.isFinite(offset) && offset >= MIN_MEDIA_BYTES) {
        return { startFromEnd: offset, length: offset };
      }
    }
  }

  return null;
}

function findTrailingIsoBmff(bytes: Uint8Array): { start: number; end: number; brand: string } | null {
  const minScan = Math.max(2, bytes.length - MAX_TRAIL_SCAN_BYTES);
  const limit = bytes.length - 24;
  // Scan backwards? Usually there's only one valid trailing MP4; scanning from minScan forwards
  // catches the earliest true container header if there's nested boxes, while checking moov+mdat
  // rejects false positives.
  for (let i = minScan; i <= limit; i += 1) {
    // Quick byte check for "ftyp" at i + 4
    if (
      bytes[i + 4] !== 0x66 || // f
      bytes[i + 5] !== 0x74 || // t
      bytes[i + 6] !== 0x79 || // y
      bytes[i + 7] !== 0x70    // p
    ) {
      continue;
    }
    const check = verifyIsoBmffSlice(bytes, i, bytes.length);
    if (check.valid) {
      return { start: i, end: bytes.length, brand: check.brand };
    }
  }
  return null;
}

/**
 * Inspects a raw image File BEFORE canvas compression:
 * - Splits Android Motion Photo JPEGs into `{ kind: "motion_photo", coverFile, motionFile }`.
 * - Flags animated GIF / animated WebP as `{ kind: "animated_image" }`.
 * - Returns `null` for plain static images or unsupported/corrupt inputs.
 */
export async function detectAndSplitMotionPhoto(file: File): Promise<MotionPhotoDetectionResult | null> {
  if (!file || file.size < 16) return null;
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();

  try {
    // Fast-path: Animated GIF / WebP only need inspecting the front of the file.
    if (mime === "image/gif" || name.endsWith(".gif")) {
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer());
      if (isAnimatedGifBytes(head)) return { kind: "animated_image" };
      return null;
    }
    if (mime === "image/webp" || name.endsWith(".webp")) {
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer());
      if (isAnimatedWebpBytes(head)) return { kind: "animated_image" };
      return null;
    }

    // Check JPEG magic bytes even when MIME is generic/missing.
    const magic = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (isGifHeader(magic)) {
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer());
      return isAnimatedGifBytes(head) ? { kind: "animated_image" } : null;
    }
    if (isWebpHeader(magic)) {
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer());
      return isAnimatedWebpBytes(head) ? { kind: "animated_image" } : null;
    }
    if (magic.length < 2 || magic[0] !== 0xff || magic[1] !== 0xd8) {
      return null;
    }

    // Inspect primary XMP in the first 512 KB of the JPEG.
    const headBytes = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer());
    const xmp = extractPrimaryXmpFromJpeg(headBytes);
    const xmpRange = parseXmpMotionRange(xmp);

    const buildSplit = (coverEnd: number, motionStart: number, motionEnd: number, brand: string): MotionPhotoDetectionResult | null => {
      const motionSize = motionEnd - motionStart;
      if (coverEnd < MIN_MEDIA_BYTES || motionSize < MIN_MEDIA_BYTES || motionSize > MAX_MOTION_BYTES) {
        return null;
      }
      const base = baseFileName(file.name);
      const isQuickTime = brand === "qt  ";
      const motionMime = isQuickTime ? "video/quicktime" : "video/mp4";
      const motionExt = isQuickTime ? "mov" : "mp4";
      const coverBlob = file.slice(0, coverEnd, "image/jpeg");
      const motionBlob = file.slice(motionStart, motionEnd, motionMime);
      return {
        kind: "motion_photo",
        coverFile: new File([coverBlob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified }),
        motionFile: new File([motionBlob], `${base}.${motionExt}`, { type: motionMime, lastModified: file.lastModified }),
      };
    };

    if (xmpRange) {
      const start = file.size - xmpRange.startFromEnd;
      const end = start + xmpRange.length;
      if (start >= MIN_MEDIA_BYTES && end <= file.size && xmpRange.length <= MAX_MOTION_BYTES) {
        const candidateBytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
        const check = verifyIsoBmffSlice(candidateBytes, 0, candidateBytes.length);
        if (check.valid) {
          const split = buildSplit(start, start, end, check.brand);
          if (split) return split;
        }
      }
    }

    // Fallback: scan trailing 30 MB for a valid ISO BMFF container (ftyp + moov + mdat).
    if (file.size >= MIN_MEDIA_BYTES * 2) {
      const scanOffset = Math.max(0, file.size - MAX_TRAIL_SCAN_BYTES);
      const tailBytes = new Uint8Array(await file.slice(scanOffset, file.size).arrayBuffer());
      const found = findTrailingIsoBmff(tailBytes);
      if (found) {
        const absStart = scanOffset + found.start;
        const absEnd = scanOffset + found.end;
        return buildSplit(absStart, absStart, absEnd, found.brand);
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Probes a local video File's duration in milliseconds (best-effort, resolves null on failure/timeout).
 */
export function probeVideoDurationMs(file: File, timeoutMs = 3500): Promise<number | null> {
  if (typeof document === "undefined" || !file) return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      const dur = video.duration;
      finish(Number.isFinite(dur) && dur > 0 ? Math.round(dur * 1000) : null);
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}
