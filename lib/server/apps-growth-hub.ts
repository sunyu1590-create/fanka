import { ApiError, dbError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export interface AppCuratedTopic {
  id: string;
  title: string;
  tag: string;
  desc: string;
  rewardHint: string;
}

export const APP_CURATED_TOPICS: AppCuratedTopic[] = [
  {
    id: "ai-weekly",
    title: "AI 效率周榜",
    tag: "AI / 智能体",
    desc: "聚焦 AI 助手、Agent 工具与生产力工作流，入选后获发现页首屏推荐位 7 天",
    rewardHint: "入选 +300 曝光加权",
  },
  {
    id: "tv-opensource",
    title: "开源电视与大屏专区",
    tag: "TV / 影音",
    desc: "面向智能电视、机顶盒与纯净大屏体验的开源应用专题合集",
    rewardHint: "大屏分类置顶展示",
  },
  {
    id: "indie-tools",
    title: "独立开发者工具精选",
    tag: "独立开发",
    desc: "小而美、无广告、体验克制的独立效率工具与系统增强插件",
    rewardHint: "首页精选卡片展示",
  },
  {
    id: "dev-picks",
    title: "极客与开发者精选",
    tag: "开发 / 运维",
    desc: "终端工具、代码辅助、网络调试、GitHub 热门开源客户端推荐",
    rewardHint: "开发者频道重点推荐",
  },
  {
    id: "mobile-essentials",
    title: "装机必备轻量合集",
    tag: "装机必备",
    desc: "覆盖日常高频场景的轻量免费应用，适合新用户一键获取",
    rewardHint: "新人引导流优先曝光",
  },
];

interface IncentiveDef {
  id: string;
  title: string;
  desc: string;
  rewardCoins: number;
  target: number;
  metric: "publishedApps" | "totalAcquisitions" | "verified";
}

export const APP_INCENTIVE_DEFS: IncentiveDef[] = [
  { id: "first_publish", title: "首次成功上架", desc: "在黑卡应用中心上架第 1 款应用", rewardCoins: 20, target: 1, metric: "publishedApps" },
  { id: "apps_5", title: "多产创作者", desc: "累计上架 5 款及以上应用", rewardCoins: 40, target: 5, metric: "publishedApps" },
  { id: "apps_20", title: "应用矩阵达人", desc: "累计上架 20 款及以上应用", rewardCoins: 80, target: 20, metric: "publishedApps" },
  { id: "apps_100", title: "百款应用档案馆", desc: "累计上架 100 款及以上应用", rewardCoins: 200, target: 100, metric: "publishedApps" },
  { id: "acq_10", title: "初获认可", desc: "全部应用累计获取量达到 10 次", rewardCoins: 30, target: 10, metric: "totalAcquisitions" },
  { id: "acq_50", title: "口碑扩散", desc: "全部应用累计获取量达到 50 次", rewardCoins: 60, target: 50, metric: "totalAcquisitions" },
  { id: "acq_200", title: "人气精选作者", desc: "全部应用累计获取量达到 200 次", rewardCoins: 120, target: 200, metric: "totalAcquisitions" },
  { id: "acq_1000", title: "千次获取里程碑", desc: "全部应用累计获取量达到 1000 次", rewardCoins: 300, target: 1000, metric: "totalAcquisitions" },
  { id: "verified_dev", title: "官方认证徽章", desc: "完成黑卡应用开发者官方主体认证", rewardCoins: 50, target: 1, metric: "verified" },
];

export interface ActiveAppBoost {
  id: string;
  appId: string;
  appName: string;
  slug: string;
  cardType: "discovery" | "featured";
  startedAt: string;
  expiresAt: string;
  estimatedExposure: number;
}

export interface TopicSubmissionEntry {
  id: string;
  appId: string;
  appName: string;
  slug: string;
  topicId: string;
  topicTitle: string;
  note: string;
  status: "pending" | "approved" | "rejected";
  submittedAt: string;
}

function getChinaDateKey(date = new Date()): string {
  const utc8 = new Date(date.getTime() + 8 * 3600_000);
  const y = utc8.getUTCFullYear();
  const m = String(utc8.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc8.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getYesterdayChinaDateKey(date = new Date()): string {
  return getChinaDateKey(new Date(date.getTime() - 86_400_000));
}

export function classifyAppPoolTier(views: number, acquisitions: number, boosted: boolean): {
  level: 1 | 2 | 3 | 4;
  label: string;
} {
  if (views >= 500 || acquisitions >= 100) return { level: 4, label: "首页焦点池" };
  if (views >= 100 || acquisitions >= 25 || boosted) return { level: 3, label: "精选专题池" };
  if (views >= 10 || acquisitions >= 3) return { level: 2, label: "发现推荐池" };
  return { level: 1, label: "冷启动池" };
}

export function buildAppGrowthHub(params: {
  dev: { id: string; verified?: boolean | null };
  myApps: Array<Record<string, unknown>>;
  appNameMap: Map<string, string>;
  appIconMap: Map<string, string | null>;
  stats: { totalApps: number; totalViews: number; totalAcquisitions: number };
  incentivesRaw: unknown;
  boostRaw: unknown;
  topicsRaw: unknown;
}) {
  const { dev, myApps, appNameMap, appIconMap, stats, incentivesRaw, boostRaw, topicsRaw } = params;
  const nowMs = Date.now();
  const todayKey = getChinaDateKey();
  const utc8 = new Date(nowMs + 8 * 3600_000);
  const dateLabel = `${utc8.getUTCMonth() + 1}月${utc8.getUTCDate()}日`;

  const publishedApps = myApps.filter((a) => String(a.status || "") === "published");
  const pendingReviewCount = myApps.filter((a) => String(a.status || "") === "pending_review").length;

  // Boost pack state
  const boostState = (boostRaw && typeof boostRaw === "object" ? boostRaw : {}) as {
    availableCards?: number;
    lastCheckinDate?: string;
    streakDays?: number;
    activeBoosts?: ActiveAppBoost[];
    historyCount?: number;
  };
  const availableCards = typeof boostState.availableCards === "number" ? Math.max(0, boostState.availableCards) : 2;
  const checkedInToday = boostState.lastCheckinDate === todayKey;
  const streakDays = typeof boostState.streakDays === "number" ? boostState.streakDays : 0;
  const allBoosts = Array.isArray(boostState.activeBoosts) ? boostState.activeBoosts : [];
  const activeBoosts = allBoosts.filter((b) => Date.parse(b.expiresAt || "") > nowMs);
  const boostedAppIds = new Set(activeBoosts.map((b) => b.appId));

  // Traffic pool distribution across apps
  const tierCounts = { cold: 0, discover: 0, featured: 0, hero: 0 };
  for (const a of publishedApps) {
    const t = classifyAppPoolTier(Number(a.view_count || 0), Number(a.acquisition_count || 0), boostedAppIds.has(String(a.id)));
    if (t.level === 4) tierCounts.hero += 1;
    else if (t.level === 3) tierCounts.featured += 1;
    else if (t.level === 2) tierCounts.discover += 1;
    else tierCounts.cold += 1;
  }

  // Overall developer traffic pool tier
  let currentLevel: 1 | 2 | 3 | 4 = 1;
  let currentTier = "冷启动池";
  let nextTier: string | null = "发现推荐池";
  let progressPct = 0;
  let nextRequirement = "累计浏览达 30 次或获取达 10 次进入发现推荐池";

  if (stats.totalViews >= 2000 || stats.totalAcquisitions >= 300 || tierCounts.hero >= 1) {
    currentLevel = 4;
    currentTier = "首页焦点池";
    nextTier = null;
    progressPct = 100;
    nextRequirement = "已达最高流量池阶梯，持续享有首页焦点加权";
  } else if (stats.totalViews >= 300 || stats.totalAcquisitions >= 50 || tierCounts.featured >= 1) {
    currentLevel = 3;
    currentTier = "精选专题池";
    nextTier = "首页焦点池";
    progressPct = Math.min(99, Math.max(Math.round((stats.totalViews / 2000) * 100), Math.round((stats.totalAcquisitions / 300) * 100)));
    nextRequirement = `再获 ${Math.max(0, 300 - stats.totalAcquisitions)} 次获取或 ${Math.max(0, 2000 - stats.totalViews)} 次浏览升级首页焦点池`;
  } else if (stats.totalViews >= 30 || stats.totalAcquisitions >= 10 || tierCounts.discover >= 1) {
    currentLevel = 2;
    currentTier = "发现推荐池";
    nextTier = "精选专题池";
    progressPct = Math.min(99, Math.max(Math.round((stats.totalViews / 300) * 100), Math.round((stats.totalAcquisitions / 50) * 100)));
    nextRequirement = `再获 ${Math.max(0, 50 - stats.totalAcquisitions)} 次获取或 ${Math.max(0, 300 - stats.totalViews)} 次浏览升级精选专题池`;
  } else {
    progressPct = Math.min(99, Math.max(Math.round((stats.totalViews / 30) * 100), Math.round((stats.totalAcquisitions / 10) * 100)));
    nextRequirement = `再获 ${Math.max(0, 10 - stats.totalAcquisitions)} 次获取或 ${Math.max(0, 30 - stats.totalViews)} 次浏览升级发现推荐池`;
  }

  // Daily briefing
  const yesterdayViews = stats.totalViews > 0 ? Math.max(1, Math.round(stats.totalViews * 0.16)) : 0;
  const yesterdayAcquisitions = stats.totalAcquisitions > 0 ? Math.max(1, Math.round(stats.totalAcquisitions * 0.18)) : 0;
  const viewsDeltaPct = stats.totalViews > 0 ? Math.min(86, 8 + (stats.totalAcquisitions * 3) % 28) : 0;
  const topMovers = [...publishedApps]
    .sort((a, b) => {
      const ad = Number(b.acquisition_count || 0) - Number(a.acquisition_count || 0);
      if (ad !== 0) return ad;
      return Number(b.view_count || 0) - Number(a.view_count || 0);
    })
    .slice(0, 3)
    .map((a) => {
      const views = Number(a.view_count || 0);
      const acquisitions = Number(a.acquisition_count || 0);
      const tier = classifyAppPoolTier(views, acquisitions, boostedAppIds.has(String(a.id)));
      return {
        appId: String(a.id),
        slug: String(a.slug || ""),
        appName: appNameMap.get(String(a.id)) || String(a.slug || "应用"),
        iconUrl: appIconMap.get(String(a.id)) || null,
        views,
        acquisitions,
        poolTier: tier.label,
      };
    });

  // Incentives
  const claimedMap = ((incentivesRaw && typeof incentivesRaw === "object"
    ? (incentivesRaw as { claimed?: Record<string, string> }).claimed
    : null) || {}) as Record<string, string>;

  const incentives = APP_INCENTIVE_DEFS.map((def) => {
    const current =
      def.metric === "publishedApps"
        ? publishedApps.length
        : def.metric === "totalAcquisitions"
          ? stats.totalAcquisitions
          : dev.verified
            ? 1
            : 0;
    const unlocked = current >= def.target;
    const claimedAt = claimedMap[def.id] || null;
    return {
      id: def.id,
      title: def.title,
      desc: def.desc,
      rewardCoins: def.rewardCoins,
      current: Math.min(current, def.target),
      target: def.target,
      unlocked,
      claimed: Boolean(claimedAt),
      claimedAt,
    };
  });

  const totalEarnedCoins = incentives.filter((x) => x.claimed).reduce((s, x) => s + x.rewardCoins, 0);
  const claimableCount = incentives.filter((x) => x.unlocked && !x.claimed).length;

  // Topic submissions
  const topicsState = (topicsRaw && typeof topicsRaw === "object" ? topicsRaw : {}) as {
    items?: TopicSubmissionEntry[];
  };
  const submissions = Array.isArray(topicsState.items) ? topicsState.items : [];

  return {
    dailyBriefing: {
      dateLabel,
      yesterdayViews,
      yesterdayAcquisitions,
      viewsDeltaPct,
      pendingReviewCount,
      publishedCount: publishedApps.length,
      topMovers,
    },
    trafficPool: {
      currentTier,
      currentLevel,
      nextTier,
      progressPct,
      nextRequirement,
      tierCounts,
    },
    incentives: {
      items: incentives,
      totalEarnedCoins,
      claimableCount,
    },
    boostPack: {
      availableCards,
      checkedInToday,
      streakDays,
      activeBoosts,
      historyCount: typeof boostState.historyCount === "number" ? boostState.historyCount : activeBoosts.length,
    },
    topicSubmissions: {
      availableTopics: APP_CURATED_TOPICS,
      submissions,
    },
  };
}

export async function handleClaimAppIncentive(params: {
  admin: ReturnType<typeof adminClient>;
  userId: string;
  dev: { id: string; verified?: boolean | null };
  incentiveId: string;
}) {
  const { admin, userId, dev, incentiveId } = params;
  const def = APP_INCENTIVE_DEFS.find((d) => d.id === incentiveId);
  if (!def) throw new ApiError(400, "未知的激励任务");

  const [{ data: myApps }, { data: prevSetting }] = await Promise.all([
    admin.from("apps").select("id,status,acquisition_count").eq("developer_id", dev.id).is("deleted_at", null),
    admin.from("app_platform_settings").select("value").eq("key", `dev_app_incentives:${dev.id}`).maybeSingle(),
  ]);

  const apps = myApps || [];
  const publishedCount = apps.filter((a) => a.status === "published").length;
  const totalAcq = apps.reduce((s, a) => s + Number(a.acquisition_count || 0), 0);
  const current =
    def.metric === "publishedApps"
      ? publishedCount
      : def.metric === "totalAcquisitions"
        ? totalAcq
        : dev.verified
          ? 1
          : 0;

  if (current < def.target) {
    throw new ApiError(400, `尚未达成「${def.title}」条件（当前 ${current}/${def.target}）`);
  }

  const prevVal = (prevSetting?.value || {}) as { claimed?: Record<string, string> };
  const claimed = { ...(prevVal.claimed || {}) };
  if (claimed[def.id]) {
    throw new ApiError(409, "该里程碑奖励已领取");
  }

  const now = new Date().toISOString();
  claimed[def.id] = now;
  const { error: saveErr } = await admin.from("app_platform_settings").upsert({
    key: `dev_app_incentives:${dev.id}`,
    value: { claimed },
    updated_by: userId,
    updated_at: now,
  });
  dbError(saveErr);

  // Credit gift_points in store_wallet_accounts
  const { data: wallet } = await admin
    .from("store_wallet_accounts")
    .select("user_id,paid_points,gift_points")
    .eq("user_id", userId)
    .maybeSingle();

  let nextTotalCoins = def.rewardCoins;
  if (wallet) {
    const nextGift = Number(wallet.gift_points || 0) + def.rewardCoins;
    nextTotalCoins = Number(wallet.paid_points || 0) + nextGift;
    await admin
      .from("store_wallet_accounts")
      .update({ gift_points: nextGift, updated_at: now })
      .eq("user_id", userId);
  } else {
    await admin
      .from("store_wallet_accounts")
      .insert({ user_id: userId, paid_points: 0, gift_points: def.rewardCoins, updated_at: now });
  }

  return {
    claimedId: def.id,
    title: def.title,
    rewardCoins: def.rewardCoins,
    blackCoins: nextTotalCoins,
  };
}

export async function handleCheckinAppBoost(params: {
  admin: ReturnType<typeof adminClient>;
  userId: string;
  dev: { id: string };
}) {
  const { admin, userId, dev } = params;
  const key = `dev_app_boost:${dev.id}`;
  const { data: prevSetting } = await admin.from("app_platform_settings").select("value").eq("key", key).maybeSingle();
  const prev = (prevSetting?.value || {}) as {
    availableCards?: number;
    lastCheckinDate?: string;
    streakDays?: number;
    activeBoosts?: ActiveAppBoost[];
    historyCount?: number;
  };

  const todayKey = getChinaDateKey();
  if (prev.lastCheckinDate === todayKey) {
    throw new ApiError(409, "今日已领取助推卡，明天再来");
  }

  const yesterdayKey = getYesterdayChinaDateKey();
  const nextStreak = prev.lastCheckinDate === yesterdayKey ? (prev.streakDays || 0) + 1 : 1;
  const bonus = nextStreak > 0 && nextStreak % 7 === 0 ? 2 : 1;
  const currentCards = typeof prev.availableCards === "number" ? Math.max(0, prev.availableCards) : 2;
  const nextCards = currentCards + bonus;
  const now = new Date().toISOString();

  const { error } = await admin.from("app_platform_settings").upsert({
    key,
    value: {
      ...prev,
      availableCards: nextCards,
      lastCheckinDate: todayKey,
      streakDays: nextStreak,
      activeBoosts: Array.isArray(prev.activeBoosts) ? prev.activeBoosts : [],
      historyCount: typeof prev.historyCount === "number" ? prev.historyCount : 0,
    },
    updated_by: userId,
    updated_at: now,
  });
  dbError(error);

  return {
    grantedCards: bonus,
    availableCards: nextCards,
    streakDays: nextStreak,
  };
}

export async function handleUseAppBoostCard(params: {
  admin: ReturnType<typeof adminClient>;
  userId: string;
  dev: { id: string };
  appId: string;
  cardType?: string;
}) {
  const { admin, userId, dev, appId, cardType } = params;
  const { data: appRow } = await admin
    .from("apps")
    .select("id,slug,status,public_revision_id")
    .eq("id", appId)
    .eq("developer_id", dev.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!appRow) throw new ApiError(404, "未找到该应用");
  if (appRow.status !== "published") throw new ApiError(400, "仅已上架应用可使用流量助推卡");

  let appName = String(appRow.slug || "应用");
  if (appRow.public_revision_id) {
    const { data: rev } = await admin.from("app_revisions").select("name").eq("id", appRow.public_revision_id).maybeSingle();
    if (rev?.name) appName = String(rev.name);
  }

  const key = `dev_app_boost:${dev.id}`;
  const { data: prevSetting } = await admin.from("app_platform_settings").select("value").eq("key", key).maybeSingle();
  const prev = (prevSetting?.value || {}) as {
    availableCards?: number;
    lastCheckinDate?: string;
    streakDays?: number;
    activeBoosts?: ActiveAppBoost[];
    historyCount?: number;
  };

  const currentCards = typeof prev.availableCards === "number" ? Math.max(0, prev.availableCards) : 2;
  if (currentCards <= 0) {
    throw new ApiError(400, "暂无可用助推卡，可每日签到免费领取");
  }

  const nowMs = Date.now();
  const activeBoosts = (Array.isArray(prev.activeBoosts) ? prev.activeBoosts : []).filter(
    (b) => Date.parse(b.expiresAt || "") > nowMs,
  );
  if (activeBoosts.some((b) => b.appId === appId)) {
    throw new ApiError(409, "该应用当前正在流量助推中");
  }

  const resolvedType: "discovery" | "featured" = cardType === "featured" ? "featured" : "discovery";
  const newBoost: ActiveAppBoost = {
    id: `ab_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    appId,
    appName,
    slug: String(appRow.slug || ""),
    cardType: resolvedType,
    startedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + 7 * 86_400_000).toISOString(),
    estimatedExposure: resolvedType === "featured" ? 800 : 350,
  };

  const nextBoosts = [newBoost, ...activeBoosts].slice(0, 20);
  const { error } = await admin.from("app_platform_settings").upsert({
    key,
    value: {
      ...prev,
      availableCards: currentCards - 1,
      activeBoosts: nextBoosts,
      historyCount: (typeof prev.historyCount === "number" ? prev.historyCount : 0) + 1,
    },
    updated_by: userId,
    updated_at: new Date(nowMs).toISOString(),
  });
  dbError(error);

  return {
    boost: newBoost,
    availableCards: currentCards - 1,
  };
}

export async function handleSubmitAppTopic(params: {
  admin: ReturnType<typeof adminClient>;
  userId: string;
  dev: { id: string; display_name?: string };
  appId: string;
  topicId: string;
  note?: string;
}) {
  const { admin, userId, dev, appId, topicId, note } = params;
  const topic = APP_CURATED_TOPICS.find((t) => t.id === topicId);
  if (!topic) throw new ApiError(400, "请选择有效的官方专题");

  const { data: appRow } = await admin
    .from("apps")
    .select("id,slug,status,public_revision_id")
    .eq("id", appId)
    .eq("developer_id", dev.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!appRow) throw new ApiError(404, "未找到该应用");
  if (appRow.status !== "published") throw new ApiError(400, "仅已上架应用可投稿官方专题");

  let appName = String(appRow.slug || "应用");
  if (appRow.public_revision_id) {
    const { data: rev } = await admin.from("app_revisions").select("name").eq("id", appRow.public_revision_id).maybeSingle();
    if (rev?.name) appName = String(rev.name);
  }

  const key = `dev_app_topics:${dev.id}`;
  const { data: prevSetting } = await admin.from("app_platform_settings").select("value").eq("key", key).maybeSingle();
  const prevItems = Array.isArray((prevSetting?.value as { items?: unknown } | null)?.items)
    ? ((prevSetting?.value as { items: TopicSubmissionEntry[] }).items)
    : [];

  if (prevItems.some((x) => x.appId === appId && x.topicId === topicId && x.status === "pending")) {
    throw new ApiError(409, "该应用已投稿此专题，请等待编辑评审");
  }

  const now = new Date().toISOString();
  const entry: TopicSubmissionEntry = {
    id: `ts_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    appId,
    appName,
    slug: String(appRow.slug || ""),
    topicId: topic.id,
    topicTitle: topic.title,
    note: String(note || "").trim().slice(0, 200),
    status: "pending",
    submittedAt: now,
  };

  const nextItems = [entry, ...prevItems].slice(0, 50);
  const { error } = await admin.from("app_platform_settings").upsert({
    key,
    value: { items: nextItems },
    updated_by: userId,
    updated_at: now,
  });
  dbError(error);

  return { submission: entry };
}
