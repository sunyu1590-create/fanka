import QRCode from "qrcode";

export const HEIKA_POSTER_QR_URL = "https://heika.cloud/?mine=explore&from=poster";

let cachedQrPromiseMap = new Map<string, Promise<HTMLImageElement | null>>();

/**
 * Generates a crisp, scannable QR code image tinted to harmonize with the poster theme.
 * Always keeps high dark-on-light (or crisp light-on-dark) contrast so mobile scanners succeed immediately.
 */
export async function loadPosterQrImage(opts?: {
  url?: string;
  darkColor?: string;
  lightColor?: string;
  size?: number;
}): Promise<HTMLImageElement | null> {
  if (typeof document === "undefined") return null;
  const targetUrl = opts?.url || HEIKA_POSTER_QR_URL;
  const darkColor = opts?.darkColor || "#181B24";
  const lightColor = opts?.lightColor || "#FFFFFF";
  const size = opts?.size || 240;
  const key = `${targetUrl}|${darkColor}|${lightColor}|${size}`;

  const existing = cachedQrPromiseMap.get(key);
  if (existing) return existing;

  const task = QRCode.toDataURL(targetUrl, {
    width: size,
    margin: 1,
    errorCorrectionLevel: "M",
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

/**
 * Stamps a clean, rounded QR badge in the poster footer right slot (no caption text by default).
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
  },
) {
  const { x, y, size, bg = "#FFFFFF", border = "rgba(0,0,0,0.12)", textColor = "#3A3E4A", label = "", fontStack = '"LXGW WenKai", sans-serif' } = opts;
  const pad = 8;
  const box = size + pad * 2;
  ctx.save();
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
