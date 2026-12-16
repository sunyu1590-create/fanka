/**
 * 分享海报绘制。
 *
 * 流程固定为：字体就绪 → 读取封面 → 排版测量 → 绘制 → 二维码 → 编码导出，
 * 每个阶段通过 onProgress 回报进度，并让出一帧给主线程刷新进度条。
 * 版式采用固定分区：标题、作者行、摘要分别拥有独立的纵向预算，
 * 先把文字按实际宽度换成行、再决定摘要可用行数，任何区块都不会越界压字。
 */

import { buildQrMatrix } from "./qr";

export type SharePosterTemplate = "showcase" | "compact" | "fusion";

export type SharePosterInput = {
  title: string;
  blurb?: string;
  url: string;
  author?: string;
  source?: string;
  cover?: string;
};

export type SharePosterProgress = { percent: number; label: string };
export type SharePosterResult = { blob: Blob; url: string };

const BASE_W = 720;
const BASE_H = 960;
const SCALE = 2;

const SANS = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC","Helvetica Neue",Arial,sans-serif';

type Ctx = CanvasRenderingContext2D;

type TextBlock = {
  lines: string[];
  x: number;
  y: number;
  size: number;
  weight: number;
  color: string;
  lineHeight: number;
};

type Rect = { x: number; y: number; w: number; h: number; r: number };

type PosterLayout = {
  cover: Rect | null;
  strokes: Rect[];
  rules: Array<{ x: number; y: number; w: number; color: string }>;
  texts: TextBlock[];
  qr: { x: number; y: number; size: number };
};

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => window.setTimeout(resolve, 16));
    } else {
      window.setTimeout(resolve, 16);
    }
  });
}

async function ensureFonts(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`700 40px ${SANS}`, "黑卡分享海报"),
      document.fonts.load(`400 24px ${SANS}`, "黑卡分享海报"),
    ]);
    await document.fonts.ready;
  } catch {
    /* 字体服务不可用时退回系统字体，不影响导出 */
  }
}

function setFont(ctx: Ctx, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${SANS}`;
}

/** 按实测宽度逐字换行；不限制行数，由调用方决定保留几行。 */
function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const lines: string[] = [];
  let line = "";
  for (const ch of clean) {
    const test = line + ch;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line.trimEnd());
      line = ch === " " ? "" : ch;
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

/** 超出最大行数时截断，并在最后一行末尾补省略号（同样按实测宽度收缩）。 */
function clampLines(ctx: Ctx, lines: string[], maxWidth: number, maxLines: number): string[] {
  if (maxLines <= 0) return [];
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[kept.length - 1] || "";
  const ellipsis = "…";
  while (last && ctx.measureText(last + ellipsis).width > maxWidth) {
    last = last.slice(0, -1);
  }
  kept[kept.length - 1] = `${last.trimEnd()}${ellipsis}`;
  return kept;
}

function fitLine(ctx: Ctx, text: string, maxWidth: number): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let out = clean;
  while (out && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out.trimEnd()}…`;
}

function traceRoundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

type CoverImage = HTMLImageElement | ImageBitmap;

async function loadCover(src: string | undefined): Promise<CoverImage | null> {
  if (!src) return null;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    let response: Response;
    try {
      response = await fetch(src, { mode: "cors", credentials: "omit", signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
    if (!response.ok) return null;
    const blob = await response.blob();
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(blob);
      } catch {
        /* 部分浏览器对 SVG 等格式不支持 createImageBitmap，继续走 Image 分支 */
      }
    }
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("image decode failed"));
        image.src = objectUrl;
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

function imageSize(image: CoverImage): { width: number; height: number } {
  if (typeof HTMLImageElement !== "undefined" && image instanceof HTMLImageElement) {
    return { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height };
  }
  const bitmap = image as ImageBitmap;
  return { width: bitmap.width, height: bitmap.height };
}

function paintCover(ctx: Ctx, image: CoverImage | null, rect: Rect, light: boolean) {
  ctx.save();
  traceRoundRect(ctx, rect.x, rect.y, rect.w, rect.h, rect.r);
  ctx.clip();
  if (image) {
    const { width: iw, height: ih } = imageSize(image);
    if (iw > 0 && ih > 0) {
      const ratio = Math.max(rect.w / iw, rect.h / ih);
      const sw = rect.w / ratio;
      const sh = rect.h / ratio;
      ctx.drawImage(image, (iw - sw) / 2, (ih - sh) / 2, sw, sh, rect.x, rect.y, rect.w, rect.h);
    } else {
      image = null;
    }
  }
  if (!image) {
    const gradient = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
    if (light) {
      gradient.addColorStop(0, "#e8e2d5");
      gradient.addColorStop(1, "#d8d0be");
    } else {
      gradient.addColorStop(0, "#232733");
      gradient.addColorStop(1, "#14171d");
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = light ? "rgba(23,23,23,.16)" : "rgba(255,255,255,.12)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    setFont(ctx, 700, Math.min(rect.w, rect.h) * 0.32);
    ctx.fillText("黑", rect.x + rect.w / 2, rect.y + rect.h / 2);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

function paintBackground(ctx: Ctx, template: SharePosterTemplate) {
  if (template === "compact") {
    ctx.fillStyle = "#f6f3ec";
    ctx.fillRect(0, 0, BASE_W, BASE_H);
    return;
  }
  if (template === "fusion") {
    const gradient = ctx.createLinearGradient(0, 0, BASE_W, BASE_H);
    gradient.addColorStop(0, "#17151d");
    gradient.addColorStop(0.55, "#1d1926");
    gradient.addColorStop(1, "#272033");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, BASE_W, BASE_H);
    return;
  }
  const gradient = ctx.createLinearGradient(0, 0, 0, BASE_H);
  gradient.addColorStop(0, "#191c21");
  gradient.addColorStop(0.45, "#111316");
  gradient.addColorStop(1, "#0e1013");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, BASE_W, BASE_H);
}

function buildShowcase(ctx: Ctx, input: SharePosterInput): PosterLayout {
  const margin = 48;
  const contentW = BASE_W - margin * 2;
  const texts: TextBlock[] = [];
  const cover: Rect = { x: margin, y: 96, w: contentW, h: 360, r: 20 };
  const footerTop = 752;

  let cursor = cover.y + cover.h + 44;
  setFont(ctx, 700, 40);
  const titleLines = clampLines(ctx, wrapLines(ctx, input.title, contentW), contentW, 2);
  texts.push({ lines: titleLines, x: margin, y: cursor, size: 40, weight: 700, color: "#f4f1ea", lineHeight: 56 });
  cursor += Math.max(1, titleLines.length) * 56 + 18;

  const metaText = [input.author, input.source || "黑卡 HEIKA"].filter(Boolean).join(" · ");
  setFont(ctx, 500, 22);
  const metaLine = fitLine(ctx, metaText, contentW);
  if (metaLine) {
    texts.push({ lines: [metaLine], x: margin, y: cursor, size: 22, weight: 500, color: "#9aa0a6", lineHeight: 30 });
    cursor += 30 + 20;
  }

  const blurbMax = Math.max(0, Math.min(3, Math.floor((footerTop - 16 - cursor) / 36)));
  setFont(ctx, 400, 23);
  const blurbLines = clampLines(ctx, wrapLines(ctx, input.blurb || "", contentW), contentW, blurbMax);
  if (blurbLines.length) {
    texts.push({ lines: blurbLines, x: margin, y: cursor, size: 23, weight: 400, color: "#a39e93", lineHeight: 36 });
  }

  texts.push({ lines: [fitLine(ctx, "黑卡 HEIKA", contentW - 170)], x: margin, y: 782, size: 22, weight: 700, color: "#f4f1ea", lineHeight: 30 });
  texts.push({ lines: [fitLine(ctx, "扫码阅读全文", contentW - 170)], x: margin, y: 818, size: 18, weight: 400, color: "#8b867b", lineHeight: 26 });

  return {
    cover,
    strokes: [],
    rules: [{ x: margin, y: footerTop, w: contentW, color: "rgba(255,255,255,.12)" }],
    texts,
    qr: { x: BASE_W - margin - 132, y: 772, size: 132 },
  };
}

function buildCompact(ctx: Ctx, input: SharePosterInput): PosterLayout {
  const margin = 56;
  const texts: TextBlock[] = [];
  const cover: Rect = { x: margin, y: 68, w: 132, h: 132, r: 18 };
  const footerTop = 752;

  const textX = margin + 132 + 28;
  const textW = BASE_W - margin - textX;
  let cursor = 68;

  setFont(ctx, 700, 34);
  const titleLines = clampLines(ctx, wrapLines(ctx, input.title, textW), textW, 3);
  texts.push({ lines: titleLines, x: textX, y: cursor, size: 34, weight: 700, color: "#171717", lineHeight: 46 });
  cursor += Math.max(1, titleLines.length) * 46 + 12;

  const metaText = [input.author, input.source || "黑卡 HEIKA"].filter(Boolean).join(" · ");
  setFont(ctx, 500, 20);
  const metaLine = fitLine(ctx, metaText, textW);
  if (metaLine) {
    texts.push({ lines: [metaLine], x: textX, y: cursor, size: 20, weight: 500, color: "#78716c", lineHeight: 28 });
    cursor += 28;
  }

  cursor = Math.max(cursor, 68 + 132) + 36;
  const blurbW = BASE_W - margin * 2;
  const blurbMax = Math.max(0, Math.min(4, Math.floor((footerTop - 28 - cursor) / 36)));
  setFont(ctx, 400, 24);
  const blurbLines = clampLines(ctx, wrapLines(ctx, input.blurb || "", blurbW), blurbW, blurbMax);
  if (blurbLines.length) {
    texts.push({ lines: blurbLines, x: margin, y: cursor, size: 24, weight: 400, color: "#57534e", lineHeight: 36 });
  }

  texts.push({ lines: [fitLine(ctx, "黑卡 HEIKA", blurbW - 180)], x: margin, y: 782, size: 22, weight: 700, color: "#171717", lineHeight: 30 });
  texts.push({ lines: [fitLine(ctx, "扫码直达完整内容", blurbW - 180)], x: margin, y: 818, size: 18, weight: 400, color: "#78716c", lineHeight: 26 });

  return {
    cover,
    strokes: [{ x: 24, y: 24, w: BASE_W - 48, h: BASE_H - 48, r: 28 }],
    rules: [{ x: margin, y: footerTop, w: blurbW, color: "#ded8ca" }],
    texts,
    qr: { x: BASE_W - margin - 128, y: 766, size: 128 },
  };
}

function buildFusion(ctx: Ctx, input: SharePosterInput): PosterLayout {
  const margin = 48;
  const contentW = BASE_W - margin * 2;
  const texts: TextBlock[] = [];
  const cover: Rect = { x: 0, y: 0, w: BASE_W, h: 520, r: 0 };
  const footerTop = 752;

  let cursor = 336;
  setFont(ctx, 700, 42);
  const titleLines = clampLines(ctx, wrapLines(ctx, input.title, contentW), contentW, 2);
  texts.push({ lines: titleLines, x: margin, y: cursor, size: 42, weight: 700, color: "#faf7ff", lineHeight: 58 });
  cursor += Math.max(1, titleLines.length) * 58 + 12;

  const metaText = [input.author, input.source || "黑卡 HEIKA"].filter(Boolean).join(" · ");
  setFont(ctx, 500, 22);
  const metaLine = fitLine(ctx, metaText, contentW);
  if (metaLine) {
    texts.push({ lines: [metaLine], x: margin, y: cursor, size: 22, weight: 500, color: "#c9c2d8", lineHeight: 30 });
  }

  cursor = cover.h + 30;
  const blurbMax = Math.max(0, Math.min(3, Math.floor((footerTop - 20 - cursor) / 36)));
  setFont(ctx, 400, 23);
  const blurbLines = clampLines(ctx, wrapLines(ctx, input.blurb || "", contentW), contentW, blurbMax);
  if (blurbLines.length) {
    texts.push({ lines: blurbLines, x: margin, y: cursor, size: 23, weight: 400, color: "#b6afc4", lineHeight: 36 });
  }

  texts.push({ lines: [fitLine(ctx, "黑卡 HEIKA", contentW - 170)], x: margin, y: 782, size: 22, weight: 700, color: "#faf7ff", lineHeight: 30 });
  texts.push({ lines: [fitLine(ctx, "精选内容 · 扫码阅读", contentW - 170)], x: margin, y: 818, size: 18, weight: 400, color: "#9a92ab", lineHeight: 26 });

  return {
    cover,
    strokes: [],
    rules: [{ x: margin, y: footerTop, w: contentW, color: "rgba(255,255,255,.14)" }],
    texts,
    qr: { x: BASE_W - margin - 132, y: 772, size: 132 },
  };
}

function paintQr(ctx: Ctx, url: string, x: number, y: number, size: number) {
  const matrix = buildQrMatrix(url);
  const n = matrix.length;
  const quiet = 2;
  const total = n + quiet * 2;
  const cell = Math.max(1, Math.floor(size / total));
  const actual = cell * total;
  const ox = x + Math.round((size - actual) / 2);
  const oy = y + Math.round((size - actual) / 2);

  ctx.save();
  traceRoundRect(ctx, x - 8, y - 8, size + 16, size + 16, 16);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "#111316";
  for (let row = 0; row < n; row += 1) {
    for (let col = 0; col < n; col += 1) {
      if (matrix[row][col]) {
        ctx.fillRect(ox + (col + quiet) * cell, oy + (row + quiet) * cell, cell, cell);
      }
    }
  }
}

function paintPoster(ctx: Ctx, template: SharePosterTemplate, layout: PosterLayout, image: CoverImage | null, url: string) {
  paintBackground(ctx, template);

  // 外框与分隔线
  for (const stroke of layout.strokes) {
    ctx.save();
    traceRoundRect(ctx, stroke.x, stroke.y, stroke.w, stroke.h, stroke.r);
    ctx.strokeStyle = "#ded8ca";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  for (const rule of layout.rules) {
    ctx.fillStyle = rule.color;
    ctx.fillRect(rule.x, rule.y, rule.w, 1.5);
  }

  if (layout.cover) {
    paintCover(ctx, image, layout.cover, template === "compact");
    if (template === "fusion") {
      const scrim = ctx.createLinearGradient(0, 280, 0, 560);
      scrim.addColorStop(0, "rgba(23,21,29,0)");
      scrim.addColorStop(0.62, "rgba(23,21,29,.86)");
      scrim.addColorStop(1, "#1b1723");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 280, BASE_W, 280);
    }
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (const block of layout.texts) {
    setFont(ctx, block.weight, block.size);
    ctx.fillStyle = block.color;
    block.lines.forEach((line, index) => {
      ctx.fillText(line, block.x, block.y + index * block.lineHeight);
    });
  }

  paintQr(ctx, url, layout.qr.x, layout.qr.y, layout.qr.size);
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("poster encode failed"));
    }, "image/png");
  });
}

export async function renderSharePoster(
  input: SharePosterInput,
  template: SharePosterTemplate,
  onProgress: (progress: SharePosterProgress) => void,
): Promise<SharePosterResult> {
  const canvas = document.createElement("canvas");
  canvas.width = BASE_W * SCALE;
  canvas.height = BASE_H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas context unavailable");
  ctx.scale(SCALE, SCALE);

  const step = async (percent: number, label: string) => {
    onProgress({ percent, label });
    await nextFrame();
  };

  await step(8, "准备字体");
  await ensureFonts();

  onProgress({ percent: 22, label: "读取封面" });
  let coverTick = 22;
  const coverTimer = window.setInterval(() => {
    coverTick = Math.min(36, coverTick + 1);
    onProgress({ percent: coverTick, label: "读取封面" });
  }, 160);
  const image = await loadCover(input.cover);
  window.clearInterval(coverTimer);
  await nextFrame();

  await step(40, "排版文字");
  const layout = template === "showcase"
    ? buildShowcase(ctx, input)
    : template === "compact"
      ? buildCompact(ctx, input)
      : buildFusion(ctx, input);
  // 版面测量完成后再统一绘制，确保每个文字块的位置都基于真实行数。
  await step(58, "绘制版式");
  paintBackground(ctx, template);
  await nextFrame();

  await step(72, "合成封面与文字");
  paintPoster(ctx, template, layout, image, input.url);

  await step(86, "生成二维码");
  // 二维码已在 paintPoster 内绘制；这里让出一帧，保证进度条可见。
  await nextFrame();

  await step(96, "编码高清图片");
  const blob = await canvasToBlob(canvas);

  await step(100, "导出完成");
  return { blob, url: URL.createObjectURL(blob) };
}
