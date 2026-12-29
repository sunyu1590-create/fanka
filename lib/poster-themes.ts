/**
 * HEIKA Literary Poster Studio V4 — 3:4 (1080x1440) Editorial Art Engine.
 *
 * - 8 distinct art themes (including snowflake-free prism, ink rice paper, vintage ticket)
 * - 3 switchable font families: LXGW WenKai (handwritten literary default), Noto Serif SC, modern sans
 * - 3 switchable copy moods: poetic / warm / minimal
 * - Optional custom poetic line + selectable 3D blind-box corner sticker
 * - Privacy toggle (hideNumbers) + clean balanced 3:4 breathing room
 */

import { getBadgeArtwork, STICKER_ARTWORK, type StickerAssetKey } from "./badge-assets";
import { V4_SCENE_ARTWORK } from "./explore-icons";

export type PosterThemeId =
  | "prism"
  | "ink"
  | "ticket"
  | "risograph"
  | "collage"
  | "cream"
  | "emerald"
  | "amber";

export type PosterMode =
  | "recap"
  | "achievement"
  | "creator"
  | "oracle"
  | "fan_milestone"
  | "post_milestone"
  | "collage"
  | "collage9";
export type PosterFontStyle = "wenkai" | "serif" | "sans";
export type PosterQuoteMood = "poetic" | "warm" | "minimal";
export type PosterCornerSticker = StickerAssetKey | "none";

export type PosterTheme = {
  id: PosterThemeId;
  name: string;
  tag: string;
  image: string;
  fallbackImage?: string;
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
  panelFill: string;
  panelStroke: string;
  chipFill: string;
  chipStroke: string;
  chipText: string;
  swatch: string;
  swatchDot: string;
};

export const POSTER_FONT_OPTIONS: Array<{
  id: PosterFontStyle;
  label: string;
  desc: string;
  stack: string;
}> = [
  {
    id: "wenkai",
    label: "文楷手写",
    desc: "温润文艺",
    stack: '"LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "FangSong", serif',
  },
  {
    id: "serif",
    label: "书刊宋体",
    desc: "杂志电影",
    stack: '"Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif',
  },
  {
    id: "sans",
    label: "极简现代",
    desc: "干净利落",
    stack: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, sans-serif',
  },
];

export const POSTER_MOOD_OPTIONS: Array<{
  id: PosterQuoteMood;
  label: string;
}> = [
  { id: "poetic", label: "文艺诗意" },
  { id: "warm", label: "温柔治愈" },
  { id: "minimal", label: "极简克制" },
];

export const POSTER_THEMES: PosterTheme[] = [
  {
    id: "prism",
    name: "暗夜棱镜",
    tag: "光学",
    image: V4_SCENE_ARTWORK.prismClean,
    fallbackImage: "/images/explore/poster-prism.webp",
    isLight: false,
    bgFallback: "#07080C",
    scrimTop: "rgba(7,8,12,0.22)",
    scrimMid: "rgba(7,8,12,0.52)",
    scrimBot: "rgba(7,8,12,0.42)",
    frameStroke: "rgba(245,247,252,0.18)",
    ink: "#F7F8FC",
    inkMuted: "rgba(240,244,252,0.82)",
    inkSoft: "rgba(240,244,252,0.58)",
    accent: "#E56B55",
    accent2: "#8AD4FF",
    panelFill: "rgba(10,12,18,0.68)",
    panelStroke: "rgba(255,255,255,0.16)",
    chipFill: "rgba(255,255,255,0.10)",
    chipStroke: "rgba(255,255,255,0.24)",
    chipText: "#F7F8FC",
    swatch: "linear-gradient(135deg,#07080C 0%,#1E2438 58%,#E56B55 100%)",
    swatchDot: "#8AD4FF",
  },
  {
    id: "ink",
    name: "水墨宣纸",
    tag: "东方",
    image: V4_SCENE_ARTWORK.inkPaper,
    fallbackImage: "/images/explore/poster-cream.webp",
    isLight: true,
    bgFallback: "#F6F2E8",
    scrimTop: "rgba(246,242,232,0.14)",
    scrimMid: "rgba(246,242,232,0.34)",
    scrimBot: "rgba(246,242,232,0.26)",
    frameStroke: "rgba(44,58,92,0.24)",
    ink: "#1E2A44",
    inkMuted: "rgba(30,42,68,0.82)",
    inkSoft: "rgba(88,78,60,0.68)",
    accent: "#B83B2A",
    accent2: "#39568F",
    panelFill: "rgba(255,253,248,0.78)",
    panelStroke: "rgba(44,58,92,0.20)",
    chipFill: "rgba(184,59,42,0.08)",
    chipStroke: "rgba(184,59,42,0.34)",
    chipText: "#9E2E1F",
    swatch: "linear-gradient(135deg,#F6F2E8 0%,#C8D4E6 56%,#B83B2A 100%)",
    swatchDot: "#39568F",
  },
  {
    id: "ticket",
    name: "复古票根",
    tag: "电影",
    image: V4_SCENE_ARTWORK.vintageTicket,
    fallbackImage: "/images/explore/poster-cream.webp",
    isLight: true,
    bgFallback: "#E9ECE3",
    scrimTop: "rgba(233,236,227,0.18)",
    scrimMid: "rgba(242,239,228,0.52)",
    scrimBot: "rgba(233,236,227,0.34)",
    frameStroke: "rgba(62,78,64,0.30)",
    ink: "#263327",
    inkMuted: "rgba(38,51,39,0.84)",
    inkSoft: "rgba(74,88,72,0.70)",
    accent: "#C84B36",
    accent2: "#506E54",
    panelFill: "rgba(252,250,242,0.84)",
    panelStroke: "rgba(62,78,64,0.24)",
    chipFill: "rgba(80,110,84,0.10)",
    chipStroke: "rgba(80,110,84,0.32)",
    chipText: "#2F4A33",
    swatch: "linear-gradient(135deg,#DCE3D4 0%,#E8DEC3 55%,#C84B36 100%)",
    swatchDot: "#506E54",
  },
  {
    id: "risograph",
    name: "孔版粉纸",
    tag: "版画",
    image: "/images/explore/poster-risograph.webp",
    isLight: true,
    bgFallback: "#F3DFE2",
    scrimTop: "rgba(243,223,226,0.18)",
    scrimMid: "rgba(243,223,226,0.48)",
    scrimBot: "rgba(243,223,226,0.30)",
    frameStroke: "rgba(42,62,130,0.24)",
    ink: "#C93228",
    inkMuted: "rgba(38,56,118,0.92)",
    inkSoft: "rgba(42,62,130,0.68)",
    accent: "#C93228",
    accent2: "#32488C",
    panelFill: "rgba(255,248,249,0.88)",
    panelStroke: "rgba(42,62,130,0.24)",
    chipFill: "rgba(255,246,247,0.92)",
    chipStroke: "rgba(50,72,140,0.32)",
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
    scrimTop: "rgba(244,240,232,0.30)",
    scrimMid: "rgba(244,240,232,0.58)",
    scrimBot: "rgba(244,240,232,0.46)",
    frameStroke: "rgba(20,20,22,0.26)",
    ink: "#151619",
    inkMuted: "rgba(20,20,22,0.84)",
    inkSoft: "rgba(20,20,22,0.60)",
    accent: "#1B4FD6",
    accent2: "#DE3728",
    panelFill: "rgba(255,253,248,0.92)",
    panelStroke: "rgba(20,20,22,0.28)",
    chipFill: "#F6CE18",
    chipStroke: "rgba(20,20,22,0.26)",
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
    scrimTop: "rgba(242,239,231,0.18)",
    scrimMid: "rgba(242,239,231,0.50)",
    scrimBot: "rgba(242,239,231,0.30)",
    frameStroke: "rgba(184,147,71,0.36)",
    ink: "#1B43B8",
    inkMuted: "rgba(28,30,36,0.86)",
    inkSoft: "rgba(92,76,42,0.72)",
    accent: "#DD3F26",
    accent2: "#1B43B8",
    panelFill: "rgba(252,250,245,0.80)",
    panelStroke: "rgba(184,147,71,0.34)",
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
    scrimBot: "rgba(7,19,17,0.38)",
    frameStroke: "rgba(223,189,115,0.26)",
    ink: "#F4EFE2",
    inkMuted: "rgba(223,214,194,0.84)",
    inkSoft: "rgba(128,204,186,0.76)",
    accent: "#DFBD73",
    accent2: "#5EC5AF",
    panelFill: "rgba(9,24,21,0.72)",
    panelStroke: "rgba(223,189,115,0.24)",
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
    scrimMid: "rgba(21,17,14,0.52)",
    scrimBot: "rgba(21,17,14,0.36)",
    frameStroke: "rgba(232,196,122,0.24)",
    ink: "#F6F0E4",
    inkMuted: "rgba(244,234,216,0.84)",
    inkSoft: "rgba(232,196,122,0.70)",
    accent: "#E8C47A",
    accent2: "#DE7C52",
    panelFill: "rgba(24,18,14,0.72)",
    panelStroke: "rgba(232,196,122,0.22)",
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

export type FanMilestonePosterPayload = {
  milestoneId?: string | null;
  threshold: number;
  badgeLabel?: string | null;
  followerCount: number;
  rankTier?: string | null;
  achievedDate: string;
  nickname: string;
};

export type PostMilestonePosterPayload = {
  milestoneId?: string | null;
  postId?: string | null;
  postTitle: string;
  coverUrl?: string | null;
  metric: string;
  threshold: number;
  metricCount: number;
  badgeLabel?: string | null;
  aboveAvgRatio?: number | null;
  achievedDate: string;
  nickname: string;
};

export type StudioPosterInput =
  | { mode: "recap"; data: RecapPosterPayload }
  | { mode: "achievement"; data: AchievementPosterPayload }
  | { mode: "creator"; data: CreatorPosterPayload }
  | { mode: "oracle"; data: OraclePosterPayload }
  | { mode: "fan_milestone"; data: FanMilestonePosterPayload }
  | { mode: "post_milestone"; data: PostMilestonePosterPayload };

export type StudioRenderOptions = {
  hideNumbers?: boolean;
  fontStyle?: PosterFontStyle;
  quoteMood?: PosterQuoteMood;
  customQuote?: string;
  cornerSticker?: PosterCornerSticker;
  cornerStickerUrl?: string | null;
};

const MOOD_POETIC_LINES: Record<PosterMode, Record<PosterQuoteMood, string>> = {
  recap: {
    poetic: "风吹过翻动的纸页，也悄悄记下你停留过的光。",
    warm: "每一次停下来认真看，都是给自己的小礼物。",
    minimal: "保持好奇，慢慢阅读。",
  },
  achievement: {
    poetic: "这一枚微光，替岁月收藏了你此刻的雀跃。",
    warm: "慢慢来也没关系，你已经走了很漂亮的一段路。",
    minimal: "记录一次抵达。",
  },
  creator: {
    poetic: "你写下的小小光亮，正穿过人海抵达另一双眼睛。",
    warm: "别急着怀疑，真的有人一直在等你的下一篇。",
    minimal: "心意已被看见。",
  },
  oracle: {
    poetic: "日子如拆信，折痕里总藏着一两句温柔提醒。",
    warm: "今天不用急着变厉害，先遇见一个新鲜念头就好。",
    minimal: "今日宜停留。",
  },
  fan_milestone: {
    poetic: "每一份悄然的关注，都是时间赠予创作的回声。",
    warm: "谢谢每一次驻足，我们一起把故事写得更长。",
    minimal: "同行者愈众。",
  },
  post_milestone: {
    poetic: "认真落笔的瞬间，终会在某个夜里被更多人看见。",
    warm: "这份喜爱很轻，也很亮，替你存进这一页纪念。",
    minimal: "作品已留痕。",
  },
  collage: {
    poetic: "把零碎的偏爱拼在一起，就是这一季的纪念册。",
    warm: "收集每一个闪闪发光的小物件，日子也会亮起来。",
    minimal: "四格珍藏。",
  },
  collage9: {
    poetic: "九枚心动画作一页诗，留给未来的自己翻看。",
    warm: "这一年喜欢的每一件小物，都在这里发光。",
    minimal: "九格画报。",
  },
};

function getFontStack(style: PosterFontStyle): string {
  return POSTER_FONT_OPTIONS.find((f) => f.id === style)?.stack || POSTER_FONT_OPTIONS[0].stack;
}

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
  const rest = text.slice(lines.join("").length);
  if (rest) {
    let tail = rest;
    while (ctx.measureText(tail).width > maxWidth && tail.length > 1) {
      tail = `${tail.slice(0, -2)}…`;
    }
    lines.push(tail);
  }
  return lines;
}

function drawVerticalSeal(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontStack: string,
  color: string,
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `500 22px ${fontStack}`;
  ctx.textAlign = "center";
  [...text].forEach((ch, idx) => {
    ctx.fillText(ch, x, y + idx * 30);
  });
  ctx.restore();
}

let cachedBrandLogoPromise: Promise<HTMLImageElement | null> | null = null;
function loadHeikaBrandLogo(): Promise<HTMLImageElement | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  if (!cachedBrandLogoPromise) {
    cachedBrandLogoPromise = loadImage("/icons/heika-192.png");
  }
  return cachedBrandLogoPromise;
}

function drawHeikaBrandMark(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
  isLight: boolean,
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 13);
  ctx.fillStyle = "#06070A";
  ctx.fill();
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, 13);
  ctx.clip();
  if (logoImg && logoImg.naturalWidth > 0) {
    // Tightly crop the official split-diagonal metallic square mark inside heika-192.png
    // (glyph bounds ~[48..139, 44..142] on 192x192) to avoid any faint outer margin.
    const rw = logoImg.naturalWidth / 192;
    const rh = logoImg.naturalHeight / 192;
    ctx.drawImage(logoImg, 34 * rw, 33 * rh, 120 * rw, 120 * rh, x, y, size, size);
  } else {
    ctx.strokeStyle = "#F4F5F8";
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, x + 13, y + 13, size - 26, size - 26, 6);
    ctx.stroke();
  }
  ctx.restore();
  drawRoundedRect(ctx, x, y, size, size, 13);
  ctx.strokeStyle = isLight ? "rgba(18, 22, 30, 0.16)" : "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

async function loadImage(src: string, fallback?: string): Promise<HTMLImageElement | null> {
  const tryLoad = (url: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  const first = await tryLoad(src);
  if (first) return first;
  if (fallback) return tryLoad(fallback);
  return null;
}

function formatMilestoneNumber(value: number): string {
  const n = Math.max(0, Math.round(Number(value) || 0));
  if (n >= 10000) {
    const wan = n / 10000;
    return Number.isInteger(wan) ? `${wan}万` : `${wan.toFixed(wan >= 10 ? 1 : 2).replace(/\.?0+$/, "")}万`;
  }
  return n.toLocaleString("zh-CN");
}

function postMetricLabel(metric: string): string {
  const key = metric.trim().toLowerCase();
  if (key === "save" || key === "saves" || key === "bookmark" || key === "bookmarks") return "收藏";
  if (key === "view" || key === "views" || key === "read" || key === "reads") return "浏览";
  if (key === "comment" || key === "comments") return "评论";
  return "点赞";
}

function drawCoverRect(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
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

function drawTitleWithAccent(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  fontStack: string,
  text: string,
  x: number,
  y: number,
  size: number,
) {
  ctx.font = `700 ${size}px ${fontStack}`;
  if (theme.id === "risograph" || theme.id === "cream") {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = theme.accent2;
    ctx.fillText(text, x + 5, y + 4);
    ctx.restore();
  } else if (theme.id === "prism") {
    ctx.save();
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = "#8AD4FF";
    ctx.fillText(text, x - 3, y);
    ctx.fillStyle = "#E56B55";
    ctx.fillText(text, x + 3, y);
    ctx.restore();
  }
  ctx.fillStyle = theme.ink;
  ctx.fillText(text, x, y);
}

import { drawPosterQrBadge, loadPosterQrImage, resolveAdaptiveQrPalette } from "./poster-qr";

async function drawAdaptivePosterQr(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  H: number,
  fontStack: string,
) {
  const fy = H - 134;
  const qSize = 90;
  const qx = W - 196;
  const qy = fy - 12;
  const palette = resolveAdaptiveQrPalette(ctx, qx, qy, qSize, theme.isLight, {
    lightBgInk: theme.isLight ? theme.ink : "#181B24",
    darkBgInk: !theme.isLight ? theme.ink : "#F5F2EB",
  });
  const qrImg = await loadPosterQrImage({
    darkColor: palette.fg,
    lightColor: "#00000000",
    transparent: true,
    margin: 2,
    errorCorrectionLevel: "Q",
    size: 280,
  });
  if (!qrImg) return;
  drawPosterQrBadge(ctx, qrImg, {
    x: qx,
    y: qy,
    size: qSize,
    borderless: true,
    halo: palette.needsSoftHalo,
    haloColor: palette.haloColor,
    textColor: theme.inkSoft,
    label: "",
    fontStack,
  });
}

function drawEditorialHeaderFooter(
  ctx: CanvasRenderingContext2D,
  theme: PosterTheme,
  W: number,
  H: number,
  kicker: string,
  subtitle: string,
  nickname: string,
  fontStack: string,
  stickerImg: HTMLImageElement | null,
  reserveQrSlot = true,
  brandLogoImg?: HTMLImageElement | null,
) {
  // Delicate double-margin art frame (lighter on light literary themes!)
  ctx.save();
  ctx.strokeStyle = theme.frameStroke;
  ctx.lineWidth = theme.id === "collage" ? 2.5 : 1.5;
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, theme.id === "ticket" || theme.id === "collage" ? 12 : 28);
  ctx.stroke();

  // Ticket notches for vintage ticket theme!
  if (theme.id === "ticket") {
    ctx.fillStyle = theme.bgFallback;
    ctx.beginPath();
    ctx.arc(48, H - 220, 22, 0, Math.PI * 2);
    ctx.arc(W - 48, H - 220, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Header left & right — pure editorial typography without white pill boxes, larger legible scale
  ctx.save();
  ctx.shadowColor = theme.isLight ? "rgba(255,253,248,0.88)" : "rgba(0,0,0,0.42)";
  ctx.shadowBlur = theme.isLight ? 14 : 10;

  ctx.fillStyle = theme.accent;
  ctx.font = `700 30px ${fontStack}`;
  ctx.fillText(kicker, 92, 128);

  ctx.fillStyle = theme.ink;
  ctx.globalAlpha = theme.isLight ? 0.8 : 0.72;
  ctx.font = `500 24px ${fontStack}`;
  ctx.fillText(subtitle, 92, 166);
  ctx.globalAlpha = 1;

  // Clean right-aligned nickname without background pill
  const name = nickname.slice(0, 8) || "黑卡探索者";
  ctx.font = `600 27px ${fontStack}`;
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "right";
  ctx.fillText(name, W - 92, 134);
  ctx.textAlign = "left";
  ctx.restore();

  // Footer hairline + literary brand mark + real 3D sticker + scannable QR code
  const fy = H - 134;
  ctx.save();
  if (theme.id === "collage") {
    ctx.fillStyle = "rgba(255,253,248,0.92)";
    drawRoundedRect(ctx, 78, fy - 24, W - 156, 114, 14);
    ctx.fill();
  }
  ctx.fillStyle = theme.panelStroke;
  ctx.fillRect(92, fy - 22, W - 184, 1.5);
  ctx.restore();

  drawHeikaBrandMark(ctx, brandLogoImg || null, 92, fy + 2, 56, theme.isLight);

  ctx.fillStyle = theme.ink;
  ctx.font = `700 30px ${fontStack}`;
  ctx.fillText("黑卡", 164, fy + 27);

  ctx.fillStyle = theme.inkSoft;
  ctx.font = `400 20px ${fontStack}`;
  ctx.fillText("探索未知，遇见新的想法", 164, fy + 58);

  if (stickerImg) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.drawImage(stickerImg, reserveQrSlot ? W - 294 : W - 168, fy + 2, 68, 68);
    ctx.restore();
  }
}

export async function renderStudioPosterDataUrl(
  input: StudioPosterInput,
  themeId: PosterThemeId,
  options?: StudioRenderOptions,
): Promise<string> {
  // 3:4 golden literary poster ratio!
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建海报画布");

  const theme = getPosterTheme(themeId);
  const hideNumbers = Boolean(options?.hideNumbers);
  const fontStyle: PosterFontStyle = options?.fontStyle || "wenkai";
  const quoteMood: PosterQuoteMood = options?.quoteMood || "poetic";
  const cornerSticker: PosterCornerSticker = options?.cornerSticker || "star";
  const fontStack = getFontStack(fontStyle);

  // Ensure loaded webfont glyphs settle before painting canvas
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 1200)),
    ]);
  }

  ctx.fillStyle = theme.bgFallback;
  ctx.fillRect(0, 0, W, H);

  const [bgImg, stickerImg, badgeImg, postCoverImg, brandLogoImg] = await Promise.all([
    loadImage(theme.image, theme.fallbackImage),
    options?.cornerStickerUrl
      ? loadImage(options.cornerStickerUrl)
      : cornerSticker !== "none"
        ? loadImage(STICKER_ARTWORK[cornerSticker])
        : Promise.resolve(null),
    input.mode === "achievement"
      ? loadImage(getBadgeArtwork(input.data.badgeKey || "first_flip").src)
      : Promise.resolve(null),
    input.mode === "post_milestone" && input.data.coverUrl
      ? loadImage(input.data.coverUrl)
      : Promise.resolve(null),
    loadHeikaBrandLogo(),
  ]);

  if (bgImg) drawCoverImage(ctx, bgImg, W, H);

  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  scrim.addColorStop(0, theme.scrimTop);
  scrim.addColorStop(0.36, theme.scrimMid);
  scrim.addColorStop(0.78, theme.scrimMid);
  scrim.addColorStop(1, theme.scrimBot);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  const moodLine =
    (options?.customQuote && options.customQuote.trim()) ||
    MOOD_POETIC_LINES[input.mode][quoteMood];

  if (input.mode === "recap") {
    const d = input.data;
    drawEditorialHeaderFooter(ctx, theme, W, H, "黑卡探索志", d.dateRange, d.nickname, fontStack, stickerImg, true, brandLogoImg);
    drawVerticalSeal(ctx, d.period === "week" ? "周记" : "月记", W - 112, 230, fontStack, theme.inkSoft);
    drawTitleWithAccent(ctx, theme, fontStack, d.label, 92, 286, 72);

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 32px ${fontStack}`;
    const qLines = wrapText(ctx, `“${moodLine}”`, W - 220, 2);
    qLines.forEach((l, i) => ctx.fillText(l, 92, 356 + i * 48));

    if (!hideNumbers) {
      const kpis = [
        { v: String(d.openedCount), l: "揭开卡片" },
        { v: `${d.activeDays} 天`, l: "点亮日子" },
        { v: `${d.streakDays} 天`, l: "连续探索" },
        { v: String(d.savedCount), l: "收藏灵感" },
      ];
      const gap = 22;
      const cw = (W - 184 - gap) / 2;
      kpis.forEach((k, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = 92 + col * (cw + gap);
        const y = 486 + row * 192;
        ctx.fillStyle = theme.panelFill;
        drawRoundedRect(ctx, x, y, cw, 168, 22);
        ctx.fill();
        ctx.strokeStyle = theme.panelStroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = idx === 0 ? theme.accent : theme.ink;
        ctx.font = `700 66px ${fontStack}`;
        ctx.fillText(k.v, x + 32, y + 88);
        ctx.fillStyle = theme.inkSoft;
        ctx.font = `400 24px ${fontStack}`;
        ctx.fillText(k.l, x + 32, y + 136);
      });
    } else {
      ctx.fillStyle = theme.panelFill;
      drawRoundedRect(ctx, 92, 520, W - 184, 300, 26);
      ctx.fill();
      ctx.fillStyle = theme.ink;
      ctx.font = `500 42px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.fillText("数字已轻轻收起", W / 2, 650);
      ctx.fillStyle = theme.inkMuted;
      ctx.font = `400 28px ${fontStack}`;
      ctx.fillText("只把这份安静的停留，留在纸面上。", W / 2, 718);
      ctx.textAlign = "left";
    }

    // Bottom poetic note card
    ctx.fillStyle = theme.accent;
    ctx.fillRect(92, 928, 6, 134);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `500 32px ${fontStack}`;
    wrapText(ctx, d.comment, W - 220, 3).forEach((line, i) => {
      ctx.fillText(line, 118, 976 + i * 50);
    });

    // Top tags chips
    let tx = 92;
    ctx.font = `500 24px ${fontStack}`;
    d.topTags.slice(0, 3).forEach((t) => {
      const txt = `# ${t.tag}`;
      const tw = ctx.measureText(txt).width + 44;
      ctx.fillStyle = theme.chipFill;
      drawRoundedRect(ctx, tx, 1126, tw, 52, 26);
      ctx.fill();
      ctx.strokeStyle = theme.chipStroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = theme.chipText;
      ctx.fillText(txt, tx + 22, 1161);
      tx += tw + 14;
    });
  } else if (input.mode === "achievement") {
    const d = input.data;
    drawEditorialHeaderFooter(ctx, theme, W, H, "黑卡纪念章", "珍藏印章簿", d.nickname, fontStack, stickerImg, true, brandLogoImg);
    drawVerticalSeal(ctx, "珍藏", W - 112, 224, fontStack, theme.accent);

    drawTitleWithAccent(ctx, theme, fontStack, d.title, 92, 306, 98);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 34px ${fontStack}`;
    wrapText(ctx, d.unlocked ? d.subtitle : d.hint, W - 240, 2).forEach((line, i) => {
      ctx.fillText(line, 92, 378 + i * 52);
    });

    // Clean floating 3D blind-box badge centerpiece (NO heavy box covering artwork!)
    const cx = W / 2;
    const cy = 708;
    const artMeta = getBadgeArtwork(d.badgeKey || "first_flip");
    ctx.save();
    const aura = ctx.createRadialGradient(cx, cy, 30, cx, cy, 250);
    aura.addColorStop(0, artMeta.glow);
    aura.addColorStop(0.55, theme.isLight ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.08)");
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, 250, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = theme.frameStroke;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 12]);
    ctx.beginPath();
    ctx.arc(cx, cy, 210, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (badgeImg) {
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 18;
      const size = 356;
      ctx.drawImage(badgeImg, cx - size / 2, cy - size / 2, size, size);
    }
    ctx.restore();

    // Poetic inscription right below the floating 3D charm
    ctx.fillStyle = theme.ink;
    ctx.font = `500 32px ${fontStack}`;
    ctx.textAlign = "center";
    wrapText(ctx, `「${moodLine}」`, W - 210, 2).forEach((line, i) => {
      ctx.fillText(line, cx, 1020 + i * 50);
    });

    if (!hideNumbers) {
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 24px ${fontStack}`;
      ctx.fillText(
        `已点亮 ${d.unlockedCount} / ${d.totalCount} 枚印章   ·   连续探索 ${d.streakDays} 天`,
        cx,
        1152,
      );
    }
    ctx.textAlign = "left";
  } else if (input.mode === "creator") {
    const d = input.data;
    drawEditorialHeaderFooter(ctx, theme, W, H, "创作者回响录", `近 ${d.days} 天`, d.nickname, fontStack, stickerImg, true, brandLogoImg);
    drawVerticalSeal(ctx, "回响", W - 112, 224, fontStack, theme.accent);

    drawTitleWithAccent(ctx, theme, fontStack, d.milestoneBadge || "被看见的光", 92, 294, 78);
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 32px ${fontStack}`;
    wrapText(ctx, d.sentence, W - 220, 2).forEach((l, i) => ctx.fillText(l, 92, 368 + i * 48));

    if (!hideNumbers) {
      const kpis = [
        { v: String(d.periodViews), l: "被翻开" },
        { v: String(d.periodLikes), l: "收获点赞" },
        { v: String(d.periodSaves), l: "被收藏" },
        { v: `+${d.periodFollowers}`, l: "新关注" },
      ];
      const gap = 22;
      const cw = (W - 184 - gap) / 2;
      kpis.forEach((k, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = 92 + col * (cw + gap);
        const y = 500 + row * 192;
        ctx.fillStyle = theme.panelFill;
        drawRoundedRect(ctx, x, y, cw, 168, 22);
        ctx.fill();
        ctx.strokeStyle = theme.panelStroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = idx === 0 ? theme.accent : theme.ink;
        ctx.font = `700 66px ${fontStack}`;
        ctx.fillText(k.v, x + 32, y + 88);
        ctx.fillStyle = theme.inkSoft;
        ctx.font = `400 24px ${fontStack}`;
        ctx.fillText(k.l, x + 32, y + 136);
      });
    }

    if (d.topPostTitle) {
      ctx.fillStyle = theme.panelFill;
      drawRoundedRect(ctx, 92, 930, W - 184, 128, 22);
      ctx.fill();
      ctx.fillStyle = theme.accent;
      ctx.font = `600 22px ${fontStack}`;
      ctx.fillText("最被偏爱的作品", 128, 976);
      ctx.fillStyle = theme.ink;
      ctx.font = `600 32px ${fontStack}`;
      const tLine = wrapText(ctx, `《${d.topPostTitle}》`, W - 260, 1)[0] || "";
      ctx.fillText(tLine, 128, 1026);
    }

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 30px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.fillText(`“${moodLine}”`, W / 2, 1146);
    ctx.textAlign = "left";
  } else if (input.mode === "fan_milestone") {
    const d = input.data;
    const goldInk = theme.isLight ? "#8A6A2F" : "#DFC181";
    const goldStroke = theme.isLight ? "rgba(138,106,47,0.34)" : "rgba(223,193,129,0.36)";
    const thresholdText = formatMilestoneNumber(d.threshold);
    const badgeHeading = d.badgeLabel?.trim() || (hideNumbers ? "创作者荣誉徽章" : `粉丝突破 ${thresholdText}`);
    const achievedLine = d.achievedDate ? `达成于 ${d.achievedDate}` : "黑卡创作者纪念";
    const rankTierText = d.rankTier?.trim() || "黑卡创作者";

    drawEditorialHeaderFooter(ctx, theme, W, H, "创作者里程碑", achievedLine, d.nickname, fontStack, stickerImg, true, brandLogoImg);
    drawVerticalSeal(ctx, "碑记", W - 112, 224, fontStack, goldInk);

    drawTitleWithAccent(ctx, theme, fontStack, badgeHeading, 92, 296, hideNumbers ? 68 : 74);
    ctx.fillStyle = goldInk;
    ctx.fillRect(92, 330, 96, 4);

    // Swiss matte black-gold medallion centerpiece
    const cx = W / 2;
    const cy = 626;
    ctx.save();
    ctx.fillStyle = theme.panelFill;
    ctx.beginPath();
    ctx.arc(cx, cy, 206, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = goldStroke;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.strokeStyle = theme.frameStroke;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 184, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = goldInk;
    ctx.font = `600 22px ${fontStack}`;
    ctx.fillText(hideNumbers ? "CREATOR HONOR" : "FOLLOWER MILESTONE", cx, cy - 66);

    ctx.fillStyle = theme.ink;
    if (!hideNumbers) {
      ctx.font = `700 ${thresholdText.length > 5 ? 74 : 96}px ${fontStack}`;
      ctx.fillText(thresholdText, cx, cy + 28);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 26px ${fontStack}`;
      ctx.fillText("位关注者", cx, cy + 84);
    } else {
      ctx.font = `700 54px ${fontStack}`;
      ctx.fillText("徽章已点亮", cx, cy + 20);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 26px ${fontStack}`;
      ctx.fillText(rankTierText, cx, cy + 78);
    }
    ctx.restore();

    // Lower Swiss metadata panel (privacy-aware)
    ctx.save();
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, 92, 892, W - 184, 156, 22);
    ctx.fill();
    ctx.strokeStyle = goldStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!hideNumbers) {
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 22px ${fontStack}`;
      ctx.fillText("当前粉丝", 142, 948);
      ctx.fillStyle = theme.ink;
      ctx.font = `700 52px ${fontStack}`;
      ctx.fillText(d.followerCount.toLocaleString("zh-CN"), 142, 1010);

      ctx.strokeStyle = theme.panelStroke;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(W / 2, 926);
      ctx.lineTo(W / 2, 1014);
      ctx.stroke();

      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 22px ${fontStack}`;
      ctx.fillText("创作者席位", W / 2 + 48, 948);
      ctx.fillStyle = goldInk;
      ctx.font = `700 40px ${fontStack}`;
      ctx.fillText(rankTierText.slice(0, 10), W / 2 + 48, 1006);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = goldInk;
      ctx.font = `700 38px ${fontStack}`;
      ctx.fillText(`创作者席位 · ${rankTierText}`, W / 2, 962);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `400 24px ${fontStack}`;
      ctx.fillText("具体数字已隐藏 · 仅展示徽章荣誉", W / 2, 1012);
    }
    ctx.restore();

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 29px ${fontStack}`;
    ctx.textAlign = "center";
    wrapText(ctx, `“${moodLine}”`, W - 210, 2).forEach((l, i) => ctx.fillText(l, W / 2, 1138 + i * 44));
    ctx.textAlign = "left";
  } else if (input.mode === "post_milestone") {
    const d = input.data;
    const goldInk = theme.isLight ? "#8A6A2F" : "#DFC181";
    const goldStroke = theme.isLight ? "rgba(138,106,47,0.34)" : "rgba(223,193,129,0.36)";
    const mLabel = postMetricLabel(d.metric);
    const thresholdText = formatMilestoneNumber(d.threshold);
    const badgeText = d.badgeLabel?.trim() || (hideNumbers ? `${mLabel}荣誉里程碑` : `${mLabel}破 ${thresholdText}`);
    const achievedLine = d.achievedDate ? `达成于 ${d.achievedDate}` : "作品里程碑战报";

    drawEditorialHeaderFooter(ctx, theme, W, H, "作品里程碑战报", achievedLine, d.nickname, fontStack, stickerImg, true, brandLogoImg);
    drawVerticalSeal(ctx, "战报", W - 112, 224, fontStack, goldInk);

    // Metric badge chip
    ctx.save();
    ctx.font = `700 28px ${fontStack}`;
    const chipW = Math.min(W - 220, ctx.measureText(badgeText).width + 58);
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, 92, 212, chipW, 56, 28);
    ctx.fill();
    ctx.strokeStyle = goldStroke;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = goldInk;
    ctx.fillText(badgeText, 121, 250);
    ctx.restore();

    // Post cover thumbnail frame (graceful Swiss matte fallback if missing / CORS blocked)
    const fx = 92;
    const fy = 296;
    const fw = W - 184;
    const fh = 416;
    ctx.save();
    drawRoundedRect(ctx, fx, fy, fw, fh, 24);
    ctx.fillStyle = theme.panelFill;
    ctx.fill();
    ctx.save();
    drawRoundedRect(ctx, fx, fy, fw, fh, 24);
    ctx.clip();
    if (postCoverImg && postCoverImg.naturalWidth > 0) {
      drawCoverRect(ctx, postCoverImg, fx, fy, fw, fh);
    } else {
      ctx.fillStyle = theme.isLight ? "rgba(30,36,48,0.06)" : "rgba(255,255,255,0.04)";
      ctx.fillRect(fx, fy, fw, fh);
      ctx.strokeStyle = goldStroke;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(fx + 28, fy + 28, fw - 56, fh - 56);
      ctx.fillStyle = goldInk;
      ctx.font = `700 96px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.fillText((d.postTitle || "黑卡").trim().slice(0, 1), fx + fw / 2, fy + fh / 2 + 22);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 22px ${fontStack}`;
      ctx.fillText("HEIKA ARCHIVE", fx + fw / 2, fy + fh / 2 + 80);
      ctx.textAlign = "left";
    }
    ctx.restore();
    drawRoundedRect(ctx, fx, fy, fw, fh, 24);
    ctx.strokeStyle = goldStroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Post title
    ctx.fillStyle = theme.ink;
    ctx.font = `700 44px ${fontStack}`;
    const titleLines = wrapText(ctx, `《${d.postTitle || "黑卡精选作品"}》`, W - 184, 2);
    titleLines.forEach((line, i) => ctx.fillText(line, 92, 782 + i * 62));

    // Metrics panel (privacy-aware)
    ctx.save();
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, 92, 916, W - 184, 162, 22);
    ctx.fill();
    ctx.strokeStyle = goldStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!hideNumbers) {
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 22px ${fontStack}`;
      ctx.fillText(`累计${mLabel}`, 142, 972);
      ctx.fillStyle = goldInk;
      ctx.font = `700 58px ${fontStack}`;
      ctx.fillText(d.metricCount.toLocaleString("zh-CN"), 142, 1038);

      ctx.strokeStyle = theme.panelStroke;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(W / 2, 950);
      ctx.lineTo(W / 2, 1044);
      ctx.stroke();

      const ratio = typeof d.aboveAvgRatio === "number" && Number.isFinite(d.aboveAvgRatio) && d.aboveAvgRatio > 0 ? d.aboveAvgRatio : null;
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `500 22px ${fontStack}`;
      ctx.fillText(ratio && ratio > 1 ? "表现对比" : "里程碑节点", W / 2 + 44, 972);
      ctx.fillStyle = theme.ink;
      ctx.font = `700 34px ${fontStack}`;
      const rightLabel = ratio && ratio > 1
        ? `超越个人均值 ${ratio.toFixed(ratio >= 10 ? 0 : 1)} 倍`
        : `${mLabel}破 ${thresholdText}`;
      ctx.fillText(rightLabel, W / 2 + 44, 1030);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = goldInk;
      ctx.font = `700 36px ${fontStack}`;
      ctx.fillText(`${mLabel}荣誉战报已达成`, W / 2, 986);
      ctx.fillStyle = theme.inkSoft;
      ctx.font = `400 24px ${fontStack}`;
      ctx.fillText("具体数字已隐藏 · 仅展示徽章荣誉", W / 2, 1036);
    }
    ctx.restore();

    ctx.fillStyle = theme.inkMuted;
    ctx.font = `400 28px ${fontStack}`;
    ctx.textAlign = "center";
    wrapText(ctx, `“${moodLine}”`, W - 210, 2).forEach((l, i) => ctx.fillText(l, W / 2, 1152 + i * 44));
    ctx.textAlign = "left";
  } else {
    const d = input.data;
    drawEditorialHeaderFooter(ctx, theme, W, H, "每日灵感签", d.dateLabel, d.nickname, fontStack, stickerImg, true, brandLogoImg);
    drawVerticalSeal(ctx, `签${d.signNumber}`, W - 112, 224, fontStack, theme.accent);

    drawTitleWithAccent(ctx, theme, fontStack, d.keyword, 92, 344, 136);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(92, 384, 112, 6);

    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, 92, 466, W - 184, 420, 28);
    ctx.fill();
    ctx.strokeStyle = theme.panelStroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = theme.ink;
    ctx.font = `500 44px ${fontStack}`;
    wrapText(ctx, `“${d.quote}”`, W - 270, 4).forEach((line, i) => {
      ctx.fillText(line, 136, 566 + i * 74);
    });

    ctx.fillStyle = theme.accent;
    ctx.font = `600 26px ${fontStack}`;
    ctx.fillText(`今日宜翻  # ${d.recommendedTag}`, 136, 840);

    // Action pill
    ctx.fillStyle = theme.chipFill;
    drawRoundedRect(ctx, 92, 956, W - 184, 108, 54);
    ctx.fill();
    ctx.strokeStyle = theme.chipStroke;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = theme.chipText;
    ctx.font = `600 30px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.fillText(d.action, W / 2, 1021);

    ctx.fillStyle = theme.inkSoft;
    ctx.font = `400 28px ${fontStack}`;
    ctx.fillText(moodLine, W / 2, 1168);
    ctx.textAlign = "left";
  }

  await drawAdaptivePosterQr(ctx, theme, W, H, fontStack);
  return canvas.toDataURL("image/png");
}

/** 3:4 Four-up Stamp & Blind-Box Magazine Collage Card (#9). */
export async function renderFourUpCollageDataUrl(opts: {
  themeId: PosterThemeId;
  fontStyle: PosterFontStyle;
  title: string;
  nickname: string;
  items: Array<{ label: string; image: string }>;
  quote: string;
  cornerStickerUrl?: string | null;
}): Promise<string> {
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建拼图画布");
  const theme = getPosterTheme(opts.themeId);
  const fontStack = getFontStack(opts.fontStyle);
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
  }
  ctx.fillStyle = theme.bgFallback;
  ctx.fillRect(0, 0, W, H);
  const [bgImg, stickerImg, brandLogoImg, ...tileImgs] = await Promise.all([
    loadImage(theme.image, theme.fallbackImage),
    opts.cornerStickerUrl ? loadImage(opts.cornerStickerUrl) : Promise.resolve(null),
    loadHeikaBrandLogo(),
    ...opts.items.slice(0, 4).map((it) => loadImage(it.image)),
  ]);
  if (bgImg) drawCoverImage(ctx, bgImg, W, H);
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  scrim.addColorStop(0, theme.scrimTop);
  scrim.addColorStop(0.5, theme.scrimMid);
  scrim.addColorStop(1, theme.scrimBot);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  drawEditorialHeaderFooter(ctx, theme, W, H, "四宫格集邮卡", "今日珍藏", opts.nickname, fontStack, stickerImg, true, brandLogoImg);
  drawTitleWithAccent(ctx, theme, fontStack, opts.title || "我的收藏四格", 92, 286, 68);

  const gap = 28;
  const boxW = (W - 184 - gap) / 2;
  const boxH = 382;
  opts.items.slice(0, 4).forEach((it, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 92 + col * (boxW + gap);
    const y = 368 + row * (boxH + gap);
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, x, y, boxW, boxH, 26);
    ctx.fill();
    ctx.strokeStyle = theme.panelStroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const img = tileImgs[idx];
    if (img) {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.2)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 10;
      ctx.drawImage(img, x + (boxW - 230) / 2, y + 40, 230, 230);
      ctx.restore();
    }
    ctx.fillStyle = theme.ink;
    ctx.font = `600 28px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.fillText(it.label.slice(0, 8), x + boxW / 2, y + 334);
    ctx.textAlign = "left";
  });

  ctx.fillStyle = theme.inkMuted;
  ctx.font = `500 30px ${fontStack}`;
  ctx.textAlign = "center";
  ctx.fillText(`“${opts.quote || "收集热爱，日子就会发光。"}”`, W / 2, 1244);
  ctx.textAlign = "left";
  await drawAdaptivePosterQr(ctx, theme, W, H, fontStack);
  return canvas.toDataURL("image/png");
}

/** Nine-up magazine collage poster (V6 feature #17) with scannable QR code. */
export async function renderNineUpCollageDataUrl(opts: {
  themeId: PosterThemeId;
  fontStyle: PosterFontStyle;
  title: string;
  nickname: string;
  items: Array<{ label: string; image: string }>;
  quote: string;
  cornerStickerUrl?: string | null;
}): Promise<string> {
  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建九宫格画布");
  const theme = getPosterTheme(opts.themeId);
  const fontStack = getFontStack(opts.fontStyle);
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
  }
  ctx.fillStyle = theme.bgFallback;
  ctx.fillRect(0, 0, W, H);
  const [bgImg, stickerImg, brandLogoImg, ...tileImgs] = await Promise.all([
    loadImage(theme.image, theme.fallbackImage),
    opts.cornerStickerUrl ? loadImage(opts.cornerStickerUrl) : Promise.resolve(null),
    loadHeikaBrandLogo(),
    ...opts.items.slice(0, 9).map((it) => loadImage(it.image)),
  ]);
  if (bgImg) drawCoverImage(ctx, bgImg, W, H);
  const scrim = ctx.createLinearGradient(0, 0, 0, H);
  scrim.addColorStop(0, theme.scrimTop);
  scrim.addColorStop(0.5, theme.scrimMid);
  scrim.addColorStop(1, theme.scrimBot);
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  drawEditorialHeaderFooter(ctx, theme, W, H, "九宫格画报", "年度珍藏", opts.nickname, fontStack, stickerImg, true, brandLogoImg);
  drawTitleWithAccent(ctx, theme, fontStack, opts.title || "我的九格珍藏", 92, 276, 62);

  const gap = 20;
  const boxW = (W - 184 - gap * 2) / 3;
  const boxH = 262;
  for (let idx = 0; idx < 9; idx += 1) {
    const it = opts.items[idx];
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 92 + col * (boxW + gap);
    const y = 342 + row * (boxH + gap);
    ctx.fillStyle = theme.panelFill;
    drawRoundedRect(ctx, x, y, boxW, boxH, 22);
    ctx.fill();
    ctx.strokeStyle = theme.panelStroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const img = tileImgs[idx];
    if (img) {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.18)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(img, x + (boxW - 166) / 2, y + 24, 166, 166);
      ctx.restore();
    }
    ctx.fillStyle = it ? theme.ink : theme.inkSoft;
    ctx.font = `600 22px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.fillText((it?.label || "待点亮").slice(0, 7), x + boxW / 2, y + 228);
    ctx.textAlign = "left";
  }

  ctx.fillStyle = theme.inkMuted;
  ctx.font = `500 28px ${fontStack}`;
  ctx.textAlign = "center";
  ctx.fillText(`“${opts.quote || "把每一枚心动，排列成诗。"}”`, W / 2, 1236);
  ctx.textAlign = "left";
  await drawAdaptivePosterQr(ctx, theme, W, H, fontStack);
  return canvas.toDataURL("image/png");
}
