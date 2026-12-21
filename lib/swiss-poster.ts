"use client";

export type SharePosterTemplate = "showcase" | "compact" | "fusion" | "creator";

export type SharePosterInput = {
  kindLabel: string;
  title: string;
  subtitle?: string;
  author?: string;
  meta?: string;
  url: string;
  coverUrl?: string | null;
  tags?: string[];
  stats?: Array<{ label: string; value: string }>;
};

export type SharePosterProgress = {
  percent: number;
  label: string;
};

const POSTER_W = 1080;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => { window.clearTimeout(timer); resolve(img); };
    img.onerror = () => { window.clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const lines: string[] = [];
  let current = "";
  for (const ch of clean) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines - 1) break;
    } else {
      current = test;
    }
  }
  const consumed = lines.join("").length;
  const rest = clean.slice(consumed);
  if (rest) {
    let last = rest;
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines.push(rest.length > last.length ? `${last}…` : last);
  }
  return lines.slice(0, maxLines);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, radius = 24) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

export async function renderSharePoster(
  input: SharePosterInput,
  template: SharePosterTemplate,
  onProgress?: (p: SharePosterProgress) => void,
): Promise<Blob> {
  onProgress?.({ percent: 15, label: "准备画布" });
  const isCompact = template === "compact";
  const isFusion = template === "fusion";
  const isCreator = template === "creator";
  const posterH = isCompact ? 960 : isCreator ? 1320 : 1440;

  const canvas = document.createElement("canvas");
  canvas.width = POSTER_W;
  canvas.height = posterH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器无法生成分享海报");

  // 背景底板（黑卡冷金属极简风）
  ctx.fillStyle = "#0b0d11";
  ctx.fillRect(0, 0, POSTER_W, posterH);

  // 顶部极细氛围线与品牌标
  const pad = 76;
  const innerW = POSTER_W - pad * 2;
  onProgress?.({ percent: 35, label: "加载封面素材" });
  const cover = input.coverUrl ? await loadImage(input.coverUrl) : null;

  if (isFusion && cover) {
    drawCoverImage(ctx, cover, 0, 0, POSTER_W, posterH, 0);
    const grad = ctx.createLinearGradient(0, 0, 0, posterH);
    grad.addColorStop(0, "rgba(11,13,17,0.42)");
    grad.addColorStop(0.5, "rgba(11,13,17,0.68)");
    grad.addColorStop(1, "rgba(11,13,17,0.96)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, POSTER_W, posterH);
  } else {
    const glow = ctx.createRadialGradient(POSTER_W * 0.18, 120, 40, POSTER_W * 0.18, 120, 680);
    glow.addColorStop(0, "rgba(169,187,195,0.16)");
    glow.addColorStop(1, "rgba(11,13,17,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, POSTER_W, posterH);
  }

  onProgress?.({ percent: 65, label: "排版瑞士网格" });

  // 顶部品牌与分类
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, 92);
  ctx.lineTo(POSTER_W - pad, 92);
  ctx.stroke();

  ctx.fillStyle = "#f2f4f7";
  ctx.font = "700 32px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText("HEIKA", pad, 148);
  ctx.fillStyle = "#8e98a4";
  ctx.font = "500 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const labelText = input.kindLabel || "黑卡分享";
  const labelW = ctx.measureText(labelText).width;
  ctx.fillText(labelText, POSTER_W - pad - labelW, 146);

  let cursorY = 200;

  if (!isFusion && cover) {
    const imgH = isCompact ? 340 : isCreator ? 420 : 560;
    drawCoverImage(ctx, cover, pad, cursorY, innerW, imgH, 20);
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, pad, cursorY, innerW, imgH, 20);
    ctx.stroke();
    cursorY += imgH + 56;
  } else if (isFusion) {
    cursorY = 760;
  } else {
    cursorY += 36;
  }

  // 主标题
  ctx.fillStyle = "#f5f7fa";
  ctx.font = isCompact
    ? "700 50px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    : "700 62px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const titleLines = wrapText(ctx, input.title || "HEIKA 黑卡", innerW, isCompact ? 2 : 3);
  for (const line of titleLines) {
    ctx.fillText(line, pad, cursorY + 52);
    cursorY += isCompact ? 68 : 82;
  }

  // 副标题 / 摘要
  if (input.subtitle) {
    cursorY += 20;
    ctx.fillStyle = "#b4bcc6";
    ctx.font = "400 30px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const subLines = wrapText(ctx, input.subtitle, innerW, isCompact ? 2 : 4);
    for (const line of subLines) {
      ctx.fillText(line, pad, cursorY + 30);
      cursorY += 46;
    }
  }

  // 创作者数字名片 / 统计网格
  if (input.stats && input.stats.length > 0) {
    cursorY += 36;
    const cols = Math.min(4, input.stats.length);
    const gap = 18;
    const boxW = (innerW - gap * (cols - 1)) / cols;
    const boxH = 116;
    input.stats.slice(0, 4).forEach((st, i) => {
      const bx = pad + i * (boxW + gap);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      roundRectPath(ctx, bx, cursorY, boxW, boxH, 16);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.stroke();
      ctx.fillStyle = "#f2f4f7";
      ctx.font = "700 40px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.fillText(st.value, bx + 22, cursorY + 56);
      ctx.fillStyle = "#8e98a4";
      ctx.font = "400 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.fillText(st.label, bx + 22, cursorY + 94);
    });
    cursorY += boxH + 24;
  }

  // 标签
  if (input.tags && input.tags.length > 0 && !isCompact) {
    cursorY += 24;
    let tx = pad;
    ctx.font = "500 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    for (const raw of input.tags.slice(0, 4)) {
      const tag = raw.startsWith("#") ? raw : `#${raw}`;
      const tw = ctx.measureText(tag).width + 32;
      if (tx + tw > POSTER_W - pad) break;
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      roundRectPath(ctx, tx, cursorY, tw, 46, 23);
      ctx.fill();
      ctx.fillStyle = "#cfd6de";
      ctx.fillText(tag, tx + 16, cursorY + 31);
      tx += tw + 14;
    }
  }

  // 底部信息条
  const footY = posterH - 130;
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, footY);
  ctx.lineTo(POSTER_W - pad, footY);
  ctx.stroke();

  ctx.fillStyle = "#dfe4ea";
  ctx.font = "600 26px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.fillText(input.author || "黑卡社区", pad, footY + 48);

  ctx.fillStyle = "#7f8995";
  ctx.font = "400 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  const metaLine = [input.meta, input.url].filter(Boolean).join(" · ");
  const shortMeta = wrapText(ctx, metaLine, innerW - 120, 1)[0] || "moonclean.shop";
  ctx.fillText(shortMeta, pad, footY + 86);

  onProgress?.({ percent: 90, label: "导出预览图" });
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("生成海报失败，请稍后重试"))),
      "image/png",
    );
  });
  onProgress?.({ percent: 100, label: "已完成" });
  return blob;
}
