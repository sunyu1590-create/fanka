import sharp from "sharp";
import { adminClient } from "@/lib/server/admin-client";
import { POST_IMAGE_BUCKET } from "@/lib/media-path";
import { upsertMediaAsset, sha256Hex } from "@/lib/server/media-assets";

type AdminDb = ReturnType<typeof adminClient>;

export type AppCardComposerInput = {
  repo: string;
  name: string;
  tagline: string;
  license?: string;
  versionName?: string;
  stars?: number;
  forks?: number;
  language?: string;
  features?: string[];
};

function escXml(str: string): string {
  return String(str || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function charWidthUnits(ch: string): number {
  const code = ch.codePointAt(0) || 0;
  if (code >= 0x2e80 && code <= 0x9fff) return 1.9;
  if (code >= 0xf900 && code <= 0xfaff) return 1.9;
  if (code >= 0xff00 && code <= 0xffef) return 1.9;
  if (code >= 0x3000 && code <= 0x303f) return 1.9;
  if (code >= 0xac00 && code <= 0xd7af) return 1.9;
  if (/[A-ZWM]/.test(ch)) return 1.25;
  if (/[iltjf.,:;!'|()\[\]]/.test(ch)) return 0.55;
  return 0.95;
}

function wrapTextByUnits(raw: string, maxUnitsPerLine: number, maxLines: number): string[] {
  const cleaned = String(raw || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const lines: string[] = [];
  let cur = "";
  let curUnits = 0;

  const chars = Array.from(cleaned);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const w = charWidthUnits(ch);
    if (curUnits + w > maxUnitsPerLine && cur.length > 0) {
      if (lines.length === maxLines - 1) {
        let trimmed = cur;
        while (trimmed.length > 1 && Array.from(trimmed).reduce((s, c) => s + charWidthUnits(c), 0) > maxUnitsPerLine - 1.5) {
          trimmed = Array.from(trimmed).slice(0, -1).join("");
        }
        lines.push(`${trimmed.trimEnd()}…`);
        return lines;
      }
      // 尽量在英文空格处断行
      const lastSpace = cur.lastIndexOf(" ");
      if (lastSpace > cur.length * 0.55 && ch !== " ") {
        lines.push(cur.slice(0, lastSpace).trimEnd());
        cur = cur.slice(lastSpace + 1) + ch;
        curUnits = Array.from(cur).reduce((s, c) => s + charWidthUnits(c), 0);
      } else {
        lines.push(cur.trimEnd());
        cur = ch === " " ? "" : ch;
        curUnits = ch === " " ? 0 : w;
      }
    } else {
      cur += ch;
      curUnits += w;
    }
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines.slice(0, maxLines);
}

function formatCompactCount(n: number | undefined): string {
  const v = Number(n || 0);
  if (!Number.isFinite(v) || v <= 0) return "";
  if (v >= 10000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(v);
}

export function composeAppCoverSvg(input: AppCardComposerInput): string {
  const name = (input.name || input.repo.split("/")[1] || "应用").trim();
  const tagline = (input.tagline || "开源项目 · 精简实用").trim();
  const repoPath = (input.repo || name).trim().slice(0, 40);
  const monogram = (name.replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g, "")[0] || "H").toUpperCase();

  const eyebrowParts: string[] = [];
  if (input.license) eyebrowParts.push(`开源 · ${input.license}`);
  else eyebrowParts.push("开源项目");
  if (input.versionName) eyebrowParts.push(`v${input.versionName.replace(/^v/i, "")}`);
  const eyebrowText = eyebrowParts.join("  ·  ").slice(0, 32);

  const nameUnits = Array.from(name).reduce((s, c) => s + charWidthUnits(c), 0);
  const titleFontSize = nameUnits > 22 ? 46 : nameUnits > 15 ? 54 : 64;
  const titleMaxUnits = titleFontSize === 46 ? 31 : titleFontSize === 54 ? 26 : 22;
  const titleLines = wrapTextByUnits(name, titleMaxUnits, 2);
  const titleLineHeight = Math.round(titleFontSize * 1.24);

  const subtitleLines = wrapTextByUnits(tagline, 42, 2);
  const subtitleStartY = 232 + titleLines.length * titleLineHeight + 28;

  const stats: { label: string; value: string }[] = [];
  const starStr = formatCompactCount(input.stars);
  if (starStr) stats.push({ label: "STARS", value: starStr });
  const forkStr = formatCompactCount(input.forks);
  if (forkStr) stats.push({ label: "FORKS", value: forkStr });
  if (input.language) stats.push({ label: "LANGUAGE", value: input.language.slice(0, 14) });
  if (input.versionName) stats.push({ label: "RELEASE", value: `v${input.versionName.replace(/^v/i, "").slice(0, 10)}` });
  if (stats.length === 0) stats.push({ label: "SOURCE", value: "GitHub" });

  const featurePool = (input.features || [])
    .map((f) => String(f || "").replace(/\s+/g, " ").trim())
    .filter((f) => f.length >= 3)
    .slice(0, 3);
  const panelFeatures = featurePool.length > 0
    ? featurePool
    : [
        "已同步 GitHub 仓库基础信息",
        "支持 Markdown 详情与亮点展示",
        "点击预览核对后即可提交审核",
      ];

  const statsSvg = stats
    .slice(0, 4)
    .map((s, idx) => {
      const x = 92 + idx * 176;
      return `
        <text x="${x}" y="726" fill="#7D8698" font-size="14" font-weight="600" letter-spacing="1.4" font-family="Noto Sans Mono CJK SC, Noto Sans CJK SC, sans-serif">${escXml(s.label)}</text>
        <text x="${x}" y="766" fill="#F2F4F8" font-size="30" font-weight="700" font-family="Noto Sans Mono CJK SC, Noto Sans CJK SC, sans-serif">${escXml(s.value)}</text>
      `;
    })
    .join("");

  const eyebrowWidth = Math.min(460, Math.max(150, Math.round(Array.from(eyebrowText).reduce((s, c) => s + charWidthUnits(c), 0) * 11.2 + 44)));

  const featuresSvg = panelFeatures
    .map((feat, idx) => {
      const lines = wrapTextByUnits(feat, 24, 2);
      const baseY = 368 + idx * 124;
      const lineSvg = lines
        .map(
          (ln, li) =>
            `<text x="1086" y="${baseY + li * 34}" fill="#E6EBF2" font-size="22" font-weight="500" font-family="Noto Sans CJK SC, sans-serif">${escXml(ln)}</text>`,
        )
        .join("");
      return `
        <circle cx="1058" cy="${baseY - 8}" r="5.5" fill="#D4AF37" fill-opacity="0.9"/>
        ${lineSvg}
        ${idx < panelFeatures.length - 1 ? `<line x1="1052" y1="${baseY + 74}" x2="1456" y2="${baseY + 74}" stroke="#FFFFFF" stroke-opacity="0.06" stroke-width="1"/>` : ""}
      `;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090B0F"/>
      <stop offset="55%" stop-color="#0E1219"/>
      <stop offset="100%" stop-color="#131823"/>
    </linearGradient>
    <radialGradient id="glowGold" cx="84%" cy="18%" r="48%">
      <stop offset="0%" stop-color="#D4AF37" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#D4AF37" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowSlate" cx="12%" cy="88%" r="46%">
      <stop offset="0%" stop-color="#5B8DEF" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#5B8DEF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cardFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1A202D" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#11151E" stop-opacity="0.92"/>
    </linearGradient>
    <linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#D4AF37" stop-opacity="0.0"/>
      <stop offset="35%" stop-color="#D4AF37" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#5B8DEF" stop-opacity="0.22"/>
    </linearGradient>
  </defs>

  <rect width="1600" height="900" fill="url(#bg)"/>
  <rect width="1600" height="900" fill="url(#glowGold)"/>
  <rect width="1600" height="900" fill="url(#glowSlate)"/>

  <!-- 极淡网格纹理 -->
  <g stroke="#FFFFFF" stroke-opacity="0.025" stroke-width="1">
    <line x1="92" y1="0" x2="92" y2="900"/>
    <line x1="1508" y1="0" x2="1508" y2="900"/>
    <line x1="0" y1="88" x2="1600" y2="88"/>
    <line x1="0" y1="812" x2="1600" y2="812"/>
  </g>

  <!-- 左侧眉标胶囊 -->
  <rect x="92" y="128" width="${eyebrowWidth}" height="44" rx="22" fill="#D4AF37" fill-opacity="0.11" stroke="#D4AF37" stroke-opacity="0.32" stroke-width="1"/>
  <text x="118" y="157" fill="#E6C96E" font-size="18" font-weight="600" font-family="Noto Sans CJK SC, sans-serif">${escXml(eyebrowText)}</text>

  <!-- 左侧主标题 -->
  ${titleLines
    .map(
      (ln, idx) =>
        `<text x="92" y="${250 + idx * titleLineHeight}" fill="#F6F8FB" font-size="${titleFontSize}" font-weight="700" font-family="Noto Sans CJK SC, sans-serif">${escXml(ln)}</text>`,
    )
    .join("")}

  <!-- 左侧副标题 -->
  ${subtitleLines
    .map(
      (ln, idx) =>
        `<text x="92" y="${subtitleStartY + idx * 42}" fill="#9BA4B5" font-size="26" font-weight="400" font-family="Noto Sans CJK SC, sans-serif">${escXml(ln)}</text>`,
    )
    .join("")}

  <!-- 左侧底部数据行 -->
  <line x1="92" y1="684" x2="920" y2="684" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="1"/>
  ${statsSvg}

  <!-- 右侧磨砂玻璃卡片 -->
  <rect x="1008" y="128" width="500" height="644" rx="28" fill="url(#cardFill)" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1.5"/>

  <!-- 面板顶部栏 -->
  <circle cx="1052" cy="176" r="6" fill="#FFFFFF" fill-opacity="0.22"/>
  <circle cx="1074" cy="176" r="6" fill="#FFFFFF" fill-opacity="0.14"/>
  <circle cx="1096" cy="176" r="6" fill="#FFFFFF" fill-opacity="0.08"/>
  <line x1="1008" y1="216" x2="1508" y2="216" stroke="#FFFFFF" stroke-opacity="0.08" stroke-width="1"/>

  <!-- 几何首字母徽标（不抓 GitHub 头像） -->
  <rect x="1048" y="246" width="56" height="56" rx="16" fill="#D4AF37" fill-opacity="0.14" stroke="#D4AF37" stroke-opacity="0.34" stroke-width="1"/>
  <text x="1076" y="285" text-anchor="middle" fill="#E6C96E" font-size="28" font-weight="700" font-family="Noto Sans CJK SC, sans-serif">${escXml(monogram)}</text>
  <text x="1122" y="269" fill="#F2F4F8" font-size="20" font-weight="600" font-family="Noto Sans CJK SC, sans-serif">核心亮点</text>
  <text x="1122" y="295" fill="#7D8698" font-size="15" font-weight="400" font-family="Noto Sans Mono CJK SC, Noto Sans CJK SC, sans-serif">${escXml(repoPath)}</text>

  <!-- 右侧 3 条亮点 -->
  ${featuresSvg}

  <!-- 底部光带 -->
  <rect x="0" y="895" width="1600" height="5" fill="url(#accentLine)"/>
</svg>`;
}

export async function renderAndUploadAppInfoCard(
  admin: AdminDb,
  userId: string,
  input: AppCardComposerInput,
): Promise<string | null> {
  try {
    const svg = composeAppCoverSvg(input);
    const webpBuf = await sharp(Buffer.from(svg, "utf8"))
      .resize(1600, 900)
      .webp({ quality: 86 })
      .toBuffer();
    if (!webpBuf.length || webpBuf.length > 4 * 1024 * 1024) return null;
    const uploadId = crypto.randomUUID();
    const path = `${userId}/${uploadId}.webp`;
    const { error } = await admin.storage.from(POST_IMAGE_BUCKET).upload(path, webpBuf, {
      contentType: "image/webp",
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) return null;
    await upsertMediaAsset(admin, {
      userId,
      uploadId,
      storagePath: path,
      thumbnailPath: null,
      retinaPath: null,
      width: 1600,
      height: 900,
      byteSize: webpBuf.length,
      mimeType: "image/webp",
      checksum: sha256Hex(webpBuf),
      clientType: "apps-card",
    }).catch(() => undefined);
    return `/api/v1/media?path=${encodeURIComponent(path)}&redirect=1`;
  } catch {
    return null;
  }
}
