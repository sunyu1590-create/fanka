export type StoryInsertSlot = "trending" | "latest" | "common";

export type AppEditorialStoryConfig = {
  key: string;
  enabled: boolean;
  kicker: string;
  title: string;
  subtitle: string;
  coverUrl: string;
  accent: string;
  insertAfter: StoryInsertSlot;
  autoMode: boolean;
  pinnedSlugs: string[];
  maxItems: number;
  startsAt: string | null;
  endsAt: string | null;
  categoryFilter: string | null;
};

export type AppSmartAlgoConfig = {
  weightVelocity: number;
  weightRating: number;
  weightFreshness: number;
  weightFeatured: number;
  acquiredPenalty: number;
  dedupAcrossModules: boolean;
  suppressedSlugs: string[];
};

export type AppHotPushConfig = {
  enabled: boolean;
  minAcquisitions: number;
  minRating: number;
  cooldownDays: number;
  audience: "all" | "category_subscribers";
  requireVerifiedSafety: boolean;
};

export type AppEditorialConfig = {
  stories: AppEditorialStoryConfig[];
  algo: AppSmartAlgoConfig;
  hotPush: AppHotPushConfig;
};

export type AppStoryMetricItem = {
  impressions: number;
  clicks: number;
  acquires: number;
  ctr: number;
  convRate: number;
};

export type AppHotPushRecord = {
  pushId: string;
  noticeId: string | null;
  appId: string;
  appSlug: string;
  appName: string;
  title: string;
  audience: "all" | "category_subscribers";
  recipients: number;
  opens: number;
  pushedAt: string;
  mode: "auto" | "manual";
};

export type AppEditorialMetrics = {
  stories: Record<string, AppStoryMetricItem>;
  push: {
    sentCount: number;
    totalRecipients: number;
    openCount: number;
    openRate: number;
    lastPushedAt: string | null;
  };
};

export const DEFAULT_EDITORIAL_STORIES: AppEditorialStoryConfig[] = [
  {
    key: "weekly_picks",
    enabled: true,
    kicker: "本周推荐",
    title: "本周值得装进设备的独立佳作",
    subtitle: "结合获取增速、评分口碑与安全核验综合精选，点击查看完整清单",
    coverUrl: "",
    accent: "#8E96A4",
    insertAfter: "trending",
    autoMode: true,
    pinnedSlugs: [],
    maxItems: 8,
    startsAt: null,
    endsAt: null,
    categoryFilter: null,
  },
  {
    key: "indie_spotlight",
    enabled: true,
    kicker: "编辑企划",
    title: "小团队打磨的高口碑效率工具",
    subtitle: "轻巧克制、即开即用，把时间留给真正重要的创作与思考",
    coverUrl: "",
    accent: "#8FA89B",
    insertAfter: "latest",
    autoMode: true,
    pinnedSlugs: [],
    maxItems: 8,
    startsAt: null,
    endsAt: null,
    categoryFilter: null,
  },
];

export const DEFAULT_EDITORIAL_CONFIG: AppEditorialConfig = {
  stories: DEFAULT_EDITORIAL_STORIES,
  algo: {
    weightVelocity: 3.2,
    weightRating: 2.0,
    weightFreshness: 1.6,
    weightFeatured: 2.5,
    acquiredPenalty: 0.35,
    dedupAcrossModules: true,
    suppressedSlugs: [],
  },
  hotPush: {
    enabled: false,
    minAcquisitions: 5,
    minRating: 4.0,
    cooldownDays: 7,
    audience: "all",
    requireVerifiedSafety: true,
  },
};

const VALID_HEX = /^#[0-9a-fA-F]{6}$/;

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanSlugList(raw: unknown, max = 40): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\s,，;；]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const slug = String(item || "").trim().toLowerCase().slice(0, 80);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= max) break;
  }
  return out;
}

function cleanIsoOrNull(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const s = String(raw).trim();
  const ts = Date.parse(s);
  return Number.isFinite(ts) ? new Date(ts).toISOString() : null;
}

export function normalizeStoryConfig(raw: unknown, fallback: AppEditorialStoryConfig): AppEditorialStoryConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawSlot = String(obj.insertAfter || fallback.insertAfter);
  const insertAfter: StoryInsertSlot =
    rawSlot === "common" || rawSlot === "latest" || rawSlot === "trending" ? rawSlot : fallback.insertAfter;
  const accentRaw = String(obj.accent || fallback.accent).trim();
  const coverUrlRaw = String(obj.coverUrl ?? fallback.coverUrl).trim().slice(0, 500);
  const safeCover =
    !coverUrlRaw || coverUrlRaw.startsWith("/") || /^https?:\/\//i.test(coverUrlRaw) ? coverUrlRaw : "";
  const catRaw = obj.categoryFilter === null || obj.categoryFilter === undefined ? "" : String(obj.categoryFilter).trim();
  return {
    key: String(obj.key || fallback.key).trim().replace(/[^a-z0-9_-]/gi, "").slice(0, 32) || fallback.key,
    enabled: obj.enabled === undefined ? fallback.enabled : Boolean(obj.enabled),
    kicker: String(obj.kicker ?? fallback.kicker).trim().slice(0, 18) || fallback.kicker,
    title: String(obj.title ?? fallback.title).trim().slice(0, 48) || fallback.title,
    subtitle: String(obj.subtitle ?? fallback.subtitle).trim().slice(0, 120),
    coverUrl: safeCover,
    accent: VALID_HEX.test(accentRaw) ? accentRaw.toUpperCase() : fallback.accent,
    insertAfter,
    autoMode: obj.autoMode === undefined ? fallback.autoMode : Boolean(obj.autoMode),
    pinnedSlugs: cleanSlugList(obj.pinnedSlugs ?? fallback.pinnedSlugs, 20),
    maxItems: Math.round(clampNum(obj.maxItems, 2, 20, fallback.maxItems)),
    startsAt: cleanIsoOrNull(obj.startsAt),
    endsAt: cleanIsoOrNull(obj.endsAt),
    categoryFilter: catRaw && catRaw !== "all" ? catRaw.slice(0, 40) : null,
  };
}

export function normalizeEditorialConfig(raw: unknown): AppEditorialConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_EDITORIAL_CONFIG;
  const obj = raw as Record<string, unknown>;
  const rawStories = Array.isArray(obj.stories) ? obj.stories : [];
  const stories: AppEditorialStoryConfig[] = DEFAULT_EDITORIAL_STORIES.map((def, idx) => {
    const match =
      rawStories.find((s) => s && typeof s === "object" && String((s as Record<string, unknown>).key || "") === def.key) ||
      rawStories[idx];
    return normalizeStoryConfig(match, def);
  });

  const algoRaw = obj.algo && typeof obj.algo === "object" ? (obj.algo as Record<string, unknown>) : {};
  const defAlgo = DEFAULT_EDITORIAL_CONFIG.algo;
  const algo: AppSmartAlgoConfig = {
    weightVelocity: Number(clampNum(algoRaw.weightVelocity, 0, 10, defAlgo.weightVelocity).toFixed(2)),
    weightRating: Number(clampNum(algoRaw.weightRating, 0, 10, defAlgo.weightRating).toFixed(2)),
    weightFreshness: Number(clampNum(algoRaw.weightFreshness, 0, 10, defAlgo.weightFreshness).toFixed(2)),
    weightFeatured: Number(clampNum(algoRaw.weightFeatured, 0, 10, defAlgo.weightFeatured).toFixed(2)),
    acquiredPenalty: Number(clampNum(algoRaw.acquiredPenalty, 0, 1, defAlgo.acquiredPenalty).toFixed(2)),
    dedupAcrossModules: algoRaw.dedupAcrossModules === undefined ? defAlgo.dedupAcrossModules : Boolean(algoRaw.dedupAcrossModules),
    suppressedSlugs: cleanSlugList(algoRaw.suppressedSlugs ?? defAlgo.suppressedSlugs, 60),
  };

  const pushRaw = obj.hotPush && typeof obj.hotPush === "object" ? (obj.hotPush as Record<string, unknown>) : {};
  const defPush = DEFAULT_EDITORIAL_CONFIG.hotPush;
  const hotPush: AppHotPushConfig = {
    enabled: pushRaw.enabled === undefined ? defPush.enabled : Boolean(pushRaw.enabled),
    minAcquisitions: Math.round(clampNum(pushRaw.minAcquisitions, 1, 10000, defPush.minAcquisitions)),
    minRating: Number(clampNum(pushRaw.minRating, 0, 5, defPush.minRating).toFixed(1)),
    cooldownDays: Math.round(clampNum(pushRaw.cooldownDays, 1, 90, defPush.cooldownDays)),
    audience: pushRaw.audience === "category_subscribers" ? "category_subscribers" : "all",
    requireVerifiedSafety: pushRaw.requireVerifiedSafety === undefined ? defPush.requireVerifiedSafety : Boolean(pushRaw.requireVerifiedSafety),
  };

  return { stories, algo, hotPush };
}

export function normalizePushHistory(raw: unknown): AppHotPushRecord[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items)
    ? (raw as { items: unknown[] }).items
    : [];
  return list
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object" && (r as Record<string, unknown>).pushId))
    .slice(0, 60)
    .map((r) => ({
      pushId: String(r.pushId),
      noticeId: r.noticeId ? String(r.noticeId) : null,
      appId: String(r.appId || ""),
      appSlug: String(r.appSlug || ""),
      appName: String(r.appName || ""),
      title: String(r.title || ""),
      audience: r.audience === "category_subscribers" ? "category_subscribers" : "all",
      recipients: Math.max(0, Math.floor(Number(r.recipients || 0))),
      opens: Math.max(0, Math.floor(Number(r.opens || 0))),
      pushedAt: String(r.pushedAt || new Date().toISOString()),
      mode: r.mode === "auto" ? "auto" : "manual",
    }));
}

export function formatCategorySpotlightTitle(categorySlug: string, categoryName?: string | null): {
  title: string;
  subtitle: string;
  isCategoryView: boolean;
} {
  if (!categorySlug || categorySlug === "all") {
    return { title: "本周精选", subtitle: "编辑推荐", isCategoryView: false };
  }
  const cleanName = (categoryName || categorySlug).trim();
  const short = cleanName
    .replace(/项目$/, "")
    .replace(/应用$/, "")
    .replace(/工具$/, "")
    .trim();
  const prefix = short.length > 0 && short.length <= 6 ? short : cleanName.slice(0, 6);
  return {
    title: `${prefix}精选`,
    subtitle: `${cleanName} · 智能排序`,
    isCategoryView: true,
  };
}
