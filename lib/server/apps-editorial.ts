import { randomUUID } from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import {
  DEFAULT_EDITORIAL_CONFIG,
  normalizeEditorialConfig,
  normalizePushHistory,
  type AppEditorialConfig,
  type AppEditorialMetrics,
  type AppEditorialStoryConfig,
  type AppHotPushRecord,
  type AppSmartAlgoConfig,
  type AppStoryMetricItem,
} from "@/lib/apps-editorial-config";

export const EDITORIAL_CONFIG_KEY = "apps_editorial_config";
export const EDITORIAL_METRICS_KEY = "apps_editorial_metrics";
export const HOT_PUSH_HISTORY_KEY = "apps_hot_push_history";

type ScorableApp = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  coverUrl: string | null;
  screenshots?: string[];
  featured: boolean;
  acquisitionCount: number;
  ratingAverage: number;
  ratingCount: number;
  isOpenSource: boolean;
  category?: { slug: string; name: string } | null;
  developer?: { slug?: string; displayName: string; verified: boolean } | null;
  channels?: { channelType: string; label: string; targetPlatforms?: string[] }[];
  createdAt?: string | null;
  updatedAt?: string | null;
};

type RawMetricsStore = {
  stories: Record<string, { impressions: number; clicks: number; acquires: number }>;
};

const impressionMemBuffer = new Map<string, number>();
let lastImpressionFlushAt = 0;

export async function getEditorialConfig(admin = adminClient()): Promise<AppEditorialConfig> {
  const { data } = await admin
    .from("app_platform_settings")
    .select("value")
    .eq("key", EDITORIAL_CONFIG_KEY)
    .maybeSingle();
  return normalizeEditorialConfig(data?.value ?? DEFAULT_EDITORIAL_CONFIG);
}

export async function saveEditorialConfig(
  admin: ReturnType<typeof adminClient>,
  raw: unknown,
  actorId: string,
): Promise<AppEditorialConfig> {
  const normalized = normalizeEditorialConfig(raw);
  const { error } = await admin.from("app_platform_settings").upsert({
    key: EDITORIAL_CONFIG_KEY,
    value: normalized,
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  return normalized;
}

export async function getPushHistory(admin = adminClient()): Promise<AppHotPushRecord[]> {
  const { data } = await admin
    .from("app_platform_settings")
    .select("value")
    .eq("key", HOT_PUSH_HISTORY_KEY)
    .maybeSingle();
  return normalizePushHistory(data?.value);
}

export async function getEditorialMetrics(admin = adminClient()): Promise<AppEditorialMetrics> {
  const [metricsRes, pushHistory] = await Promise.all([
    admin.from("app_platform_settings").select("value").eq("key", EDITORIAL_METRICS_KEY).maybeSingle(),
    getPushHistory(admin),
  ]);
  const raw = metricsRes.data?.value && typeof metricsRes.data.value === "object"
    ? (metricsRes.data.value as Partial<RawMetricsStore>)
    : {};
  const rawStories = raw.stories && typeof raw.stories === "object" ? raw.stories : {};
  const stories: Record<string, AppStoryMetricItem> = {};
  for (const key of ["weekly_picks", "indie_spotlight", ...Object.keys(rawStories)]) {
    if (stories[key]) continue;
    const item = rawStories[key] || { impressions: 0, clicks: 0, acquires: 0 };
    const impressions = Math.max(0, Math.floor(Number(item.impressions || 0)));
    const clicks = Math.max(0, Math.floor(Number(item.clicks || 0)));
    const acquires = Math.max(0, Math.floor(Number(item.acquires || 0)));
    stories[key] = {
      impressions,
      clicks,
      acquires,
      ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(1)) : 0,
      convRate: clicks > 0 ? Number(((acquires / clicks) * 100).toFixed(1)) : 0,
    };
  }
  const totalRecipients = pushHistory.reduce((acc, r) => acc + r.recipients, 0);
  const openCount = pushHistory.reduce((acc, r) => acc + r.opens, 0);
  return {
    stories,
    push: {
      sentCount: pushHistory.length,
      totalRecipients,
      openCount,
      openRate: totalRecipients > 0 ? Number(((openCount / totalRecipients) * 100).toFixed(1)) : 0,
      lastPushedAt: pushHistory[0]?.pushedAt || null,
    },
  };
}

/** Buffered impression counting to prevent per-request DB write amplification. */
export function recordStoryImpressionsBuffered(keys: string[]): void {
  for (const key of keys) {
    if (!key) continue;
    impressionMemBuffer.set(key, (impressionMemBuffer.get(key) || 0) + 1);
  }
  const now = Date.now();
  if (now - lastImpressionFlushAt < 30_000) return;
  lastImpressionFlushAt = now;
  const pending = Array.from(impressionMemBuffer.entries());
  impressionMemBuffer.clear();
  if (!pending.length) return;
  void (async () => {
    try {
      const admin = adminClient();
      const { data } = await admin.from("app_platform_settings").select("value").eq("key", EDITORIAL_METRICS_KEY).maybeSingle();
      const raw = data?.value && typeof data.value === "object"
        ? (data.value as RawMetricsStore)
        : { stories: {} };
      const stories = { ...(raw.stories || {}) };
      for (const [k, delta] of pending) {
        const prev = stories[k] || { impressions: 0, clicks: 0, acquires: 0 };
        stories[k] = {
          impressions: Math.max(0, Number(prev.impressions || 0)) + delta,
          clicks: Math.max(0, Number(prev.clicks || 0)),
          acquires: Math.max(0, Number(prev.acquires || 0)),
        };
      }
      await admin.from("app_platform_settings").upsert({
        key: EDITORIAL_METRICS_KEY,
        value: { stories },
        updated_at: new Date().toISOString(),
      });
    } catch {
      /* non-fatal analytics flush */
    }
  })();
}

export async function recordStoryEvent(
  admin: ReturnType<typeof adminClient>,
  storyKey: string,
  event: "click" | "acquire",
): Promise<void> {
  const { data } = await admin.from("app_platform_settings").select("value").eq("key", EDITORIAL_METRICS_KEY).maybeSingle();
  const raw = data?.value && typeof data.value === "object"
    ? (data.value as RawMetricsStore)
    : { stories: {} };
  const stories = { ...(raw.stories || {}) };
  const prev = stories[storyKey] || { impressions: 0, clicks: 0, acquires: 0 };
  stories[storyKey] = {
    impressions: Math.max(0, Number(prev.impressions || 0)),
    clicks: Math.max(0, Number(prev.clicks || 0)) + (event === "click" ? 1 : 0),
    acquires: Math.max(0, Number(prev.acquires || 0)) + (event === "acquire" ? 1 : 0),
  };
  await admin.from("app_platform_settings").upsert({
    key: EDITORIAL_METRICS_KEY,
    value: { stories },
    updated_at: new Date().toISOString(),
  });
}

export async function recordPushOpen(admin: ReturnType<typeof adminClient>, pushId: string): Promise<boolean> {
  if (!pushId) return false;
  const history = await getPushHistory(admin);
  let matched = false;
  const next = history.map((item) => {
    if (item.pushId !== pushId) return item;
    matched = true;
    return { ...item, opens: item.opens + 1 };
  });
  if (!matched) return false;
  await admin.from("app_platform_settings").upsert({
    key: HOT_PUSH_HISTORY_KEY,
    value: { items: next },
    updated_at: new Date().toISOString(),
  });
  return true;
}

/** Multi-factor ranking score with Bayesian rating smoothing, freshness decay, and acquired downrank. */
export function scoreAppItem<T extends ScorableApp>(
  item: T,
  algo: AppSmartAlgoConfig,
  opts: { meanRating?: number; acquiredIds?: Set<string>; nowMs?: number } = {},
): number {
  const meanRating = opts.meanRating ?? 4.2;
  const nowMs = opts.nowMs ?? Date.now();
  const acq = Math.max(0, Number(item.acquisitionCount || 0));
  const velocityScore = Math.log1p(acq) * algo.weightVelocity;

  const v = Math.max(0, Number(item.ratingCount || 0));
  const r = Number(item.ratingAverage || 0);
  const m = 3; // smoothing prior
  const bayesian = (v * r + m * meanRating) / (v + m);
  const ratingScore = (bayesian / 5) * algo.weightRating * 2;

  const ts = Date.parse(String(item.updatedAt || item.createdAt || ""));
  const ageDays = Number.isFinite(ts) ? Math.max(0, (nowMs - ts) / 86_400_000) : 30;
  const freshnessScore = Math.exp(-ageDays / 21) * algo.weightFreshness;

  const featuredScore = item.featured ? algo.weightFeatured : 0;
  const verifiedBonus = item.developer?.verified ? 0.6 : 0;

  let total = velocityScore + ratingScore + freshnessScore + featuredScore + verifiedBonus;
  if (opts.acquiredIds?.has(item.id)) {
    total *= Math.max(0.05, 1 - algo.acquiredPenalty);
  }
  return total;
}

export function sortBySmartScore<T extends ScorableApp>(
  items: T[],
  algo: AppSmartAlgoConfig,
  acquiredIds?: Set<string>,
): T[] {
  const rated = items.filter((i) => i.ratingCount > 0);
  const meanRating = rated.length
    ? rated.reduce((s, i) => s + Number(i.ratingAverage || 0), 0) / rated.length
    : 4.2;
  const nowMs = Date.now();
  return [...items]
    .map((item) => ({ item, score: scoreAppItem(item, algo, { meanRating, acquiredIds, nowMs }) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}

export function isStoryActive(story: AppEditorialStoryConfig, nowMs = Date.now()): boolean {
  if (!story.enabled) return false;
  if (story.startsAt && Date.parse(story.startsAt) > nowMs) return false;
  if (story.endsAt && Date.parse(story.endsAt) <= nowMs) return false;
  return true;
}

export function selectStoryItems<T extends ScorableApp>(
  story: AppEditorialStoryConfig,
  scoredItems: T[],
  opts: {
    excludeIds?: Set<string>;
    suppressedSet: Set<string>;
    categorySlug?: string;
    dedup: boolean;
  },
): T[] {
  const bySlug = new Map(scoredItems.map((i) => [i.slug.toLowerCase(), i]));
  const picked: T[] = [];
  const used = new Set<string>();

  const allowItem = (it: T, isPinned: boolean) => {
    if (used.has(it.id)) return false;
    if (opts.suppressedSet.has(it.slug.toLowerCase()) && !isPinned) return false;
    if (opts.categorySlug && opts.categorySlug !== "all" && it.category?.slug !== opts.categorySlug) return false;
    if (story.categoryFilter && !opts.categorySlug && it.category?.slug !== story.categoryFilter) return false;
    if (!isPinned && opts.dedup && opts.excludeIds?.has(it.id)) return false;
    return true;
  };

  for (const slug of story.pinnedSlugs) {
    const it = bySlug.get(slug.toLowerCase());
    if (!it || !allowItem(it, true)) continue;
    picked.push(it);
    used.add(it.id);
    if (picked.length >= story.maxItems) return picked;
  }

  if (story.autoMode || picked.length === 0) {
    const pool = story.key === "indie_spotlight"
      ? [...scoredItems.filter((i) => !i.featured), ...scoredItems.filter((i) => i.featured)]
      : scoredItems;
    for (const it of pool) {
      if (!allowItem(it, false)) continue;
      picked.push(it);
      used.add(it.id);
      if (picked.length >= story.maxItems) break;
    }
  }
  return picked;
}

function resolveStoryCover<T extends ScorableApp>(story: AppEditorialStoryConfig, items: T[]): string | null {
  if (story.coverUrl) return story.coverUrl;
  for (const it of items) {
    const c = it.coverUrl || it.screenshots?.find((u) => u && !/\.(mp4|webm|mov)(\?|$)/i.test(u));
    if (c) return c;
  }
  return items[0]?.iconUrl || null;
}

export function buildHomeStories<T extends ScorableApp>(
  allItems: T[],
  config: AppEditorialConfig,
  opts: {
    categorySlug?: string;
    acquiredIds?: Set<string>;
    alreadyShownIds?: Set<string>;
  } = {},
) {
  const nowMs = Date.now();
  const suppressedSet = new Set(config.algo.suppressedSlugs.map((s) => s.toLowerCase()));
  const scored = sortBySmartScore(allItems, config.algo, opts.acquiredIds);
  const runningExclude = new Set<string>(opts.alreadyShownIds || []);
  const out: Array<{
    key: string;
    kicker: string;
    title: string;
    subtitle: string;
    coverUrl: string | null;
    accent: string;
    insertAfter: string;
    itemCount: number;
    previewApps: Array<{ id: string; slug: string; name: string; iconUrl: string | null }>;
    items: T[];
  }> = [];

  for (const story of config.stories) {
    if (!isStoryActive(story, nowMs)) continue;
    let items = selectStoryItems(story, scored, {
      excludeIds: runningExclude,
      suppressedSet,
      categorySlug: opts.categorySlug,
      dedup: config.algo.dedupAcrossModules,
    });
    // If dedup filtered everything out on a small catalog/category, relax dedup once so the card isn't blank.
    if (items.length === 0 && config.algo.dedupAcrossModules) {
      items = selectStoryItems(story, scored, {
        excludeIds: new Set(),
        suppressedSet,
        categorySlug: opts.categorySlug,
        dedup: false,
      });
    }
    if (!items.length) continue;
    if (config.algo.dedupAcrossModules) {
      items.slice(0, 3).forEach((i) => runningExclude.add(i.id));
    }
    out.push({
      key: story.key,
      kicker: story.kicker,
      title: story.title,
      subtitle: story.subtitle,
      coverUrl: resolveStoryCover(story, items),
      accent: story.accent,
      insertAfter: story.insertAfter,
      itemCount: items.length,
      previewApps: items.slice(0, 3).map((i) => ({
        id: i.id,
        slug: i.slug,
        name: i.name,
        iconUrl: i.iconUrl,
      })),
      items,
    });
  }
  return out;
}

/**
 * Push a trending/selected app into the unified `official_notices` inbox center
 * with 7-day cooldown deduplication, channel safety verification, and audience targeting.
 */
export async function dispatchHotAppPush(
  admin: ReturnType<typeof adminClient>,
  opts: {
    actorId: string;
    appSlug?: string;
    mode: "auto" | "manual";
    customTitle?: string;
    customBody?: string;
    audienceOverride?: "all" | "category_subscribers";
    bypassCooldown?: boolean;
  },
): Promise<{
  pushed: boolean;
  reason?: string;
  record?: AppHotPushRecord;
}> {
  const [config, history] = await Promise.all([getEditorialConfig(admin), getPushHistory(admin)]);
  const pushCfg = config.hotPush;
  const audience = opts.audienceOverride || pushCfg.audience;
  const nowMs = Date.now();
  const cooldownMs = Math.max(1, pushCfg.cooldownDays) * 86_400_000;

  let query = admin
    .from("apps")
    .select("id,slug,category_id,featured,acquisition_count,rating_sum,rating_count,status,public_revision_id,deleted_at")
    .eq("status", "published")
    .not("public_revision_id", "is", null)
    .is("deleted_at", null);

  if (opts.appSlug) {
    query = query.eq("slug", opts.appSlug.trim());
  } else {
    query = query.order("acquisition_count", { ascending: false }).limit(30);
  }
  const { data: candidates, error: candErr } = await query;
  if (candErr) throw candErr;
  if (!candidates?.length) return { pushed: false, reason: "没有找到符合条件的已上架应用" };

  const recentlyPushed = new Set(
    history
      .filter((r) => nowMs - Date.parse(r.pushedAt) < cooldownMs)
      .map((r) => r.appId),
  );

  let chosen: (typeof candidates)[number] | null = null;
  for (const row of candidates) {
    const ratingAvg = row.rating_count > 0 ? Number(row.rating_sum || 0) / Number(row.rating_count) : 0;
    if (opts.mode === "auto") {
      if (Number(row.acquisition_count || 0) < pushCfg.minAcquisitions) continue;
      if (pushCfg.minRating > 0 && row.rating_count > 0 && ratingAvg < pushCfg.minRating) continue;
    }
    if (!opts.bypassCooldown && recentlyPushed.has(String(row.id))) continue;
    if (pushCfg.requireVerifiedSafety) {
      const { data: unsafeCh } = await admin
        .from("app_channels")
        .select("id")
        .eq("app_id", row.id)
        .eq("safety_status", "blocked")
        .limit(1);
      if (unsafeCh && unsafeCh.length > 0) continue;
    }
    chosen = row;
    break;
  }

  if (!chosen) {
    return {
      pushed: false,
      reason: opts.mode === "auto"
        ? `当前无满足热度阈值（获取≥${pushCfg.minAcquisitions}）且不在 ${pushCfg.cooldownDays} 天冷却期内的安全应用`
        : `该应用仍在 ${pushCfg.cooldownDays} 天推送冷却期内（可勾选忽略冷却后强制发送）`,
    };
  }

  const { data: rev } = await admin
    .from("app_revisions")
    .select("name,tagline,cover_url,icon_url")
    .eq("id", chosen.public_revision_id)
    .maybeSingle();

  const appName = String(rev?.name || chosen.slug);
  const tagline = String(rev?.tagline || "黑卡应用中心近期热门佳作").slice(0, 120);
  const pushId = randomUUID();
  const actionUrl = `/apps/${chosen.slug}?from=push&push_id=${encodeURIComponent(pushId)}`;
  const title = (opts.customTitle || "").trim().slice(0, 120) || `热门推荐：《${appName}》正在升温`;
  const body = (opts.customBody || "").trim().slice(0, 1200) ||
    `${tagline}\n\n当前已有 ${Number(chosen.acquisition_count || 0)} 位黑卡用户体验获取，点击直达应用详情。`;
  const imageUrl = (rev?.cover_url || rev?.icon_url || null) as string | null;

  let noticeId: string | null = null;
  let recipients = 0;

  if (audience === "category_subscribers" && chosen.category_id) {
    const { data: catApps } = await admin.from("apps").select("id").eq("category_id", chosen.category_id).limit(200);
    const catAppIds = (catApps || []).map((a) => String(a.id));
    const userSet = new Set<string>();
    if (catAppIds.length) {
      const { data: acqUsers } = await admin
        .from("app_acquisitions")
        .select("user_id")
        .in("app_id", catAppIds)
        .limit(500);
      for (const u of acqUsers || []) {
        if (u.user_id) userSet.add(String(u.user_id));
      }
    }
    const targets = Array.from(userSet);
    for (const uid of targets.slice(0, 300)) {
      const nid = await dispatchUserInboxNotice(admin, {
        userId: uid,
        actorId: opts.actorId,
        title,
        body,
        imageUrl,
        actionLabel: "查看应用",
        actionUrl,
      });
      if (nid) {
        if (!noticeId) noticeId = nid;
        recipients += 1;
      }
    }
    if (recipients === 0) {
      return { pushed: false, reason: "该分类下暂无可精准推送的订阅/获取用户，可切换为「全员推送」" };
    }
  } else {
    const { data: notice, error: nErr } = await admin
      .from("official_notices")
      .insert({
        title,
        body,
        image_url: imageUrl,
        action_label: "查看应用",
        action_url: actionUrl,
        audience: "all",
        target_user_id: null,
        created_by: opts.actorId,
      })
      .select("id")
      .single();
    if (nErr || !notice?.id) throw nErr || new Error("创建统一通知失败");
    noticeId = String(notice.id);
    const { count: profileCount } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true });
    recipients = Math.max(0, Number(profileCount || 0));
  }

  const record: AppHotPushRecord = {
    pushId,
    noticeId,
    appId: String(chosen.id),
    appSlug: String(chosen.slug),
    appName,
    title,
    audience,
    recipients,
    opens: 0,
    pushedAt: new Date(nowMs).toISOString(),
    mode: opts.mode,
  };
  await admin.from("app_platform_settings").upsert({
    key: HOT_PUSH_HISTORY_KEY,
    value: { items: [record, ...history].slice(0, 60) },
    updated_by: opts.actorId,
    updated_at: record.pushedAt,
  });

  await admin.from("app_audit_events").insert({
    actor_id: opts.actorId,
    target_type: "app_hot_push",
    target_id: String(chosen.id),
    action: opts.mode === "auto" ? "auto_hot_push_sent" : "manual_hot_push_sent",
    reason: `${appName}（受众：${audience === "all" ? "全员" : "分类订阅者"}，覆盖 ${recipients} 人）`,
  });

  return { pushed: true, record };
}
