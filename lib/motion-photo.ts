/**
 * Client-side Motion Photo detector & splitter + animated GIF/WebP detector.
 *
 * CRITICAL: Always run this BEFORE passing an image file through canvas/compressUploadImage(),
 * otherwise the trailing MP4 payload in Android Motion Photos (Google/Pixel, Xiaomi,
 * OPPO, OnePlus, Realme, vivo, iQOO) or animated frames in GIF/WebP will be stripped.
 */

export type MotionPhotoDetectionResult =
  | {
      kind: "motion_photo";
      coverFile: File;
      motionFile: File;
      presentationTimestampUs?: number;
    }
  | { kind: "animated_image" };

const MAX_SCAN_BYTES = 80 * 1024 * 1024;
const MAX_TRAIL_SCAN_BYTES = 45 * 1024 * 1024;
const MAX_MOTION_BYTES = 35 * 1024 * 1024;
const MAX_XMP_SCAN_BYTES = 4 * 1024 * 1024;
const MAX_EXT_XMP_BYTES = 2 * 1024 * 1024;
const MAX_ISO_BOX_COUNT = 256;
const MIN_MEDIA_BYTES = 1024;
const EOI_SEARCH_WINDOW_BYTES = 64 * 1024;

const ALLOWED_FTYP_BRANDS = new Set([
  "mp41",
  "mp42",
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "iso7",
  "iso8",
  "qt  ",
  "avc1",
  "hvc1",
  "hev1",
  "av01",
  "mp4v",
  "mmp4",
  "f4v ",
  "heix",
  "M4V ",
  "M4VP",
  "3gp4",
  "3gp5",
]);

const HEIF_IMAGE_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "mif1",
  "msf1",
]);

const KNOWN_TOP_LEVEL_BOXES = new Set([
  "ftyp",
  "styp",
  "moov",
  "mdat",
  "moof",
  "mfra",
  "sidx",
  "ssix",
  "free",
  "skip",
  "wide",
  "uuid",
  "meta",
  "udta",
  "pdin",
  "prft",
  "emsg",
  "meco",
  "jp  ",
  "jP  ",
  "tapt",
]);

const XMP_STD_SIG = "http://ns.adobe.com/xap/1.0/\0";
const XMP_EXT_SIG = "http://ns.adobe.com/xmp/extension/\0";

const XMP_NS_PREFIX = "(?:olive|oplus|opCamera|vivo|miui|GCamera|cam)";

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
  return readAscii(bytes, 0, bytes.length);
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

function isPrintableFourCC(tag: string): boolean {
  if (tag.length !== 4) return false;
  for (let i = 0; i < 4; i += 1) {
    const code = tag.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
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
    if (introducer === 0x3b) break;
    if (introducer === 0x2c) {
      imageDescriptors += 1;
      if (imageDescriptors >= 2) return true;
      if (pos + 9 > bytes.length) break;
      const imgPacked = bytes[pos + 8];
      pos += 9;
      if (imgPacked & 0x80) {
        pos += 3 * (1 << ((imgPacked & 0x07) + 1));
      }
      if (pos >= bytes.length) break;
      pos += 1;
      while (pos < bytes.length) {
        const subLen = bytes[pos];
        pos += 1;
        if (subLen === 0) break;
        pos += subLen;
      }
    } else if (introducer === 0x21) {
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
      break;
    }
  }
  return imageDescriptors >= 2 || gceCount >= 2;
}

function isWebpHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  return readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP";
}

function isAnimatedWebpBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || !isWebpHeader(bytes)) return false;
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, pos, 4);
    const size = readUint32LE(bytes, pos + 4);
    const payload = pos + 8;
    if (fourcc === "VP8X" && size >= 1 && payload < bytes.length) {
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

function isHeifHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const ftypSize = readUint32BE(bytes, 0);
  const ftypType = readAscii(bytes, 4, 4);
  const majorBrand = readAscii(bytes, 8, 4);
  return ftypType === "ftyp" && ftypSize >= 16 && ftypSize <= 256 && HEIF_IMAGE_BRANDS.has(majorBrand);
}

type IsoBmffCheck = { valid: boolean; brand: string; validEndOffset: number };

/**
 * Validates an ISO BMFF container starting at `startOffset`, walking up to 256 top-level boxes.
 * Accepts both standard (`moov`+`mdat`) and fragmented MP4 (`moof`+`mdat`).
 * Trims trailing vendor footer garbage (e.g. `VIVO_LIVE_PHOTO_END`, `OPLUS`, `LIVE_PHOTO`)
 * by returning the exact end offset of the last valid top-level ISO BMFF box.
 */
function verifyIsoBmffSlice(
  bytes: Uint8Array,
  startOffset: number,
  endOffset: number,
  rejectHeifMajorBrands = false,
): IsoBmffCheck {
  const available = endOffset - startOffset;
  if (available < 24 || startOffset < 0 || endOffset > bytes.length) {
    return { valid: false, brand: "", validEndOffset: 0 };
  }
  const ftypType = readAscii(bytes, startOffset + 4, 4);
  if (ftypType !== "ftyp") return { valid: false, brand: "", validEndOffset: 0 };
  const ftypSize = readUint32BE(bytes, startOffset);
  if (ftypSize < 16 || ftypSize > 256 || startOffset + ftypSize > endOffset) {
    return { valid: false, brand: "", validEndOffset: 0 };
  }
  const brand = readAscii(bytes, startOffset + 8, 4);
  if (!ALLOWED_FTYP_BRANDS.has(brand)) return { valid: false, brand: "", validEndOffset: 0 };
  if (rejectHeifMajorBrands && HEIF_IMAGE_BRANDS.has(brand)) {
    return { valid: false, brand: "", validEndOffset: 0 };
  }

  let pos = startOffset;
  let hasMoov = false;
  let hasMoof = false;
  let hasMdat = false;
  let lastValidEnd = startOffset;
  let boxCount = 0;

  while (pos + 8 <= endOffset && boxCount < MAX_ISO_BOX_COUNT) {
    const isComplete = (hasMoov || hasMoof) && hasMdat;
    const rawSize = readUint32BE(bytes, pos);
    const boxType = readAscii(bytes, pos + 4, 4);
    if (isComplete && !KNOWN_TOP_LEVEL_BOXES.has(boxType)) break;
    if (!isComplete && !isPrintableFourCC(boxType)) {
      return { valid: false, brand: "", validEndOffset: 0 };
    }

    let boxSize = rawSize;
    let headerLen = 8;
    if (rawSize === 1) {
      if (pos + 16 > endOffset) {
        return isComplete
          ? { valid: true, brand, validEndOffset: lastValidEnd }
          : { valid: false, brand: "", validEndOffset: 0 };
      }
      boxSize = readUint64BE(bytes, pos + 8);
      headerLen = 16;
    } else if (rawSize === 0) {
      if (isComplete && boxType !== "mdat") break;
      boxSize = endOffset - pos;
    }
    if (boxSize < headerLen || pos + boxSize > endOffset) {
      return isComplete
        ? { valid: true, brand, validEndOffset: lastValidEnd }
        : { valid: false, brand: "", validEndOffset: 0 };
    }

    if (boxType === "moov") hasMoov = true;
    else if (boxType === "moof") hasMoof = true;
    else if (boxType === "mdat") hasMdat = true;

    pos += boxSize;
    lastValidEnd = pos;
    boxCount += 1;
    if (rawSize === 0) break;
  }

  if ((hasMoov || hasMoof) && hasMdat) {
    return { valid: true, brand, validEndOffset: lastValidEnd };
  }
  return { valid: false, brand: "", validEndOffset: 0 };
}

function extractAllXmpFromJpeg(bytes: Uint8Array): string[] {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return [];
  const results: string[] = [];
  const extByGuid = new Map<string, { total: number; chunks: Array<{ offset: number; data: Uint8Array }> }>();
  let pos = 2;

  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) break;
    while (pos < bytes.length && bytes[pos] === 0xff) pos += 1;
    if (pos >= bytes.length) break;
    const marker = bytes[pos];
    pos += 1;

    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (pos + 2 > bytes.length) break;
    const segLen = (bytes[pos] << 8) | bytes[pos + 1];
    if (segLen < 2 || pos + segLen > bytes.length) break;

    if (marker === 0xe1 && segLen > 2 + XMP_STD_SIG.length) {
      const payloadStart = pos + 2;
      const payloadEnd = pos + segLen;
      const stdSig = readAscii(bytes, payloadStart, XMP_STD_SIG.length);
      if (stdSig === XMP_STD_SIG) {
        results.push(decodeUtf8(bytes.subarray(payloadStart + XMP_STD_SIG.length, payloadEnd)));
      } else if (segLen > 2 + XMP_EXT_SIG.length + 40) {
        const extSig = readAscii(bytes, payloadStart, XMP_EXT_SIG.length);
        if (extSig === XMP_EXT_SIG) {
          const metaStart = payloadStart + XMP_EXT_SIG.length;
          const guid = readAscii(bytes, metaStart, 32);
          const chunkOffset = readUint32BE(bytes, metaStart + 36);
          const chunkData = bytes.subarray(metaStart + 40, payloadEnd);
          if (chunkData.length > 0) {
            let bucket = extByGuid.get(guid);
            if (!bucket) {
              bucket = { total: 0, chunks: [] };
              extByGuid.set(guid, bucket);
            }
            if (bucket.total + chunkData.length <= MAX_EXT_XMP_BYTES) {
              bucket.chunks.push({ offset: chunkOffset, data: chunkData });
              bucket.total += chunkData.length;
            }
          }
        }
      }
    }
    pos += segLen;
  }

  for (const bucket of extByGuid.values()) {
    if (bucket.total <= 0) continue;
    bucket.chunks.sort((a, b) => a.offset - b.offset);
    const merged = new Uint8Array(bucket.total);
    let cursor = 0;
    for (const chunk of bucket.chunks) {
      merged.set(chunk.data, cursor);
      cursor += chunk.data.length;
    }
    results.push(decodeUtf8(merged));
  }

  return results;
}

function extractEmbeddedXmpFromBytes(bytes: Uint8Array, out: string[]): void {
  const raw = readAscii(bytes, 0, bytes.length);
  const metaRegex = /<x:xmpmeta\b[\s\S]*?<\/x:xmpmeta>/gi;
  let m: RegExpExecArray | null;
  let found = false;
  while ((m = metaRegex.exec(raw)) !== null) {
    found = true;
    out.push(decodeUtf8(bytes.subarray(m.index, m.index + m[0].length)));
  }
  if (!found) {
    const rdfRegex = /<rdf:RDF\b[\s\S]*?<\/rdf:RDF>/gi;
    while ((m = rdfRegex.exec(raw)) !== null) {
      out.push(decodeUtf8(bytes.subarray(m.index, m.index + m[0].length)));
    }
  }
}

type XmpMotionCandidate = { startFromEnd: number; length: number; allowAbsolute?: boolean };

function parseXmpMotionCandidates(xmp: string): XmpMotionCandidate[] {
  if (!xmp) return [];
  const candidates: XmpMotionCandidate[] = [];

  // 1) Container:Directory (Google v2 / Ultra HDR GainMap / OPPO / OnePlus / Realme / vivo / Xiaomi)
  const dirBlocks = xmp.match(/<(?:Container|GContainer):Directory\b[\s\S]*?<\/(?:Container|GContainer):Directory>/gi) || [xmp];
  for (const dirBlock of dirBlocks) {
    const itemBlocks =
      dirBlock.match(/<(?:Container|GContainer):Item\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:Container|GContainer):Item>)/gi) ||
      dirBlock.match(/<rdf:li\b[\s\S]*?(?:\/>|<\/rdf:li>)/gi) ||
      [];
    if (itemBlocks.length === 0) continue;

    const itemMatches: { semantic: string; mime: string; length: number; padding: number }[] = [];
    for (const block of itemBlocks) {
      const semantic =
        block.match(/Item:Semantic\s*=\s*["']([^"']+)["']/i)?.[1] ||
        block.match(/<Item:Semantic[^>]*>\s*([^<]+?)\s*<\/Item:Semantic>/i)?.[1] ||
        "";
      const mime =
        block.match(/Item:Mime\s*=\s*["']([^"']+)["']/i)?.[1] ||
        block.match(/<Item:Mime[^>]*>\s*([^<]+?)\s*<\/Item:Mime>/i)?.[1] ||
        "";
      const lengthRaw =
        block.match(/Item:Length\s*=\s*["'](\d+)["']/i)?.[1] ||
        block.match(/<Item:Length[^>]*>\s*(\d+)\s*<\/Item:Length>/i)?.[1];
      const paddingRaw =
        block.match(/Item:Padding\s*=\s*["'](\d+)["']/i)?.[1] ||
        block.match(/<Item:Padding[^>]*>\s*(\d+)\s*<\/Item:Padding>/i)?.[1];
      const length = lengthRaw ? Number.parseInt(lengthRaw, 10) : 0;
      const padding = paddingRaw ? Number.parseInt(paddingRaw, 10) : 0;
      if (semantic || mime || length) {
        itemMatches.push({
          semantic: semantic.trim(),
          mime: mime.trim().toLowerCase(),
          length: Number.isFinite(length) ? length : 0,
          padding: Number.isFinite(padding) ? padding : 0,
        });
      }
    }

    const motionIdx = itemMatches.findIndex((entry) => {
      const matchesVideo =
        /^(?:MotionPhoto|MicroVideo|Video|OLivePhoto)$/i.test(entry.semantic) ||
        /^video\//i.test(entry.mime);
      const mimeOk = !entry.mime || /^video\//i.test(entry.mime);
      return matchesVideo && mimeOk && entry.length >= MIN_MEDIA_BYTES;
    });

    if (motionIdx >= 0) {
      const motionItem = itemMatches[motionIdx];
      let afterBytes = 0;
      for (let i = motionIdx + 1; i < itemMatches.length; i += 1) {
        afterBytes += Math.max(0, itemMatches[i].length) + Math.max(0, itemMatches[i].padding);
      }
      const ownPadding = Math.max(0, motionItem.padding);
      // Include motion item's own Item:Padding per Google Container Directory spec.
      candidates.push({
        startFromEnd: motionItem.length + ownPadding + afterBytes,
        length: motionItem.length,
      });
      // Fallback for encoders that omit motion item's own padding from tail offset.
      if (ownPadding > 0) {
        candidates.push({
          startFromEnd: motionItem.length + afterBytes,
          length: motionItem.length,
        });
      }
    }
  }

  // 2) Offset & length attributes/elements (Google v1, OPPO olive/oplus/opCamera, vivo, miui, cam)
  const microVideoFlag =
    xmp.match(/GCamera\s*:\s*MicroVideo\s*=\s*["']([01])["']/i)?.[1] ??
    xmp.match(/<GCamera\s*:\s*MicroVideo>\s*([01])\s*<\/GCamera\s*:\s*MicroVideo>/i)?.[1];
  const hasOemHints = /(?:olive|oplus|opCamera|vivo)\s*:/i.test(xmp);

  if (microVideoFlag !== "0" || hasOemHints) {
    const offsetAttrRegex = new RegExp(
      `(?:${XMP_NS_PREFIX}\\s*:\\s*)?(?:MicroVideoOffset|MotionPhotoOffset|OLivePhotoOffset)\\s*=\\s*["'](\\d+)["']`,
      "gi",
    );
    const offsetElemRegex = new RegExp(
      `<\\s*(?:${XMP_NS_PREFIX}\\s*:\\s*)?(?:MicroVideoOffset|MotionPhotoOffset|OLivePhotoOffset)\\s*>\\s*(\\d+)\\s*<`,
      "gi",
    );
    let m: RegExpExecArray | null;
    while ((m = offsetAttrRegex.exec(xmp)) !== null) {
      const offset = Number.parseInt(m[1], 10);
      if (Number.isFinite(offset) && offset >= MIN_MEDIA_BYTES) {
        candidates.push({ startFromEnd: offset, length: offset, allowAbsolute: true });
      }
    }
    while ((m = offsetElemRegex.exec(xmp)) !== null) {
      const offset = Number.parseInt(m[1], 10);
      if (Number.isFinite(offset) && offset >= MIN_MEDIA_BYTES) {
        candidates.push({ startFromEnd: offset, length: offset, allowAbsolute: true });
      }
    }
  }

  const lenAttrRegex = new RegExp(
    `(?:${XMP_NS_PREFIX}\\s*:\\s*)?(?:OliveVideoLength|MicroVideoLength|MotionPhotoLength|VideoLength)\\s*=\\s*["'](\\d+)["']`,
    "gi",
  );
  const lenElemRegex = new RegExp(
    `<\\s*(?:${XMP_NS_PREFIX}\\s*:\\s*)?(?:OliveVideoLength|MicroVideoLength|MotionPhotoLength|VideoLength)\\s*>\\s*(\\d+)\\s*<`,
    "gi",
  );
  let lm: RegExpExecArray | null;
  while ((lm = lenAttrRegex.exec(xmp)) !== null) {
    const len = Number.parseInt(lm[1], 10);
    if (Number.isFinite(len) && len >= MIN_MEDIA_BYTES) {
      candidates.push({ startFromEnd: len, length: len });
    }
  }
  while ((lm = lenElemRegex.exec(xmp)) !== null) {
    const len = Number.parseInt(lm[1], 10);
    if (Number.isFinite(len) && len >= MIN_MEDIA_BYTES) {
      candidates.push({ startFromEnd: len, length: len });
    }
  }

  return candidates;
}

function extractPresentationTimestampUs(xmpList: string[]): number | undefined {
  const attrRegex = new RegExp(
    `(?:${XMP_NS_PREFIX}\\s*:\\s*)?(?:MicroVideoPresentationTimestampUs|MotionPhotoPresentationTimestampUs)\\s*=\\s*["'](-?\\d+)["']`,
    "i",
  );
  const elemRegex = new RegExp(
    `<\\s*(?:${XMP_NS_PREFIX}\\s*:\\s*)?(?:MicroVideoPresentationTimestampUs|MotionPhotoPresentationTimestampUs)\\s*>\\s*(-?\\d+)\\s*<`,
    "i",
  );
  for (const xmp of xmpList) {
    const raw = xmp.match(attrRegex)?.[1] ?? xmp.match(elemRegex)?.[1];
    if (raw) {
      const value = Number.parseInt(raw, 10);
      if (Number.isFinite(value) && value >= 0) return value;
    }
  }
  return undefined;
}

function findJpegEoiNear(bytes: Uint8Array, endOffset: number): number | null {
  const limit = Math.min(bytes.length, endOffset);
  const start = Math.max(0, limit - EOI_SEARCH_WINDOW_BYTES);
  for (let i = limit - 2; i >= start; i -= 1) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
      return i + 2;
    }
  }
  return null;
}

function findTrailingIsoBmff(
  bytes: Uint8Array,
  minScanOffset = 2,
  rejectHeifMajorBrands = false,
): { start: number; end: number; brand: string } | null {
  const minScan = Math.max(minScanOffset, bytes.length - MAX_TRAIL_SCAN_BYTES);
  const limit = bytes.length - 24;
  for (let i = minScan; i <= limit; i += 1) {
    if (
      bytes[i + 4] !== 0x66 || // f
      bytes[i + 5] !== 0x74 || // t
      bytes[i + 6] !== 0x79 || // y
      bytes[i + 7] !== 0x70    // p
    ) {
      continue;
    }
    const check = verifyIsoBmffSlice(bytes, i, bytes.length, rejectHeifMajorBrands);
    if (check.valid) {
      return { start: i, end: check.validEndOffset, brand: check.brand };
    }
  }
  return null;
}

async function inspectHeifFile(file: File): Promise<{
  firstFtypSize: number;
  trailingStart: number | null;
  trailingEnd: number | null;
  trailingBrand: string;
  xmpList: string[];
}> {
  const head = new Uint8Array(await file.slice(0, Math.min(file.size, 32)).arrayBuffer());
  const firstFtypSize = Math.max(16, Math.min(256, readUint32BE(head, 0)));
  const xmpList: string[] = [];
  let pos = 0;
  let boxes = 0;

  while (pos + 8 <= file.size && boxes < MAX_ISO_BOX_COUNT) {
    const hdrBytes = new Uint8Array(await file.slice(pos, Math.min(file.size, pos + 16)).arrayBuffer());
    if (hdrBytes.length < 8) break;
    const rawSize = readUint32BE(hdrBytes, 0);
    const boxType = readAscii(hdrBytes, 4, 4);
    let boxSize = rawSize;
    let headerLen = 8;
    if (rawSize === 1) {
      if (hdrBytes.length < 16) break;
      boxSize = readUint64BE(hdrBytes, 8);
      headerLen = 16;
    } else if (rawSize === 0) {
      boxSize = file.size - pos;
    }
    if (boxSize < headerLen || pos + boxSize > file.size) break;

    if (pos >= firstFtypSize && pos >= 256 && boxType === "ftyp") {
      const candidateEnd = Math.min(file.size, pos + MAX_MOTION_BYTES + 1024);
      const sliceBytes = new Uint8Array(await file.slice(pos, candidateEnd).arrayBuffer());
      const check = verifyIsoBmffSlice(sliceBytes, 0, sliceBytes.length, true);
      if (check.valid) {
        return {
          firstFtypSize,
          trailingStart: pos,
          trailingEnd: pos + check.validEndOffset,
          trailingBrand: check.brand,
          xmpList,
        };
      }
    }

    if ((boxType === "meta" || boxType === "uuid") && boxSize > headerLen) {
      const readLen = Math.min(boxSize - headerLen, MAX_XMP_SCAN_BYTES, 2 * 1024 * 1024);
      const payload = new Uint8Array(await file.slice(pos + headerLen, pos + headerLen + readLen).arrayBuffer());
      extractEmbeddedXmpFromBytes(payload, xmpList);
    }

    if (rawSize === 0) break;
    pos += boxSize;
    boxes += 1;
  }

  return {
    firstFtypSize,
    trailingStart: null,
    trailingEnd: null,
    trailingBrand: "",
    xmpList,
  };
}

/**
 * Inspects a raw image File BEFORE canvas compression:
 * - Splits Android Motion Photo JPEGs / HEIC Live Photos into `{ kind: "motion_photo", coverFile, motionFile }`.
 * - Flags animated GIF / animated WebP as `{ kind: "animated_image" }`.
 * - Returns `null` for plain static images or unsupported/corrupt inputs.
 */
export async function detectAndSplitMotionPhoto(file: File): Promise<MotionPhotoDetectionResult | null> {
  if (!file || file.size < 16 || file.size > MAX_SCAN_BYTES) return null;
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

    // Check magic bytes even when MIME is generic/missing.
    const magic = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (isGifHeader(magic)) {
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, 4 * 1024 * 1024)).arrayBuffer());
      return isAnimatedGifBytes(head) ? { kind: "animated_image" } : null;
    }
    if (isWebpHeader(magic)) {
      const head = new Uint8Array(await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer());
      return isAnimatedWebpBytes(head) ? { kind: "animated_image" } : null;
    }

    const isJpeg = magic.length >= 2 && magic[0] === 0xff && magic[1] === 0xd8;
    const isHeif = !isJpeg && isHeifHeader(magic);
    if (!isJpeg && !isHeif) {
      return null;
    }

    const buildSplit = (
      coverEnd: number,
      motionStart: number,
      motionEnd: number,
      brand: string,
      coverMime: string,
      coverExt: string,
      presentationTimestampUs?: number,
    ): MotionPhotoDetectionResult | null => {
      const motionSize = motionEnd - motionStart;
      if (coverEnd < MIN_MEDIA_BYTES || motionSize < MIN_MEDIA_BYTES || motionSize > MAX_MOTION_BYTES) {
        return null;
      }
      const base = baseFileName(file.name);
      const isQuickTime = brand === "qt  ";
      const motionMime = isQuickTime ? "video/quicktime" : "video/mp4";
      const motionExt = isQuickTime ? "mov" : "mp4";
      const coverBlob = file.slice(0, coverEnd, coverMime);
      const motionBlob = file.slice(motionStart, motionEnd, motionMime);
      const result: MotionPhotoDetectionResult = {
        kind: "motion_photo",
        coverFile: new File([coverBlob], `${base}.${coverExt}`, { type: coverMime, lastModified: file.lastModified }),
        motionFile: new File([motionBlob], `${base}.${motionExt}`, { type: motionMime, lastModified: file.lastModified }),
      };
      if (presentationTimestampUs !== undefined) {
        result.presentationTimestampUs = presentationTimestampUs;
      }
      return result;
    };

    const resolveCoverEnd = async (motionStart: number): Promise<number> => {
      if (!isJpeg) return motionStart;
      const winStart = Math.max(0, motionStart - EOI_SEARCH_WINDOW_BYTES);
      const tail = new Uint8Array(await file.slice(winStart, motionStart).arrayBuffer());
      const eoiRel = findJpegEoiNear(tail, tail.length);
      if (eoiRel !== null && winStart + eoiRel >= MIN_MEDIA_BYTES) {
        return winStart + eoiRel;
      }
      return motionStart;
    };

    const coverMime = isHeif ? "image/heic" : "image/jpeg";
    const coverExt = isHeif ? (name.endsWith(".heif") ? "heif" : "heic") : "jpg";
    let xmpList: string[] = [];
    let minStart = 256;

    if (isHeif) {
      const heif = await inspectHeifFile(file);
      xmpList = heif.xmpList;
      minStart = Math.max(heif.firstFtypSize, 256);
      const presentationTimestampUs = extractPresentationTimestampUs(xmpList);
      if (heif.trailingStart !== null && heif.trailingEnd !== null) {
        const split = buildSplit(
          heif.trailingStart,
          heif.trailingStart,
          heif.trailingEnd,
          heif.trailingBrand,
          coverMime,
          coverExt,
          presentationTimestampUs,
        );
        if (split) return split;
      }
    } else {
      const headBytes = new Uint8Array(await file.slice(0, Math.min(file.size, MAX_XMP_SCAN_BYTES)).arrayBuffer());
      xmpList = extractAllXmpFromJpeg(headBytes);
    }

    const presentationTimestampUs = extractPresentationTimestampUs(xmpList);

    // Priority A/B: XMP Container:Directory (GainMap / Padding) & OEM offset/length tags
    for (const xmp of xmpList) {
      const candidates = parseXmpMotionCandidates(xmp);
      for (const cand of candidates) {
        if (cand.startFromEnd >= MIN_MEDIA_BYTES && cand.startFromEnd <= file.size - minStart) {
          const start = file.size - cand.startFromEnd;
          const declaredEnd = cand.length >= MIN_MEDIA_BYTES ? Math.min(file.size, start + cand.length) : file.size;
          if (start >= minStart && declaredEnd > start && declaredEnd - start <= MAX_MOTION_BYTES + 1024 * 1024) {
            const candidateBytes = new Uint8Array(await file.slice(start, declaredEnd).arrayBuffer());
            let check = verifyIsoBmffSlice(candidateBytes, 0, candidateBytes.length, isHeif);
            if (!check.valid && declaredEnd < file.size) {
              const fallbackEnd = Math.min(file.size, start + MAX_MOTION_BYTES + 1024 * 1024);
              const fallbackBytes = new Uint8Array(await file.slice(start, fallbackEnd).arrayBuffer());
              check = verifyIsoBmffSlice(fallbackBytes, 0, fallbackBytes.length, isHeif);
            }
            if (check.valid) {
              const motionEnd = start + check.validEndOffset;
              const coverEnd = await resolveCoverEnd(start);
              const split = buildSplit(coverEnd, start, motionEnd, check.brand, coverMime, coverExt, presentationTimestampUs);
              if (split) return split;
            }
          }
        }
        if (cand.allowAbsolute && cand.startFromEnd >= minStart && cand.startFromEnd < file.size - MIN_MEDIA_BYTES) {
          const absStart = cand.startFromEnd;
          const maxEnd = Math.min(file.size, absStart + MAX_MOTION_BYTES + 1024 * 1024);
          const candidateBytes = new Uint8Array(await file.slice(absStart, maxEnd).arrayBuffer());
          const check = verifyIsoBmffSlice(candidateBytes, 0, candidateBytes.length, isHeif);
          if (check.valid) {
            const motionEnd = absStart + check.validEndOffset;
            const coverEnd = await resolveCoverEnd(absStart);
            const split = buildSplit(coverEnd, absStart, motionEnd, check.brand, coverMime, coverExt, presentationTimestampUs);
            if (split) return split;
          }
        }
      }
    }

    // Priority C: Fallback scan trailing 45 MB for a valid ISO BMFF container (moov+mdat or moof+mdat).
    if (file.size >= MIN_MEDIA_BYTES * 2) {
      const scanOffset = Math.max(minStart, file.size - MAX_TRAIL_SCAN_BYTES);
      const tailBytes = new Uint8Array(await file.slice(scanOffset, file.size).arrayBuffer());
      const found = findTrailingIsoBmff(tailBytes, 0, isHeif);
      if (found) {
        const absStart = scanOffset + found.start;
        const absEnd = scanOffset + found.end;
        const coverEnd = await resolveCoverEnd(absStart);
        return buildSplit(coverEnd, absStart, absEnd, found.brand, coverMime, coverExt, presentationTimestampUs);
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
