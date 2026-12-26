/**
 * Multi-style editorial poster studio for HEIKA.
 *
 * All 6 themes honor the user's reference art directions:
 * - prism: dark obsidian + optical glass cube rainbow refraction
 * - risograph: blush pink paper + indigo engraving + vermilion overprint
 * - collage: warm ivory paper + halftone cutout + yellow sticker + brush marks
 * - cream: warm cream paper + champagne grid + cobalt/vermilion/ochre overprint
 * - emerald: deep forest obsidian + celestial gold arcs
 * - amber: warm espresso charcoal + analog amber glow + playful seal
 *
 * Each theme genuinely adapts ink polarity, glass vs paper framing, accent colors,
 * and sticker treatments rather than slapping identical white text on 6 photos.
 */

import { getBadgeArtwork, STICKER_ARTWORK } from "./badge-assets";

export type PosterThemeId =
  | "prism"
  | "risograph"
  | "collage"
  | "cream"
  | "emerald"
  | "amber";

export type PosterMode = "recap" | "achievement" | "creator" | "oracle";

export type PosterTheme = {
  id: PosterThemeId;
  name: string;
  tag: string;
  image: string;
  isLight: boolean;
  bgFallback: string;
  scrimTop: string;
  scrimMid: string;
  scrimBot: string;
  frameStroke: string;
  ink: string;
  inkMuted: string;
  inkSoft: string;
  accent: string;
  accent2: string;
  accent3: string;
  panelFill: string;
  panelStroke: string;
  chipFill: string;
  chipStroke: string;
  chipText: string;
  swatch: string;
  swatchDot: string;
};

export const POSTER_THEMES: PosterTheme[] = [
  {
    id: "prism",
    name: "暗夜棱镜",
    tag: "光学",
    image: "/images/explore/poster-prism.webp",
    isLight: false,
    bgFallback: "#07080C",
    scrimTop: "rgba(7,8,12,0.28)",
    scrimMid: "rgba(7,8,12,0.58)",
    scrimBot: "rgba(7,8,12,0.36)",
    frameStroke: "rgba(245,247,252,0.18)",
    ink: "#F7F8FC",
    inkMuted: "rgba(240,244,252,0.74)",
    inkSoft: "rgba(240,244,252,0.52)",
    accent: "#E04A34",
    accent2: "#7AD0FF",
    accent3: "#F5D076",
    panelFill: "rgba(10,12,18,0.54)",
    panelStroke: "rgba(255,255,255,0.15)",
    chipFill: "rgba(255,255,255,0.09)",
    chipStroke: "rgba(255,255,255,0.22)",
    chipText: "#F7F8FC",
    swatch: "linear-gradient(135deg,#07080C 0%,#1B2233 58%,#E04A34 100%)",
    swatchDot: "#7AD0FF",
  },
  {
    id: "risograph",
    name: "孔版粉纸",
    tag: "版画",
    image: "/images/explore/poster-risograph.webp",
    isLight: true,
    bgFallback: "#F3DFE2",
    scrimTop: "rgba(243,223,226,0.18)",
    scrimMid: "rgba(243,223,226,0.44)",
    scrimBot: "rgba(243,223,226,0.28)",
    frameStroke: "rgba(42,62,130,0.24)",
    ink: "#D6382E",
    inkMuted: "rgba(42,62,130,0.92)",
    inkSoft: "rgba(42,62,130,0.68)",
    accent: "#D6382E",
    accent2: "#32488C",
    accent3: "#9B335C",
    panelFill: "rgba(255,248,249,0.84)",
    panelStroke: "rgba(42,62,130,0.26)",
    chipFill: "rgba(255,246,247,0.88)",
    chipStroke: "rgba(50,72,140,0.34)",
    chipText: "#23336A",
    swatch: "linear-gradient(135deg,#F3DFE2 0%,#E8C3C8 55%,#D6382E 100%)",
    swatchDot: "#32488C",
  },
  {
    id: "collage",
    name: "拼贴手账",
    tag: "波普",
    image: "/images/explore/poster-collage.webp",
    isLight: true,
    bgFallback: "#F4F0E8",
    scrimTop: "rgba(244,240,232,0.18)",
    scrimMid: "rgba(244,240,232,0.46)",
    scrimBot: "rgba(244,240,232,0.34)",
    frameStroke: "rgba(20,20,22,0.26)",
    ink: "#131417",
    inkMuted: "rgba(20,20,22,0.82)",
    inkSoft: "rgba(20,20,22,0.58)",
    accent: "#1B4FD6",
    accent2: "#DE3728",
    accent3: "#F6CE18",
    panelFill: "rgba(255,253,248,0.88)",
    panelStroke: "rgba(20,20,22,0.32)",
    chipFill: "#F6CE18",
    chipStroke: "rgba(20,20,22,0.28)",
    chipText: "#131417",
    swatch: "linear-gradient(135deg,#F4F0E8 0%,#F6CE18 52%,#1B4FD6 100%)",
    swatchDot: "#DE3728",
  },
  {
    id: "cream",
    name: "奶油叠印",
    tag: "瑞士",
    image: "/images/explore/poster-cream.webp",
    isLight: true,
    bgFallback: "#F2EFE7",
    scrimTop: "rgba(242,239,231,0.16)",
    scrimMid: "rgba(242,239,231,0.48)",
    scrimBot: "rgba(242,239,231,0.30)",
    frameStroke: "rgba(184,147,71,0.38)",
    ink: "#1B43B8",
    inkMuted: "rgba(28,30,36,0.86)",
    inkSoft: "rgba(92,76,42,0.72)",
    accent: "#DD3F26",
    accent2: "#1B43B8",
    accent3: "#A88232",
    panelFill: "rgba(252,250,245,0.72)",
    panelStroke: "rgba(184,147,71,0.36)",
    chipFill: "rgba(27,67,184,0.08)",
    chipStroke: "rgba(27,67,184,0.28)",
    chipText: "#1B43B8",
    swatch: "linear-gradient(135deg,#F2EFE7 0%,#DD3F26 52%,#1B43B8 100%)",
    swatchDot: "#B89347",
  },
  {
    id: "emerald",
    name: "翡翠夜航",
    tag: "星图",
    image: "/images/explore/poster-emerald.webp",
    isLight: false,
    bgFallback: "#071311",
    scrimTop: "rgba(7,19,17,0.26)",
    scrimMid: "rgba(7,19,17,0.56)",
    scrimBot: "rgba(7,19,17,0.36)",
    frameStroke: "rgba(223,189,115,0.26)",
    ink: "#F4EFE2",
    inkMuted: "rgba(223,214,194,0.8)",
    inkSoft: "rgba(128,204,186,0.74)",
    accent: "#DFBD73",
    accent2: "#5EC5AF",
    accent3: "#F4EFE2",
    panelFill: "rgba(9,24,21,0.62)",
    panelStroke: "rgba(223,189,115,0.22)",
    chipFill: "rgba(94,197,175,0.14)",
    chipStroke: "rgba(94,197,175,0.36)",
    chipText: "#C7F2E8",
    swatch: "linear-gradient(135deg,#071311 0%,#144038 56%,#DFBD73 100%)",
    swatchDot: "#5EC5AF",
  },
  {
    id: "amber",
    name: "胶片琥珀",
    tag: "暖调",
    image: "/images/explore/poster-amber.webp",
    isLight: false,
    bgFallback: "#15110E",
    scrimTop: "rgba(21,17,14,0.26)",
    scrimMid: "rgba(21,17,14,0.54)",
    scrimBot: "rgba(21,17,14,0.34)",
    frameStroke: "rgba(232,196,122,0.24)",
    ink: "#F6F0E4",
    inkMuted: "rgba(244,234,216,0.8)",
    inkSoft: "rgba(232,196,122,0.68)",
    accent: "#E8C47A",
    accent2: "#DE7C52",
    accent3: "#F4EEE1",
    panelFill: "rgba(24,18,14,0.62)",
    panelStroke: "rgba(232,196,122,0.2)",
    chipFill: "rgba(222,124,82,0.18)",
    chipStroke: "rgba(232,196,122,0.34)",
    chipText: "#F6DFB0",
    swatch: "linear-gradient(135deg,#15110E 0%,#6F3D29 56%,#E8C47A 100%)",
    swatchDot: "#DE7C52",
  },
];

export function getPosterTheme(id: PosterThemeId): PosterTheme {
  return POSTER_THEMES.find((t) => t.id === id) || POSTER_THEMES[0];
}

export type RecapPosterPayload = {
  period: "week" | "month";
  label: string;
  dateRange: string;
  nickname: string;
  openedCount: number;
  activeDays: number;
  totalDays: number;
  likedCount: number;
  savedCount: number;
  streakDays: number;
  rareCounts: { S: number; SS: number; SSS: number };
  rareTotal: number;
  topTags: Array<{ tag: string; count: number }>;
  peakSlot: string;
  peakNote: string;
  dailyBars: Array<{ date: string; count: number }>;
  comment: string;
};

export type AchievementPosterPayload = {
  badgeKey?: string;
  title: string;
  subtitle: string;
  hint: string;
  sticker: string;
  unlocked: boolean;
  progress: number;
  target: number;
  nickname: string;
  unlockedCount: number;
  totalCount: number;
  streakDays: number;
};

export type CreatorPosterPayload = {
  days: number;
  nickname: string;
  sentence: string;
  periodViews: number;
  periodLikes: number;
  periodSaves: number;
  periodFollowers: number;
  totalFollowers: number;
  totalUrges: number;
  topPostTitle: string | null;
  milestoneBadge: string | null;
};

export type OraclePosterPayload = {
  dateLabel: string;
  keyword: string;
  quote: string;
  action: string;
  recommendedTag: string;
  nickname: string;
  signNumber: string;
};

export type StudioPosterInput =
  | { mode: "recap"; data: RecapPosterPayload }
  | { mode: "achievement"; data: AchievementPosterPayload }
  | { mode: "creator"; data: CreatorPosterPayload }
  | { mode: "oracle"; data: OraclePosterPayload };

const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const chars = [...text];
  const lines: string[] = [];
  let line = "";
  for (const ch of chars) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  const consumed = lines.join("").length;
  const rest = text.slice(consumed);
  if (rest) {
    let tail = rest;
    while (ctx.measureText(tail).width > maxWidth && tail.length > 1) {
      tail = `${tail.slice(0, -2)}…`;
    }
    lines.push(tail);
  }
  return lines;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  W: number,
  H: number,
) {
  const imgRatio = img.width / img.height;
  const canvasRatio = W / H;
  let dw = W;
  let dh = H;
  let dx = 0;
  let dy = 0;
  if (imgRatio > canvasRatio) {
    dw = H * imgRatio;
    dx = (W - dw) / 2;
  } else {
    dh = W / imgRatio;
    dy = (H - dh) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawMascotFooterStamp(
  ctx: CanvasRenderingContext2D,
  stickerImg: HTMLImageElement | null,
  cx: number,
  cy: number,
  size: number,
) {
  if (stickerImg) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(stickerImg, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.fillStyle = "#F4EEE1";
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEditorialFrame(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  H: number,
  kicker: string,
  subtitle: string,
  nickname: string,
) {
  // Subtle coordinate grid accent for Swiss / Collage themes
  if (theme.id === "cream" || theme.id === "collage") {
    ctx.save();
    ctx.strokeStyle =
      theme.id === "cream" ? "rgba(184,147,71,0.16)" : "rgba(20,20,22,0.08)";
    ctx.lineWidth = 1;
    for (let x = 96; x < W; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, 56);
      ctx.lineTo(x, H - 56);
      ctx.stroke();
    }
    for (let y = 96; y < H; y += 96) {
      ctx.beginPath();
      ctx.moveTo(56, y);
      ctx.lineTo(W - 56, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Outer editorial border
  ctx.strokeStyle = theme.frameStroke;
  ctx.lineWidth = theme.id === "collage" ? 3 : 2;
  drawRoundedRect(
    ctx,
    56,
    56,
    W - 112,
    H - 112,
    theme.id === "collage" ? 8 : 34,
  );
  ctx.stroke();

  // Registration crosshairs for printmaking aesthetics
  if (theme.isLight || theme.id === "prism") {
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    const pts = [
      [88, 88],
      [W - 88, 88],
      [88, H - 88],
      [W - 88, H - 88],
    ];
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.moveTo(px - 10, py);
      ctx.lineTo(px + 10, py);
      ctx.moveTo(px, py - 10);
      ctx.lineTo(px, py + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Crisp subtle backing pill on busy collage textures so header & footer never clash
  if (theme.id === "collage") {
    ctx.save();
    ctx.fillStyle = "rgba(244,240,232,0.92)";
    drawRoundedRect(ctx, 88, 108, 430, 114, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,20,22,0.18)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Kicker header
  ctx.fillStyle = theme.accent;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(kicker, 108, 154);

  ctx.fillStyle = theme.inkSoft;
  ctx.font = `500 24px ${FONT_STACK}`;
  ctx.fillText(subtitle, 108, 198);

  // Nickname pill
  const label = nickname.slice(0, 8) || "黑卡探索者";
  ctx.font = `600 24px ${FONT_STACK}`;
  const pw = Math.max(180, ctx.measureText(label).width + 56);
  ctx.fillStyle = theme.chipFill;
  drawRoundedRect(ctx, W - 108 - pw, 120, pw, 58, theme.id === "collage" ? 8 : 29);
  ctx.fill();
  ctx.strokeStyle = theme.chipStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = theme.chipText;
  ctx.textAlign = "center";
  ctx.fillText(label, W - 108 - pw / 2, 157);
  ctx.textAlign = "left";
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  stickerImg: HTMLImageElement | null,
) {
  if (theme.id === "collage") {
    ctx.save();
    ctx.fillStyle = "rgba(244,240,232,0.92)";
    drawRoundedRect(ctx, 86, 1726, W - 172, 112, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,20,22,0.16)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = theme.panelStroke;
  ctx.fillRect(108, 1726, W - 216, 2);

  ctx.fillStyle = theme.accent;
  ctx.font = `800 36px ${FONT_STACK}`;
  ctx.fillText("HEIKA", 108, 1794);

  ctx.fillStyle = theme.inkSoft;
  ctx.font = `500 24px ${FONT_STACK}`;
  ctx.fillText("遇见新的想法  //  heika.cloud", 242, 1792);

  drawMascotFooterStamp(ctx, stickerImg, W - 152, 1782, 74);
}

function drawOverprintAccentTitle(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  text: string,
  x: number,
  y: number,
  fontSize: number,
) {
  ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
  if (theme.id === "risograph" || theme.id === "cream") {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = theme.accent2;
    ctx.fillText(text, x + 6, y + 5);
    ctx.restore();
  } else if (theme.id === "prism") {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = "#7AD0FF";
    ctx.fillText(text, x - 3, y);
    ctx.fillStyle = "#E04A34";
    ctx.fillText(text, x + 3, y);
    ctx.restore();
  }
  ctx.fillStyle = theme.ink;
  ctx.fillText(text, x, y);
}

function renderRecapBody(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  data: RecapPosterPayload,
  hideNumbers: boolean,
) {
  drawOverprintAccentTitle(ctx, theme, data.label, 108, 322, 74);

  // Decorative color strip matching theme
  ctx.fillStyle = theme.accent;
  drawRoundedRect(ctx, 108, 356, 92, 8, 4);
  ctx.fill();
  ctx.fillStyle = theme.accent2;
  drawRoundedRect(ctx, 212, 356, 36, 8, 4);
  ctx.fill();

  // Giant hero number or poetic label if hideNumbers is on
  if (hideNumbers) {
    drawOverprintAccentTitle(ctx, theme, "探索进行时", 104, 586, 118);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `500 38px ${FONT_STACK}`;
    ctx.fillText("把每次好奇，都留成自己的档案", 108, 668);
  } else {
    drawOverprintAccentTitle(ctx, theme, String(data.openedCount), 98, 634, 232);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `500 38px ${FONT_STACK}`;
    ctx.fillText("张卡片，走进了你的世界", 108, 704);
  }

  // Metric triad
  const metrics = hideNumbers
    ? [
        { label: "探索时段", value: data.peakSlot },
        { label: "主打方向", value: data.topTags[0] ? `#${data.topTags[0].tag}` : "探索中" },
        { label: "状态", value: data.streakDays >= 3 ? "连刷中" : "稳步中" },
      ]
    : [
        { label: "点亮天数", value: `${data.activeDays}/${data.totalDays}` },
        { label: "灵感收藏", value: String(data.savedCount) },
        { label: "连续探索", value: `${data.streakDays} 天` },
      ];

  const cardY = 786;
  const gap = 24;
  const cardW = (W - 216 - gap * 2) / 3;
  const rad = theme.id === "collage" ? 10 : 24;

  metrics.forEach((m, idx) => {
    const x = 108 + idx * (cardW + gap);
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, x, cardY, cardW, 174, rad);
    ctx.fill();
    ctx.strokeStyle = theme.panelStroke;
    ctx.lineWidth = theme.id === "collage" ? 2.5 : 1.5;
    ctx.stroke();

    ctx.fillStyle = idx === 2 ? theme.accent : theme.ink;
    ctx.font = `700 ${m.value.length > 5 ? 36 : 52}px ${FONT_STACK}`;
    ctx.fillText(m.value, x + 28, cardY + 86);

    ctx.fillStyle = theme.inkSoft;
    ctx.font = `500 24px ${FONT_STACK}`;
    ctx.fillText(m.label, x + 28, cardY + 136);
  });

  // Activity sparkline bar block
  const barCardY = 1004;
  ctx.fillStyle = theme.panelFill;
  drawRoundedRect(ctx, 108, barCardY, W - 216, 246, rad);
  ctx.fill();
  ctx.strokeStyle = theme.panelStroke;
  ctx.lineWidth = theme.id === "collage" ? 2.5 : 1.5;
  ctx.stroke();

  ctx.fillStyle = theme.inkSoft;
  ctx.font = `600 26px ${FONT_STACK}`;
  ctx.fillText("探索节奏", 142, barCardY + 56);
  ctx.fillStyle = theme.accent;
  ctx.textAlign = "right";
  ctx.fillText(`${data.peakSlot} · ${data.peakNote}`, W - 142, barCardY + 56);
  ctx.textAlign = "left";

  const bars = data.dailyBars.slice(-24);
  const maxBar = Math.max(1, ...bars.map((b) => b.count));
  const areaX = 142;
  const areaW = W - 284;
  const barGap = 8;
  const bw = Math.max(8, (areaW - barGap * Math.max(0, bars.length - 1)) / Math.max(1, bars.length));
  bars.forEach((b, i) => {
    const h = b.count > 0 ? Math.max(22, Math.round((b.count / maxBar) * 116)) : 10;
    const bx = areaX + i * (bw + barGap);
    const by = barCardY + 206 - h;
    ctx.fillStyle =
      b.count === 0
        ? theme.isLight
          ? "rgba(20,20,22,0.1)"
          : "rgba(255,255,255,0.12)"
        : b.count === maxBar
          ? theme.accent
          : theme.accent2;
    drawRoundedRect(ctx, bx, by, bw, h, theme.id === "collage" ? 3 : Math.min(10, bw / 2));
    ctx.fill();
  });

  // Top tags
  ctx.fillStyle = theme.inkSoft;
  ctx.font = `600 26px ${FONT_STACK}`;
  ctx.fillText("最偏爱的分类", 108, 1326);

  let tx = 108;
  const tagsToDraw = data.topTags.length ? data.topTags : [{ tag: "待发现", count: 0 }];
  tagsToDraw.forEach((t) => {
    const text =
      !hideNumbers && t.count > 0 ? `#${t.tag}  ${t.count}` : `#${t.tag}`;
    ctx.font = `700 28px ${FONT_STACK}`;
    const tw = ctx.measureText(text).width + 48;
    ctx.fillStyle = theme.chipFill;
    drawRoundedRect(ctx, tx, 1352, tw, 64, theme.id === "collage" ? 8 : 32);
    ctx.fill();
    ctx.strokeStyle = theme.chipStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = theme.chipText;
    ctx.fillText(text, tx + 24, 1394);
    tx += tw + 18;
  });

  if (!hideNumbers && data.rareTotal > 0) {
    ctx.fillStyle = theme.accent;
    ctx.font = `700 26px ${FONT_STACK}`;
    ctx.textAlign = "right";
    ctx.fillText(
      `稀有卡 · S ${data.rareCounts.S}  SS ${data.rareCounts.SS}  SSS ${data.rareCounts.SSS}`,
      W - 108,
      1326,
    );
    ctx.textAlign = "left";
  }

  // Editorial warm quote
  ctx.fillStyle = theme.accent;
  ctx.fillRect(108, 1468, 6, 150);
  ctx.fillStyle = theme.inkMuted;
  ctx.font = `600 34px ${FONT_STACK}`;
  const lines = wrapText(ctx, data.comment, W - 260, 3);
  lines.forEach((line, i) => {
    ctx.fillText(line, 138, 1520 + i * 54);
  });
}

function renderAchievementBody(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  data: AchievementPosterPayload,
  hideNumbers: boolean,
  badgeImg: HTMLImageElement | null,
) {
  ctx.fillStyle = theme.chipFill;
  drawRoundedRect(ctx, 108, 286, 260, 58, theme.id === "collage" ? 6 : 29);
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = theme.accent;
  ctx.font = `700 24px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.fillText(data.unlocked ? `✦  ${data.sticker}` : "LOCKED STAMP", 238, 324);
  ctx.textAlign = "left";

  drawOverprintAccentTitle(ctx, theme, data.title, 108, 496, 118);

  ctx.fillStyle = theme.inkMuted;
  ctx.font = `600 40px ${FONT_STACK}`;
  const subLines = wrapText(ctx, data.unlocked ? data.subtitle : data.hint, W - 216, 2);
  subLines.forEach((line, i) => {
    ctx.fillText(line, 108, 594 + i * 58);
  });

  // Solid, distraction-free display vitrine for the 3D blind-box badge cutout
  const boxY = 746;
  const boxH = 568;
  ctx.save();
  ctx.fillStyle = theme.isLight ? "rgba(255,253,248,0.92)" : "rgba(10,12,18,0.84)";
  drawRoundedRect(ctx, 108, boxY, W - 216, boxH, theme.id === "collage" ? 16 : 38);
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Soft candy aura halo behind the floating 3D badge
  const centerX = W / 2;
  const centerY = boxY + 232;
  const artMeta = getBadgeArtwork(data.badgeKey || "first_flip");
  ctx.save();
  const aura = ctx.createRadialGradient(centerX, centerY, 24, centerX, centerY, 200);
  aura.addColorStop(0, artMeta.glow);
  aura.addColorStop(0.55, theme.isLight ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.06)");
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 200, 0, Math.PI * 2);
  ctx.fill();

  // Subtle decorative orbit ring
  ctx.strokeStyle = theme.isLight ? "rgba(20,20,22,0.12)" : "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 12]);
  ctx.beginPath();
  ctx.arc(centerX, centerY, 178, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Render real 3D glossy candy blind-box badge image!
  if (badgeImg) {
    ctx.shadowColor = "rgba(0,0,0,0.34)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 18;
    const size = 320;
    ctx.drawImage(badgeImg, centerX - size / 2, centerY - size / 2, size, size);
  } else {
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 96, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Clean readable caption pill below the 3D badge (zero overlap with background patterns!)
  const captionText = data.unlocked
    ? "成就印章已永久收入黑卡陈列柜"
    : `当前进度 ${data.progress} / ${data.target}`;
  ctx.save();
  ctx.font = `700 30px ${FONT_STACK}`;
  const capW = Math.min(W - 280, ctx.measureText(captionText).width + 68);
  ctx.fillStyle = theme.isLight ? "rgba(20,20,22,0.06)" : "rgba(255,255,255,0.08)";
  drawRoundedRect(ctx, centerX - capW / 2, boxY + 452, capW, 64, 32);
  ctx.fill();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.fillText(captionText, centerX, boxY + 495);
  ctx.restore();
  ctx.textAlign = "left";

  if (!hideNumbers) {
    const kpis = [
      { label: "已点亮印章", value: `${data.unlockedCount}/${data.totalCount}` },
      { label: "当前连击", value: `${data.streakDays} 天` },
    ];
    const gap = 24;
    const kw = (W - 216 - gap) / 2;
    kpis.forEach((k, idx) => {
      const x = 108 + idx * (kw + gap);
      ctx.fillStyle = theme.panelFill;
      drawRoundedRect(ctx, x, 1368, kw, 196, theme.id === "collage" ? 10 : 26);
      ctx.fill();
      ctx.strokeStyle = theme.panelStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = idx === 0 ? theme.accent : theme.ink;
      ctx.font = `800 68px ${FONT_STACK}`;
      ctx.fillText(k.value, x + 40, 1466);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 26px ${FONT_STACK}`;
      ctx.fillText(k.label, x + 40, 1522);
    });
  } else {
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `600 36px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.fillText("每一次停下来认真看，都值得盖一枚章。", W / 2, 1478);
    ctx.textAlign = "left";
  }
}

function renderCreatorBody(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  data: CreatorPosterPayload,
  hideNumbers: boolean,
) {
  ctx.fillStyle = theme.accent;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(`近 ${data.days} 天创作者回响`, 108, 304);

  if (data.milestoneBadge) {
    ctx.fillStyle = theme.chipFill;
    drawRoundedRect(ctx, 108, 336, 260, 52, 26);
    ctx.fill();
    ctx.strokeStyle = theme.chipStroke;
    ctx.stroke();
    ctx.fillStyle = theme.chipText;
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.fillText(`✦  ${data.milestoneBadge}`, 136, 370);
  }

  ctx.fillStyle = theme.ink;
  ctx.font = `800 64px ${FONT_STACK}`;
  const headline = hideNumbers
    ? "你的作品，正在稳稳走进大家的卡堆。"
    : data.sentence;
  const sLines = wrapText(ctx, headline, W - 216, 4);
  sLines.forEach((line, i) => {
    ctx.fillText(line, 108, 496 + i * 94);
  });

  if (!hideNumbers) {
    const items = [
      { label: "被翻开", value: String(data.periodViews) },
      { label: "收获赞", value: String(data.periodLikes) },
      { label: "被收藏", value: String(data.periodSaves) },
      { label: "收到催更", value: String(data.totalUrges) },
    ];
    const gap = 24;
    const cw = (W - 216 - gap) / 2;
    items.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 108 + col * (cw + gap);
      const y = 930 + row * (198 + gap);
      ctx.fillStyle = theme.panelFill;
      drawRoundedRect(ctx, x, y, cw, 198, theme.id === "collage" ? 10 : 26);
      ctx.fill();
      ctx.strokeStyle = theme.panelStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = idx === 3 || idx === 0 ? theme.accent : theme.ink;
      ctx.font = `800 76px ${FONT_STACK}`;
      ctx.fillText(item.value, x + 36, y + 102);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `600 26px ${FONT_STACK}`;
      ctx.fillText(item.label, x + 36, y + 158);
    });
  }

  if (data.topPostTitle) {
    const boxY = hideNumbers ? 1040 : 1400;
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, 108, boxY, W - 216, 224, theme.id === "collage" ? 10 : 26);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = theme.accent;
    ctx.font = `700 24px ${FONT_STACK}`;
    ctx.fillText("本周期最受欢迎", 146, boxY + 62);
    ctx.fillStyle = theme.ink;
    ctx.font = `700 38px ${FONT_STACK}`;
    const pLines = wrapText(ctx, `《${data.topPostTitle}》`, W - 292, 2);
    pLines.forEach((line, i) => {
      ctx.fillText(line, 146, boxY + 124 + i * 54);
    });
  }
}

function renderOracleBody(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  data: OraclePosterPayload,
) {
  ctx.fillStyle = theme.accent;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(`今日灵感签  ·  NO.${data.signNumber}`, 108, 316);

  drawOverprintAccentTitle(ctx, theme, data.keyword, 104, 598, 176);

  ctx.fillStyle = theme.accent;
  drawRoundedRect(ctx, 108, 650, 128, 8, 4);
  ctx.fill();

  const cardY = 740;
  ctx.fillStyle = theme.panelFill;
  drawRoundedRect(ctx, 108, cardY, W - 216, 560, theme.id === "collage" ? 12 : 34);
  ctx.fill();
  ctx.strokeStyle = theme.panelStroke;
  ctx.lineWidth = theme.id === "collage" ? 2.5 : 2;
  ctx.stroke();

  ctx.fillStyle = theme.ink;
  ctx.font = `700 46px ${FONT_STACK}`;
  const qLines = wrapText(ctx, data.quote, W - 310, 4);
  qLines.forEach((line, i) => {
    ctx.fillText(line, 154, cardY + 126 + i * 74);
  });

  ctx.fillStyle = theme.accent;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText(`今日宜翻  #${data.recommendedTag}`, 154, cardY + 468);

  // Action pill
  ctx.fillStyle = theme.chipFill;
  drawRoundedRect(ctx, 108, 1384, W - 216, 132, theme.id === "collage" ? 10 : 66);
  ctx.fill();
  ctx.strokeStyle = theme.chipStroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = theme.chipText;
  ctx.font = `700 32px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.fillText(data.action, W / 2, 1462);
  ctx.textAlign = "left";
}

export async function renderStudioPosterDataUrl(
  input: StudioPosterInput,
  themeId: PosterThemeId,
  options?: { hideNumbers?: boolean },
): Promise<string> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建海报画布");

  const theme = getPosterTheme(themeId);
  const hideNumbers = Boolean(options?.hideNumbers);

  ctx.fillStyle = theme.bgFallback;
  ctx.fillRect(0, 0, W, H);

  const [img, stickerImg, badgeImg] = await Promise.all([
    loadImage(theme.image),
    loadImage(STICKER_ARTWORK.star),
    input.mode === "achievement"
      ? loadImage(getBadgeArtwork(input.data.badgeKey || "first_flip").src)
      : Promise.resolve(null),
  ]);
  if (img) {
    drawCoverImage(ctx, img, W, H);
  }

  // Adaptive scrim: light printmaking posters stay airy & bright; dark posters stay sharp & contrasty
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  scrim.addColorStop(0, theme.scrimTop);
  scrim.addColorStop(0.32, theme.scrimMid);
  scrim.addColorStop(0.76, theme.scrimMid);
  scrim.addColorStop(1, theme.scrimBot);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  if (input.mode === "recap") {
    drawEditorialFrame(
      ctx,
      theme,
      W,
      H,
      "HEIKA  ·  黑卡探索档案",
      input.data.dateRange,
      input.data.nickname,
    );
    renderRecapBody(ctx, theme, W, input.data, hideNumbers);
  } else if (input.mode === "achievement") {
    drawEditorialFrame(
      ctx,
      theme,
      W,
      H,
      "HEIKA  ·  纪念印章卡",
      "STAMP COLLECTION",
      input.data.nickname,
    );
    renderAchievementBody(ctx, theme, W, input.data, hideNumbers, badgeImg);
  } else if (input.mode === "creator") {
    drawEditorialFrame(
      ctx,
      theme,
      W,
      H,
      "HEIKA  ·  创作者战报",
      `PAST ${input.data.days} DAYS`,
      input.data.nickname,
    );
    renderCreatorBody(ctx, theme, W, input.data, hideNumbers);
  } else {
    drawEditorialFrame(
      ctx,
      theme,
      W,
      H,
      "HEIKA  ·  每日灵感签",
      input.data.dateLabel,
      input.data.nickname,
    );
    renderOracleBody(ctx, theme, W, input.data);
  }

  drawFooter(ctx, theme, W, stickerImg);

  return canvas.toDataURL("image/png");
}
