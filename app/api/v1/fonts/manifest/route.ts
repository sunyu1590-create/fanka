import { lstat, readFile, realpath, stat } from "node:fs/promises";
import { sep } from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const FONTS_ROOT = "/srv/dl/fonts";
const SHA256_RE = /^[0-9a-f]{64}$/i;

interface FontCatalogEntry {
  id: string;
  name: string;
  category: string;
  tag: string;
  recommendedScope: "all" | "title";
  fileName: string;
  repoUrl: string;
  previewText: string;
  description: string;
}

const FONT_CATALOG: readonly FontCatalogEntry[] = [
  {
    id: "lxgw_wenkai",
    name: "霞鹜文楷",
    category: "楷体",
    tag: "全能阅读",
    recommendedScope: "all",
    fileName: "LXGWWenKai-Regular.ttf",
    repoUrl: "https://github.com/lxgw/LxgwWenKai",
    previewText: "笔锋温润如玉，适合长文阅读",
    description: "融合楷体与仿宋韵味，字面清晰匀称，兼顾标题质感与正文舒适度。",
  },
  {
    id: "zhuque_fangsong",
    name: "朱雀仿宋",
    category: "宋体",
    tag: "民国活字",
    recommendedScope: "all",
    fileName: "ZhuqueFangsong-Regular.ttf",
    repoUrl: "https://github.com/TrionesType/zhuque",
    previewText: "民国活字风韵，纸墨余香悠然",
    description: "致敬经典活字印刷美学，笔触细腻挺拔，营造沉静的书卷阅读氛围。",
  },
  {
    id: "zhi_mang_xing",
    name: "钟齐志莽行书",
    category: "连笔体",
    tag: "潇洒行草",
    recommendedScope: "title",
    fileName: "ZhiMangXing-Regular.ttf",
    repoUrl: "https://github.com/google/fonts",
    previewText: "一笔挥就江湖，意境潇洒肆意",
    description: "笔势流畅飘逸、连笔自然灵动，适合封面标题、金句与个性化展示。",
  },
  {
    id: "ma_shan_zheng",
    name: "马善政楷书",
    category: "书法体",
    tag: "刚劲毛笔",
    recommendedScope: "title",
    fileName: "MaShanZheng-Regular.ttf",
    repoUrl: "https://github.com/google/fonts",
    previewText: "铁画银钩落纸，气势浑厚刚劲",
    description: "毛笔笔锋力道饱满，结构稳重张扬，用于卡片主标题极具视觉张力。",
  },
  {
    id: "smiley_sans",
    name: "得意黑",
    category: "艺术体",
    tag: "潮酷斜体",
    recommendedScope: "title",
    fileName: "SmileySans-Oblique.ttf",
    repoUrl: "https://github.com/atelier-anchor/smiley-sans",
    previewText: "先锋几何斜体，街头潮酷表达",
    description: "兼具人文手写感与现代几何张力的美术斜体，年轻鲜明、辨识度极高。",
  },
  {
    id: "yozai",
    name: "悠哉字体",
    category: "手写体",
    tag: "钢笔手账",
    recommendedScope: "all",
    fileName: "Yozai-Regular.ttf",
    repoUrl: "https://github.com/lxgw/yozai-font",
    previewText: "午后手账随笔，轻松记录日常",
    description: "自然亲切的钢笔手写风格，字形舒展放松，适合日常笔记与随心阅读。",
  },
];

async function resolveSafeFontPath(fileName: string): Promise<{ path: string; size: number } | null> {
  if (!fileName || fileName.includes("/") || fileName.includes("\\") || fileName.includes("\0")) {
    return null;
  }
  const candidate = `${FONTS_ROOT}/${fileName}`;
  try {
    const linkInfo = await lstat(candidate);
    if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) return null;

    const [rootReal, targetReal] = await Promise.all([realpath(FONTS_ROOT), realpath(candidate)]);
    const rootPrefix = rootReal.endsWith(sep) ? rootReal : `${rootReal}${sep}`;
    if (!targetReal.startsWith(rootPrefix)) return null;

    const targetInfo = await stat(targetReal);
    if (!targetInfo.isFile()) return null;
    return { path: targetReal, size: targetInfo.size };
  } catch {
    return null;
  }
}

async function loadSha256Map(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const resolved = await resolveSafeFontPath("manifest.json");
  if (!resolved) return map;

  try {
    const raw = await readFile(resolved.path, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const addEntry = (key: unknown, value: unknown) => {
      if (typeof key !== "string") return;
      const hash =
        typeof value === "string"
          ? value
          : value && typeof value === "object" && typeof (value as { sha256?: unknown }).sha256 === "string"
            ? String((value as { sha256: string }).sha256)
            : "";
      if (SHA256_RE.test(hash)) map.set(key, hash.toLowerCase());
    };

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        if (typeof rec.fileName === "string") addEntry(rec.fileName, rec.sha256);
        if (typeof rec.id === "string") addEntry(rec.id, rec.sha256);
      }
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.fonts)) {
        for (const item of obj.fonts) {
          if (!item || typeof item !== "object") continue;
          const rec = item as Record<string, unknown>;
          if (typeof rec.fileName === "string") addEntry(rec.fileName, rec.sha256);
          if (typeof rec.id === "string") addEntry(rec.id, rec.sha256);
        }
      } else {
        for (const [k, v] of Object.entries(obj)) {
          addEntry(k, v);
        }
      }
    }
  } catch {
    // Ignore malformed optional manifest.json safely.
  }
  return map;
}

export async function GET() {
  const sha256Map = await loadSha256Map();
  const fonts = await Promise.all(
    FONT_CATALOG.map(async (entry) => {
      const info = await resolveSafeFontPath(entry.fileName);
      const available = info !== null;
      const sha256 = sha256Map.get(entry.fileName) ?? sha256Map.get(entry.id) ?? null;
      return {
        id: entry.id,
        name: entry.name,
        category: entry.category,
        tag: entry.tag,
        recommendedScope: entry.recommendedScope,
        fileName: entry.fileName,
        repoUrl: entry.repoUrl,
        license: "SIL OFL 1.1",
        previewText: entry.previewText,
        description: entry.description,
        available,
        status: available ? "available" : "reserved",
        sizeBytes: available ? info.size : null,
        url: available ? `/dl/fonts/${entry.fileName}` : null,
        downloadUrl: available ? `/api/v1/fonts/file/${entry.id}` : null,
        sha256,
      };
    }),
  );

  const availableCount = fonts.filter((f) => f.available).length;
  return NextResponse.json(
    {
      data: {
        fonts,
        total: fonts.length,
        availableCount,
        updatedAt: new Date().toISOString(),
      },
    },
    {
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
