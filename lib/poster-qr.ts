import QRCode from "qrcode";

export const HEIKA_POSTER_QR_URL = "https://heika.cloud/?mine=explore&from=poster";

let cachedQrPromiseMap = new Map<string, Promise<HTMLImageElement | null>>();

/**
 * Generates a crisp, scannable QR code image tinted to harmonize with the poster surface.
 * Defaults to a transparent background, margin 2 quiet zone, and ECC level Q for high scan
 * resilience on paper/textured/photo backdrops.
 */
export async function loadPosterQrImage(opts?: {
  url?: string;
  darkColor?: string;
  lightColor?: string;
  transparent?: boolean;
  margin?: number;
  errorCorrectionLevel?: "L" | "M" | "Q" | "H";
  size?: number;
}): Promise<HTMLImageElement | null> {
  if (typeof document === "undefined") return null;
  const targetUrl = opts?.url || HEIKA_POSTER_QR_URL;
  const darkColor = opts?.darkColor || "#181B24";
  const transparent = opts?.transparent ?? true;
  const lightColor = transparent ? "#00000000" : opts?.lightColor || "#FFFFFF";
  const margin = opts?.margin ?? 2;
  const errorCorrectionLevel = opts?.errorCorrectionLevel || "Q";
  const size = opts?.size || 240;
  const key = `${targetUrl}|${darkColor}|${lightColor}|${margin}|${errorCorrectionLevel}|${size}`;

  const existing = cachedQrPromiseMap.get(key);
  if (existing) return existing;

  const task = QRCode.toDataURL(targetUrl, {
    width: size,
    margin,
    errorCorrectionLevel,
    color: {
      dark: darkColor,
      light: lightColor,
    },
  })
    .then(
      (dataUrl) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        }),
    )
    .catch(() => null);

  cachedQrPromiseMap.set(key, task);
  return task;
}

export type AdaptiveQrPalette = {
  fg: string;
  isLightBg: boolean;
  luminance: number;
  stdDev: number;
  needsSoftHalo: boolean;
  haloColor: string;
};

function srgbChannelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

/**
 * Determines whether a hex color (#RGB / #RRGGBB / #RRGGBBAA) or rgb(...) string reads as light.
 */
export function isColorLight(color: string | undefined, fallback = true): boolean {
  if (!color) return fallback;
  const raw = color.trim();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(raw);
  if (hexMatch) {
    let h = hexMatch[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return relativeLuminance(r, g, b) >= 0.42;
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(raw);
  if (rgbMatch) {
    return (
      relativeLuminance(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])) >= 0.42
    );
  }
  return fallback;
}

/**
 * Samples the actual canvas region behind a QR slot to pick crisp high-contrast ink.
 * Safely catches SecurityError (CORS-tainted canvas) and falls back to `fallbackIsLight`.
 * When local contrast variance is high (extremely busy photo backdrop), flags `needsSoftHalo`
 * so the renderer can lay down a subtle edge-less radial feather instead of a hard white box.
 */
export function resolveAdaptiveQrPalette(
  ctx: CanvasRenderingContext2D | null,
  x: number,
  y: number,
  size: number,
  fallbackIsLight = true,
  opts?: {
    lightBgInk?: string;
    darkBgInk?: string;
    haloThreshold?: number;
  },
): AdaptiveQrPalette {
  const lightBgInk = opts?.lightBgInk || "#181B24";
  const darkBgInk = opts?.darkBgInk || "#F5F2EB";
  const haloThreshold = opts?.haloThreshold ?? 0.16;

  let luminance = fallbackIsLight ? 0.85 : 0.08;
  let stdDev = 0;

  if (ctx && ctx.canvas && ctx.canvas.width > 0 && ctx.canvas.height > 0 && size > 0) {
    try {
      const tf = typeof ctx.getTransform === "function" ? ctx.getTransform() : null;
      const sx = tf ? Math.round(x * tf.a + tf.e) : Math.round(x);
      const sy = tf ? Math.round(y * tf.d + tf.f) : Math.round(y);
      const sw = tf ? Math.round(size * tf.a) : Math.round(size);
      const sh = tf ? Math.round(size * tf.d) : Math.round(size);

      const cx = Math.max(0, Math.min(ctx.canvas.width - 1, sx));
      const cy = Math.max(0, Math.min(ctx.canvas.height - 1, sy));
      const cw = Math.max(1, Math.min(ctx.canvas.width - cx, Math.max(1, sw)));
      const ch = Math.max(1, Math.min(ctx.canvas.height - cy, Math.max(1, sh)));

      const imgData = ctx.getImageData(cx, cy, cw, ch).data;
      const totalPx = cw * ch;
      const step = Math.max(1, Math.floor(Math.sqrt(totalPx / 400)));
      let sum = 0;
      let sumSq = 0;
      let count = 0;

      for (let py = 0; py < ch; py += step) {
        const rowOff = py * cw * 4;
        for (let px = 0; px < cw; px += step) {
          const i = rowOff + px * 4;
          const a = imgData[i + 3] / 255;
          if (a < 0.05) continue;
          const lum = relativeLuminance(imgData[i], imgData[i + 1], imgData[i + 2]);
          sum += lum;
          sumSq += lum * lum;
          count += 1;
        }
      }

      if (count > 0) {
        luminance = sum / count;
        const variance = Math.max(0, sumSq / count - luminance * luminance);
        stdDev = Math.sqrt(variance);
      }
    } catch {
      luminance = fallbackIsLight ? 0.85 : 0.08;
      stdDev = 0;
    }
  }

  const isLightBg = luminance >= 0.42;
  const fg = isLightBg ? lightBgInk : darkBgInk;
  const needsSoftHalo = stdDev >= haloThreshold;
  const haloColor = isLightBg ? "rgba(248, 244, 236, 0.46)" : "rgba(10, 12, 18, 0.48)";

  return {
    fg,
    isLightBg,
    luminance,
    stdDev,
    needsSoftHalo,
    haloColor,
  };
}

/**
 * Stamps a QR code onto a poster canvas.
 * With `borderless: true`, skips the white rounded card, shadow, and border completely so the
 * transparent QR blends directly onto the poster paper/surface. Optional `halo` adds only a soft,
 * edge-less same-tone radial feather for ultra-busy photo regions (never a white rectangle).
 */
export function drawPosterQrBadge(
  ctx: CanvasRenderingContext2D,
  qrImg: HTMLImageElement,
  opts: {
    x: number;
    y: number;
    size: number;
    bg?: string;
    border?: string;
    textColor?: string;
    label?: string;
    fontStack?: string;
    borderless?: boolean;
    halo?: boolean;
    haloColor?: string;
  },
) {
  const {
    x,
    y,
    size,
    bg = "#FFFFFF",
    border = "rgba(0,0,0,0.12)",
    textColor = "#3A3E4A",
    label = "",
    fontStack = '"LXGW WenKai", sans-serif',
    borderless = false,
    halo = false,
    haloColor = "rgba(248,244,236,0.44)",
  } = opts;

  ctx.save();
  if (borderless) {
    if (halo) {
      const cx = x + size / 2;
      const cy = y + size / 2;
      const rad = size * 0.78;
      const grad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, rad);
      grad.addColorStop(0, haloColor);
      grad.addColorStop(0.55, haloColor.replace(/[\d.]+\)$/, "0.18)"));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.drawImage(qrImg, x, y, size, size);
    if (label) {
      ctx.fillStyle = textColor;
      ctx.font = `500 18px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.fillText(label, x + size / 2, y + size + 20);
      ctx.textAlign = "left";
    }
    ctx.restore();
    return;
  }

  const pad = 8;
  const box = size + pad * 2;
  ctx.fillStyle = bg;
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, box, box, 14);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.drawImage(qrImg, x + pad, y + pad, size, size);

  if (label) {
    ctx.fillStyle = textColor;
    ctx.font = `500 18px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.fillText(label, x + box / 2, y + box + 22);
    ctx.textAlign = "left";
  }
  ctx.restore();
}
