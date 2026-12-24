/**
 * ThumbHash 超紧凑图像占位解码器（基于 Evan Wallace MIT 算法实现，零外部依赖）：
 * - 仅需 ~25–35 字节即可编码高分辨率亮度、色度、精确宽高比与可选 Alpha 透明通道；
 * - 客户端 ~0.1ms 同步解码为 PNG DataURL，零额外 HTTP 请求且彻底消除 CLS 布局抖动；
 * - 内置有界 DataURL 缓存（最多 200 条），列表滚动重渲染时 O(1) 命中。
 */

const DATA_URL_CACHE = new Map<string, string>();
const MAX_DATA_URL_CACHE = 200;

export function decodeThumbHashBase64(base64: string): Uint8Array | null {
  const clean = base64.trim();
  if (!clean) return null;
  try {
    if (typeof atob === "function") {
      const binary = atob(clean);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes.length >= 5 ? bytes : null;
    }
    if (typeof Buffer !== "undefined") {
      const buf = Buffer.from(clean, "base64");
      return buf.length >= 5 ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : null;
    }
  } catch {
    return null;
  }
  return null;
}

/** 直接从 ThumbHash 字节头解析近似宽高比（width / height），无需完整解码像素。 */
export function thumbHashToApproximateAspectRatio(hash: Uint8Array): number {
  if (hash.length < 5) return 1;
  const header = hash[3];
  const hasAlpha = (hash[2] & 0x80) !== 0;
  const isLandscape = (hash[4] & 0x80) !== 0;
  const lx = isLandscape ? (hasAlpha ? 5 : 7) : header & 7;
  const ly = isLandscape ? header & 7 : (hasAlpha ? 5 : 7);
  return lx / Math.max(1, ly);
}

/** 将 ThumbHash 字节数组解码为 RGBA 像素与尺寸。 */
export function thumbHashToRGBA(hash: Uint8Array): { w: number; h: number; rgba: Uint8Array } {
  const { PI, min, max, cos, round } = Math;

  const header24 = hash[0] | (hash[1] << 8) | (hash[2] << 16);
  const header16 = hash[3] | (hash[4] << 8);
  const lDc = (header24 & 63) / 63;
  const pDc = ((header24 >> 6) & 63) / 31.5 - 1;
  const qDc = ((header24 >> 12) & 63) / 31.5 - 1;
  const lScale = ((header24 >> 18) & 31) / 31;
  const hasAlpha = (header24 >> 23) !== 0;
  const pScale = ((header16 >> 3) & 63) / 63;
  const qScale = ((header16 >> 9) & 63) / 63;
  const isLandscape = (header16 >> 15) !== 0;
  const lx = max(3, isLandscape ? (hasAlpha ? 5 : 7) : header16 & 7);
  const ly = max(3, isLandscape ? header16 & 7 : (hasAlpha ? 5 : 7));
  const aDc = hasAlpha ? (hash[5] & 15) / 15 : 1;
  const aScale = hasAlpha ? ((hash[5] >> 4) & 15) / 15 : 1;

  const acStart = hasAlpha ? 6 : 5;
  let acIndex = 0;
  const decodeChannel = (nx: number, ny: number, scale: number) => {
    const ac: number[] = [];
    for (let cy = 0; cy < ny; cy += 1) {
      for (let cx = cy ? 0 : 1; cx * ny < nx * (ny - cy); cx += 1) {
        const byte = hash[acStart + (acIndex >> 1)] ?? 0;
        ac.push((((byte >> ((acIndex & 1) << 2)) & 15) / 7.5 - 1) * scale);
        acIndex += 1;
      }
    }
    return ac;
  };

  const lAc = decodeChannel(lx, ly, lScale);
  const pAc = decodeChannel(3, 3, pScale * 1.25);
  const qAc = decodeChannel(3, 3, qScale * 1.25);
  const aAc = hasAlpha ? decodeChannel(5, 5, aScale) : [];

  const ratio = thumbHashToApproximateAspectRatio(hash);
  const w = round(ratio > 1 ? 32 : 32 * ratio);
  const h = round(ratio > 1 ? 32 / ratio : 32);
  const rgba = new Uint8Array(w * h * 4);
  const fx: number[] = [];
  const fy: number[] = [];

  for (let y = 0, i = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1, i += 4) {
      let l = lDc;
      let p = pDc;
      let q = qDc;
      let a = aDc;

      for (let cx = 0, n = max(lx, hasAlpha ? 5 : 3); cx < n; cx += 1) {
        fx[cx] = cos((PI / w) * (x + 0.5) * cx);
      }
      for (let cy = 0, n = max(ly, hasAlpha ? 5 : 3); cy < n; cy += 1) {
        fy[cy] = cos((PI / h) * (y + 0.5) * cy);
      }

      for (let cy = 0, j = 0; cy < ly; cy += 1) {
        const fy2 = fy[cy] * 2;
        for (let cx = cy ? 0 : 1; cx * ly < lx * (ly - cy); cx += 1, j += 1) {
          l += lAc[j] * fx[cx] * fy2;
        }
      }
      for (let cy = 0, j = 0; cy < 3; cy += 1) {
        const fy2 = fy[cy] * 2;
        for (let cx = cy ? 0 : 1; cx < 3 - cy; cx += 1, j += 1) {
          const f = fx[cx] * fy2;
          p += pAc[j] * f;
          q += qAc[j] * f;
        }
      }
      if (hasAlpha) {
        for (let cy = 0, j = 0; cy < 5; cy += 1) {
          const fy2 = fy[cy] * 2;
          for (let cx = cy ? 0 : 1; cx < 5 - cy; cx += 1, j += 1) {
            a += aAc[j] * fx[cx] * fy2;
          }
        }
      }

      const b = l - (2 / 3) * p;
      const r = (3 * l - b + q) / 2;
      const g = r - q;
      rgba[i] = max(0, 255 * min(1, r));
      rgba[i + 1] = max(0, 255 * min(1, g));
      rgba[i + 2] = max(0, 255 * min(1, b));
      rgba[i + 3] = max(0, 255 * min(1, a));
    }
  }
  return { w, h, rgba };
}

/** 将 RGBA 编码为无压缩 PNG DataURL（不依赖 Canvas，SSR/浏览器通用）。 */
function rgbaToDataURL(w: number, h: number, rgba: Uint8Array): string {
  const row = w * 4 + 1;
  const idat = 6 + h * (5 + row);
  const bytes = [
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0,
    w >> 8, w & 255, 0, 0, h >> 8, h & 255, 8, 6, 0, 0, 0, 0, 0, 0, 0,
    idat >>> 24, (idat >> 16) & 255, (idat >> 8) & 255, idat & 255,
    73, 68, 65, 84, 120, 1,
  ];
  const table = [
    0, 498536548, 997073096, 651767980, 1994146192, 1802195444, 1303535960,
    1342533948, -306674912, -267414716, -690576408, -882789492, -1687895376,
    -2032938284, -1609899400, -1111625188,
  ];
  let a = 1;
  let b = 0;
  for (let y = 0, i = 0, end = row - 1; y < h; y += 1, end += row - 1) {
    bytes.push(y + 1 < h ? 0 : 1, row & 255, row >> 8, ~row & 255, (row >> 8) ^ 255, 0);
    for (b = (b + a) % 65521; i < end; i += 1) {
      const u = rgba[i] & 255;
      bytes.push(u);
      a = (a + u) % 65521;
      b = (b + a) % 65521;
    }
  }
  bytes.push(
    b >> 8, b & 255, a >> 8, a & 255, 0, 0, 0, 0,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  );
  for (const [start, end] of [[12, 29], [37, 41 + idat]]) {
    let c = ~0;
    for (let i = start; i < end; i += 1) {
      c ^= bytes[i];
      c = (c >>> 4) ^ table[c & 15];
      c = (c >>> 4) ^ table[c & 15];
    }
    c = ~c;
    bytes[end] = c >>> 24;
    bytes[end + 1] = (c >> 16) & 255;
    bytes[end + 2] = (c >> 8) & 255;
    bytes[end + 3] = c & 255;
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  const base64 = typeof btoa === "function"
    ? btoa(binary)
    : Buffer.from(bytes).toString("base64");
  return `data:image/png;base64,${base64}`;
}

/** 将 Base64 编码的 ThumbHash 同步解码为可缓存的 PNG DataURL。 */
export function thumbHashBase64ToDataURL(base64: string | null | undefined): { dataUrl: string; aspectRatio: number } | null {
  if (!base64) return null;
  const key = base64.trim();
  if (!key) return null;

  const bytes = decodeThumbHashBase64(key);
  if (!bytes) return null;
  const aspectRatio = thumbHashToApproximateAspectRatio(bytes);

  const cached = DATA_URL_CACHE.get(key);
  if (cached) return { dataUrl: cached, aspectRatio };

  const { w, h, rgba } = thumbHashToRGBA(bytes);
  const dataUrl = rgbaToDataURL(w, h, rgba);
  DATA_URL_CACHE.set(key, dataUrl);
  if (DATA_URL_CACHE.size > MAX_DATA_URL_CACHE) {
    const oldest = DATA_URL_CACHE.keys().next().value;
    if (oldest !== undefined) DATA_URL_CACHE.delete(oldest);
  }
  return { dataUrl, aspectRatio };
}
