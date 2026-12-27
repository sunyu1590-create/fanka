"use client";

import QRCode from "qrcode";

export type SharePosterTemplate = "showcase" | "compact" | "fusion";

export type SharePosterInput = {
  kindLabel: string;
  title: string;
  subtitle?: string;
  excerpt?: string;
  author?: string;
  source?: string;
  meta?: string;
  date?: string;
  url: string;
  coverUrl?: string | null;
  tag?: string;
  tags?: string[];
  stats?: Array<{ label: string; value: string }>;
};

export type SharePosterProgress = {
  percent: number;
  label: string;
};

// 严格对齐 Android 端 SharePoster.kt：3 套 4:5（1080×1350）瑞士风排版
const POSTER_W = 1080;
const POSTER_H = 1350;
const MARGIN = 72;
const QR_SIZE = 156;
const FOOTER_BOTTOM = POSTER_H - 68;
const QR_TOP = FOOTER_BOTTOM - QR_SIZE;
const FOOTER_TOP = QR_TOP - 32;
const LINE_SPACING = 1.42;
const FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Segoe UI', sans-serif";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean || maxLines <= 0) return [];
  const lines: string[] = [];
  let current = "";
  let idx = 0;

  while (idx < clean.length) {
    const ch = clean[idx];
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        let last = lines[lines.length - 1];
        while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
          last = last.slice(0, -1);
        }
        lines[lines.length - 1] = `${last}…`;
        return lines;
      }
      current = ch;
    } else {
      current = test;
    }
    idx += 1;
  }

  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  weight: number,
  color: string,
  maxLines: number,
  letterSpacing = 0,
): number {
  const clean = (text || "").trim();
  if (!clean || maxLines <= 0) return 0;
  ctx.save();
  setFont(ctx, weight, fontSize);
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  if ("letterSpacing" in ctx && letterSpacing > 0) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
  }
  const lines = wrapText(ctx, clean, maxWidth, maxLines);
  const lh = fontSize * LINE_SPACING;
  lines.forEach((line, i) => {
    ctx.fillText(line, x, y + i * lh);
  });
  ctx.restore();
  return lines.length * lh;
}

function drawRightText(
  ctx: CanvasRenderingContext2D,
  text: string,
  rightX: number,
  y: number,
  fontSize: number,
  weight: number,
  color: string,
  letterSpacing = 0,
) {
  const clean = (text || "").trim();
  if (!clean) return;
  ctx.save();
  setFont(ctx, weight, fontSize);
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  ctx.textAlign = "right";
  if ("letterSpacing" in ctx && letterSpacing > 0) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
  }
  ctx.fillText(clean, rightX, y);
  ctx.restore();
}

function drawHairline(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, color: string, thickness = 1.5) {
  ctx.fillStyle = color;
  ctx.fillRect(x1, y, x2 - x1, thickness);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (rr <= 0) {
    ctx.rect(x, y, w, h);
  } else {
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
  }
  ctx.closePath();
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  light: boolean,
) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const boxRatio = w / Math.max(1, h);
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    if (imgRatio > boxRatio) {
      sw = img.naturalHeight * boxRatio;
      sx = (img.naturalWidth - sw) / 2;
    } else {
      sh = img.naturalWidth / boxRatio;
      sy = (img.naturalHeight - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  } else {
    // 无封面时绘制优雅的「黑」字渐变占位
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    if (light) {
      grad.addColorStop(0, "#E8E2D5");
      grad.addColorStop(1, "#D8D0BE");
    } else {
      grad.addColorStop(0, "#232733");
      grad.addColorStop(1, "#14171D");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    const glyphSize = Math.round(Math.min(w, h) * 0.34);
    setFont(ctx, 700, glyphSize);
    ctx.fillStyle = light ? "rgba(23, 23, 23, 0.16)" : "rgba(255, 255, 255, 0.12)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("黑", x + w / 2, y + h / 2 + 2);
  }

  ctx.restore();
}

/**
 * 沉浸式无白框自适应二维码：透明底 + margin: 2 静区，
 * 浅色卡（compact）使用深色码 #181B24，深色卡（showcase / fusion）使用浅色码 #F5F2EB。
 */
function drawAdaptiveQr(ctx: CanvasRenderingContext2D, url: string, x: number, y: number, size: number, lightCard: boolean) {
  const safeUrl = (url || "https://heika.cloud").trim() || "https://heika.cloud";
  let qr: QRCode.QRCode;
  try {
    qr = QRCode.create(safeUrl, { errorCorrectionLevel: "M" });
  } catch {
    return;
  }

  const margin = 2;
  const count = qr.modules.size;
  const totalModules = count + margin * 2;
  const cell = size / totalModules;
  const fg = lightCard ? "#181B24" : "#F5F2EB";

  ctx.save();
  ctx.fillStyle = fg;
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.modules.get(row, col)) {
        const px = Math.floor(x + (col + margin) * cell);
        const py = Math.floor(y + (row + margin) * cell);
        const pw = Math.ceil(cell);
        const ph = Math.ceil(cell);
        ctx.fillRect(px, py, pw, ph);
      }
    }
  }
  ctx.restore();
}

function drawSwissFooter(
  ctx: CanvasRenderingContext2D,
  input: SharePosterInput,
  options: {
    kickerText: string;
    captionText: string;
    ruleColor: string;
    kickerColor: string;
    brandColor: string;
    captionColor: string;
    lightCard: boolean;
  },
) {
  const contentW = POSTER_W - MARGIN * 2;
  const textMaxW = contentW - QR_SIZE - 48;
  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, FOOTER_TOP, options.ruleColor, 1.5);

  const qrOuterTop = QR_TOP;
  const qrOuterBottom = QR_TOP + QR_SIZE;

  drawTextBlock(ctx, options.kickerText, MARGIN, qrOuterTop + 2, textMaxW, 19, 700, options.kickerColor, 1, 2.6);
  drawTextBlock(ctx, "黑卡 HEIKA", MARGIN, qrOuterTop + QR_SIZE * 0.34, textMaxW, 40, 700, options.brandColor, 1, 0.8);
  const captionSize = 22;
  drawTextBlock(ctx, options.captionText, MARGIN, qrOuterBottom - captionSize - 4, textMaxW, captionSize, 400, options.captionColor, 1);

  drawAdaptiveQr(ctx, input.url, POSTER_W - MARGIN - QR_SIZE, QR_TOP, QR_SIZE, options.lightCard);
}

function resolveTag(input: SharePosterInput): string {
  if (input.tag?.trim()) return input.tag.trim();
  if (input.tags && input.tags.length > 0) return input.tags[0].replace(/^#/, "").trim();
  return input.kindLabel?.replace(/^HEIKA\s*[·/]\s*/i, "").trim() || "";
}

function resolveDate(input: SharePosterInput): string {
  if (input.date?.trim()) return input.date.trim();
  if (input.meta?.trim()) {
    const dateMatch = input.meta.match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/);
    if (dateMatch) return dateMatch[0];
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}.${m}.${d}`;
}

function resolveMetaLine(input: SharePosterInput): string {
  const parts = [input.author?.trim(), (input.source || "黑卡 HEIKA").trim()].filter(Boolean);
  return parts.join(" · ");
}

function resolveBodyExcerpt(input: SharePosterInput): string {
  const base = (input.excerpt || input.subtitle || "").trim();
  if (base) return base;
  if (input.stats && input.stats.length > 0) {
    return input.stats.map((s) => `${s.label} ${s.value}`).join("  ·  ");
  }
  return "";
}

function drawTagsRow(
  ctx: CanvasRenderingContext2D,
  tags: string[] | undefined,
  x: number,
  y: number,
  maxWidth: number,
  color: string,
): number {
  if (!tags || tags.length === 0) return 0;
  const line = tags
    .slice(0, 4)
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .join("   ");
  return drawTextBlock(ctx, line, x, y, maxWidth, 21, 500, color, 1, 0.4);
}

/** 1. 产品展示型（深黑画册风） */
function drawShowcase(ctx: CanvasRenderingContext2D, input: SharePosterInput, cover: HTMLImageElement | null) {
  ctx.fillStyle = "#0E0F11";
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  const contentW = POSTER_W - MARGIN * 2;
  const headerY = 58;
  drawTextBlock(ctx, "HEIKA / CURATED", MARGIN, headerY, 440, 20, 700, "#D4B77A", 1, 3.2);

  const tag = resolveTag(input);
  const date = resolveDate(input);
  const topMeta = [tag, date].filter(Boolean).join("  /  ");
  if (topMeta) {
    drawRightText(ctx, topMeta, POSTER_W - MARGIN, headerY, 20, 400, "#9C9E9F", 1.2);
  }
  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, 96, "rgba(255, 255, 255, 0.15)", 1.5);

  const coverTop = 122;
  const coverH = 500;
  drawCover(ctx, cover, MARGIN, coverTop, contentW, coverH, 6, false);

  let cursor = coverTop + coverH + 40;
  const titleH = drawTextBlock(ctx, input.title || "黑卡精选", MARGIN, cursor, contentW, 58, 700, "#F5F3EE", 2);
  cursor += Math.max(titleH, 74) + 18;

  const meta = resolveMetaLine(input);
  if (meta) {
    const metaH = drawTextBlock(ctx, meta, MARGIN, cursor, contentW, 24, 400, "#8E9298", 1);
    cursor += metaH + 22;
  }

  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, cursor, "rgba(255, 255, 255, 0.13)", 1.2);
  cursor += 28;

  const bodyText = resolveBodyExcerpt(input);
  if (bodyText) {
    const availH = Math.max(60, FOOTER_TOP - 68 - cursor);
    const maxLines = Math.max(2, Math.min(6, Math.floor(availH / (30 * LINE_SPACING))));
    const bodyH = drawTextBlock(ctx, bodyText, MARGIN, cursor, contentW, 30, 400, "#CFCFD2", maxLines);
    cursor += bodyH + 18;
  }

  if (cursor + 32 < FOOTER_TOP - 12 && input.tags && input.tags.length > 0) {
    drawTagsRow(ctx, input.tags, MARGIN, FOOTER_TOP - 46, contentW, "#8E9298");
  }

  drawSwissFooter(ctx, input, {
    kickerText: "EDITORIAL / HEIKA",
    captionText: "长按或扫码阅读全文",
    ruleColor: "rgba(255, 255, 255, 0.15)",
    kickerColor: "#D4B77A",
    brandColor: "#F5F3EE",
    captionColor: "#8E9298",
    lightCard: false,
  });
}

/** 2. 紧凑交互型（暖米白纸感底 + 黑字黑线分栏 + 左上角方缩略图） */
function drawCompact(ctx: CanvasRenderingContext2D, input: SharePosterInput, cover: HTMLImageElement | null) {
  const contentW = POSTER_W - MARGIN * 2;
  ctx.fillStyle = "#F4F0E6";
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  const headerY = 58;
  const tag = (resolveTag(input) || "EXCERPT").toUpperCase();
  drawTextBlock(ctx, `HEIKA / ${tag}`, MARGIN, headerY, 540, 20, 700, "#141414", 1, 2.8);

  const date = resolveDate(input);
  if (date) {
    drawRightText(ctx, date, POSTER_W - MARGIN, headerY, 20, 400, "#6B655B", 1.4);
  }
  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, 96, "#141414", 2);

  const thumbSize = 200;
  const rowTop = 128;
  drawCover(ctx, cover, MARGIN, rowTop, thumbSize, thumbSize, 4, true);

  const textX = MARGIN + thumbSize + 36;
  const textW = POSTER_W - MARGIN - textX;
  let metaCursor = rowTop + 4;
  const titleH = drawTextBlock(ctx, input.title || "黑卡摘录", textX, metaCursor, textW, 46, 700, "#141414", 3);
  metaCursor += Math.max(titleH, 60) + 14;
  const meta = resolveMetaLine(input);
  if (meta) {
    drawTextBlock(ctx, meta, textX, metaCursor, textW, 23, 400, "#6B655B", 1);
  }

  const dividerY = Math.max(metaCursor + 44, rowTop + thumbSize) + 42;
  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, dividerY, "rgba(20, 20, 20, 0.2)", 1.5);

  const bodyTop = dividerY + 42;
  const bodyText = resolveBodyExcerpt(input);
  if (bodyText) {
    const availH = Math.max(80, FOOTER_TOP - 96 - bodyTop);
    const maxLines = Math.max(3, Math.min(10, Math.floor(availH / (34 * LINE_SPACING))));
    drawTextBlock(ctx, bodyText, MARGIN, bodyTop, contentW, 34, 400, "#2B2722", maxLines);
  }

  if (input.tags && input.tags.length > 0) {
    drawTagsRow(ctx, input.tags, MARGIN, FOOTER_TOP - 92, contentW, "#6B655B");
  }

  const attribution = `— ${input.author?.trim() || "黑卡创作者"}`;
  drawTextBlock(ctx, attribution, MARGIN, FOOTER_TOP - 52, contentW, 22, 400, "#6B655B", 1);

  drawSwissFooter(ctx, input, {
    kickerText: "INDEX / PRINT",
    captionText: "扫码直达完整内容",
    ruleColor: "#141414",
    kickerColor: "#9C7E41",
    brandColor: "#141414",
    captionColor: "#6B655B",
    lightCard: true,
  });
}

/** 3. 内容融合型（顶部全出血封面 + 双重渐变遮罩压大标题） */
function drawFusion(ctx: CanvasRenderingContext2D, input: SharePosterInput, cover: HTMLImageElement | null) {
  ctx.fillStyle = "#101014";
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  const coverH = 660;
  drawCover(ctx, cover, 0, 0, POSTER_W, coverH, 0, false);

  // 顶部渐变遮罩
  const topScrim = ctx.createLinearGradient(0, 0, 0, 180);
  topScrim.addColorStop(0, "rgba(0, 0, 0, 0.6)");
  topScrim.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, POSTER_W, 180);

  // 底部渐变遮罩
  const bottomScrim = ctx.createLinearGradient(0, 300, 0, coverH);
  bottomScrim.addColorStop(0, "rgba(16, 16, 20, 0)");
  bottomScrim.addColorStop(0.62, "rgba(16, 16, 20, 0.8)");
  bottomScrim.addColorStop(1, "#101014");
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 300, POSTER_W, coverH - 300);

  const contentW = POSTER_W - MARGIN * 2;
  const headerY = 56;
  const tag = resolveTag(input) || "FEATURED";
  drawTextBlock(ctx, `HEIKA  ·  ${tag}`, MARGIN, headerY, 560, 20, 700, "#F3EFE6", 1, 2.8);

  const date = resolveDate(input);
  if (date) {
    drawRightText(ctx, date, POSTER_W - MARGIN, headerY, 20, 400, "#D0CEC9", 1.4);
  }
  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, 94, "rgba(255, 255, 255, 0.3)", 1.2);

  let cursor = 456;
  const titleH = drawTextBlock(ctx, input.title || "黑卡推荐", MARGIN, cursor, contentW, 62, 700, "#FFFFFF", 2);
  cursor += Math.max(titleH, 80) + 18;

  const meta = resolveMetaLine(input);
  if (meta) {
    const metaH = drawTextBlock(ctx, meta, MARGIN, cursor, contentW, 25, 400, "#B8B6BE", 1);
    cursor += metaH;
  }

  const dividerY = Math.max(cursor + 34, coverH + 18);
  drawHairline(ctx, MARGIN, POSTER_W - MARGIN, dividerY, "rgba(255, 255, 255, 0.15)", 1.2);

  const bodyTop = dividerY + 34;
  const bodyText = resolveBodyExcerpt(input);
  if (bodyText) {
    const availH = Math.max(60, FOOTER_TOP - 68 - bodyTop);
    const maxLines = Math.max(2, Math.min(6, Math.floor(availH / (31 * LINE_SPACING))));
    drawTextBlock(ctx, bodyText, MARGIN, bodyTop, contentW, 31, 400, "#D8D6DD", maxLines);
  }

  if (input.tags && input.tags.length > 0) {
    drawTagsRow(ctx, input.tags, MARGIN, FOOTER_TOP - 46, contentW, "#9A98A0");
  }

  drawSwissFooter(ctx, input, {
    kickerText: "POSTER / HEIKA",
    captionText: "长按或扫码阅读全文",
    ruleColor: "rgba(255, 255, 255, 0.15)",
    kickerColor: "#D4B77A",
    brandColor: "#FFFFFF",
    captionColor: "#9A98A0",
    lightCard: false,
  });
}

export async function renderSharePoster(
  input: SharePosterInput,
  template: SharePosterTemplate,
  onProgress?: (p: SharePosterProgress) => void,
): Promise<Blob> {
  onProgress?.({ percent: 12, label: "准备画布与字体" });

  const canvas = document.createElement("canvas");
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法生成分享海报");

  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 1200)),
      ]);
    } catch {
      /* ignore font wait failure */
    }
  }

  onProgress?.({ percent: 35, label: "读取封面素材" });
  const cover = input.coverUrl ? await loadImage(input.coverUrl) : null;

  onProgress?.({ percent: 62, label: "排版瑞士网格" });
  if (template === "compact") {
    drawCompact(ctx, input, cover);
  } else if (template === "fusion") {
    drawFusion(ctx, input, cover);
  } else {
    drawShowcase(ctx, input, cover);
  }

  onProgress?.({ percent: 88, label: "编码高清图片" });
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("生成海报失败，请稍后重试"))),
      "image/png",
    );
  });

  onProgress?.({ percent: 100, label: "导出完成" });
  return blob;
}
