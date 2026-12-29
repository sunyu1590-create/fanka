import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const FAN_MILESTONE_THRESHOLDS = [
  100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000, 5000000,
] as const;

export const POST_LIKE_MILESTONE_THRESHOLDS = [
  100, 500, 1000, 5000, 10000, 50000,
] as const;

export const POST_SAVE_MILESTONE_THRESHOLDS = [
  50, 200, 1000, 5000, 10000,
] as const;

export const DAILY_REPORT_AUTO_30D_VIEWS = 100;
export const DAILY_REPORT_AUTO_YESTERDAY_VIEWS = 30;

export const CREATOR_NOTIFICATION_TYPES = [
  "creator_incentive",
  "creator_daily",
  "fan_milestone",
  "post_milestone",
] as const;

export type CreatorNotificationType = (typeof CREATOR_NOTIFICATION_TYPES)[number];
export type CreatorDailyMode = "auto" | "on" | "off";
export type MilestoneMetric = "followers" | "like" | "save";

export interface CreatorNotificationPrefs {
  commentsEnabled: boolean;
  creatorIncentiveEnabled: boolean;
  creatorMilestoneEnabled: boolean;
  creatorDailyMode: CreatorDailyMode;
}

export interface DailyReportResult {
  delivered: boolean;
  reason?: string;
  dateKey: string;
  mode?: CreatorDailyMode;
  dailyAutoEligible?: boolean;
  daily30dViews?: number;
  yesterdayViews?: number;
  summary?: {
    views: number;
    likes: number;
    saves: number;
    followers: number;
    topPostId: string | null;
    topPostTitle: string | null;
  };
}

const DEFAULT_PREFS: CreatorNotificationPrefs = {
  commentsEnabled: true,
  creatorIncentiveEnabled: true,
  creatorMilestoneEnabled: true,
  creatorDailyMode: "auto",
};

const SCHEMA_SKIP_CODES = new Set(["23514", "42P01", "42703", "PGRST204", "PGRST205"]);

function isSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code && SCHEMA_SKIP_CODES.has(error.code)) return true;
  const msg = String(error.message || "");
  return /does not exist|schema cache|check constraint/i.test(msg);
}

export function isCreatorDailyMode(value: unknown): value is CreatorDailyMode {
  return value === "auto" || value === "on" || value === "off";
}

export function normalizeCreatorDailyMode(value: unknown): CreatorDailyMode {
  return isCreatorDailyMode(value) ? value : "auto";
}

/**
 * Generates a deterministic RFC-4122-shaped UUID (v5 nibble) from a dedup key
 * because public.app_notifications.entity_id is of type uuid (not text).
 */
export function deterministicNotificationEntityId(dedupKey: string): string {
  const hash = createHash("sha256").update(`heika:creator_notify:${dedupKey}`).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function formatMilestoneCount(value: number): string {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  if (n >= 10000) {
    const wan = n / 10000;
    return `${Number.isInteger(wan) ? wan : wan.toFixed(1)}万`;
  }
  return n.toLocaleString("zh-CN");
}

export function milestoneBadgeLabel(metric: MilestoneMetric, threshold: number): string {
  const formatted = formatMilestoneCount(threshold);
  if (metric === "followers") return `粉丝突破 ${formatted}`;
  if (metric === "like") return `点赞突破 ${formatted}`;
  return `收藏突破 ${formatted}`;
}

export function pickHighestThreshold(count: number, thresholds: readonly number[]): number | null {
  let highest: number | null = null;
  for (const t of thresholds) {
    if (count >= t && (highest === null || t > highest)) {
      highest = t;
    }
  }
  return highest;
}

export function getShanghaiDateKey(input: Date | string = new Date()): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function getShanghaiYesterdayKey(now: Date = new Date()): string {
  const todayKey = getShanghaiDateKey(now);
  const [y, m, d] = todayKey.split("-").map(Number);
  const prevUtcMs = Date.UTC(y, (m || 1) - 1, d || 1) - 86400_000;
  return new Date(prevUtcMs).toISOString().slice(0, 10);
}

export function shanghaiDayBoundsIso(dateKey: string): { startIso: string; endIso: string } {
  const [y, m, d] = dateKey.split("-").map(Number);
  // Asia/Shanghai is UTC+8 year-round (no DST).
  const startMs = Date.UTC(y, (m || 1) - 1, d || 1) - 8 * 3600_000;
  const endMs = startMs + 86400_000;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export async function loadCreatorNotificationPrefs(
  admin: SupabaseClient,
  creatorId: string,
): Promise<CreatorNotificationPrefs> {
  try {
    const res = await admin
      .from("browsing_preferences")
      .select(
        "notification_comments_enabled,notification_creator_incentive,notification_creator_milestone,notification_creator_daily_mode",
      )
      .eq("user_id", creatorId)
      .maybeSingle();

    if (!res.error) {
      const row = res.data as Record<string, unknown> | null;
      return {
        commentsEnabled: typeof row?.notification_comments_enabled === "boolean"
          ? row.notification_comments_enabled
          : true,
        creatorIncentiveEnabled: typeof row?.notification_creator_incentive === "boolean"
          ? row.notification_creator_incentive
          : true,
        creatorMilestoneEnabled: typeof row?.notification_creator_milestone === "boolean"
          ? row.notification_creator_milestone
          : true,
        creatorDailyMode: normalizeCreatorDailyMode(row?.notification_creator_daily_mode),
      };
    }

    if (isSchemaError(res.error)) {
      const legacy = await admin
        .from("browsing_preferences")
        .select("notification_comments_enabled")
        .eq("user_id", creatorId)
        .maybeSingle();
      if (!legacy.error) {
        return {
          ...DEFAULT_PREFS,
          commentsEnabled: typeof legacy.data?.notification_comments_enabled === "boolean"
            ? legacy.data.notification_comments_enabled
            : true,
        };
      }
    }
  } catch {
    // Gracefully fall back to defaults if migration isn't applied yet.
  }
  return { ...DEFAULT_PREFS };
}

export async function insertAppNotificationIdempotent(
  admin: SupabaseClient,
  params: {
    recipientId: string;
    notificationType: CreatorNotificationType;
    entityId: string;
    postId?: string | null;
    title: string;
    actorId?: string | null;
  },
): Promise<boolean> {
  try {
    const { data, error } = await admin
      .from("app_notifications")
      .upsert(
        {
          recipient_id: params.recipientId,
          actor_id: params.actorId ?? null,
          notification_type: params.notificationType,
          entity_id: params.entityId,
          post_id: params.postId ?? null,
          title: params.title.slice(0, 200),
        },
        {
          onConflict: "recipient_id,notification_type,entity_id",
          ignoreDuplicates: true,
        },
      )
      .select("id");

    if (error) {
      if (!isSchemaError(error) && error.code !== "23505") {
        console.warn("[creator-notifications] insert failed", error.code, error.message);
      }
      return false;
    }
    return Array.isArray(data) ? data.length > 0 : Boolean(data);
  } catch {
    return false;
  }
}

export async function maybeNotifyCreatorIncentive(params: {
  admin: SupabaseClient;
  creatorId: string;
  addedPoints: number;
  totalPool: number;
  multiplier: number;
  prevMultiplier: number;
  dateKey?: string;
}): Promise<{ notified: boolean; reason?: string }> {
  try {
    const { admin, creatorId, addedPoints, totalPool, multiplier, prevMultiplier } = params;
    const tierUpgraded = multiplier > prevMultiplier;
    const safeAdded = Math.max(0, Math.round(Number(addedPoints) || 0));
    if (safeAdded <= 0 && !tierUpgraded) {
      return { notified: false, reason: "no_change" };
    }

    const prefs = await loadCreatorNotificationPrefs(admin, creatorId);
    if (!prefs.creatorIncentiveEnabled) {
      return { notified: false, reason: "disabled" };
    }

    const dateKey = params.dateKey || getShanghaiDateKey();
    const dedupKey = tierUpgraded
      ? `creator_incentive:tier:${creatorId}:${dateKey}:${multiplier}`
      : `creator_incentive:${creatorId}:${dateKey}`;
    const entityId = deterministicNotificationEntityId(dedupKey);
    const poolText = Math.max(0, Math.round(totalPool)).toLocaleString("zh-CN");
    const title = tierUpgraded
      ? `流量激励倍率升级至 ×${multiplier} · 累计激励池 ${poolText} 分${safeAdded > 0 ? `（今日 +${safeAdded}）` : ""}`
      : `今日新增流量激励 +${safeAdded} 分 · 当前累计 ${poolText} 分（×${multiplier}）`;

    const inserted = await insertAppNotificationIdempotent(admin, {
      recipientId: creatorId,
      notificationType: "creator_incentive",
      entityId,
      postId: null,
      title,
    });
    return { notified: inserted, reason: inserted ? undefined : "already_notified" };
  } catch {
    return { notified: false, reason: "error" };
  }
}

export async function maybeNotifyFanMilestone(params: {
  admin: SupabaseClient;
  creatorId: string;
  followerCount: number;
}): Promise<{ triggered: boolean; milestoneId?: string; threshold?: number; reason?: string }> {
  try {
    const { admin, creatorId } = params;
    const count = Math.max(0, Math.floor(Number(params.followerCount) || 0));
    const threshold = pickHighestThreshold(count, FAN_MILESTONE_THRESHOLDS);
    if (threshold === null) {
      return { triggered: false, reason: "below_threshold" };
    }

    const dedupKey = `fan_milestone:${creatorId}:${threshold}`;
    const insertRes = await admin
      .from("creator_milestones")
      .insert({
        creator_id: creatorId,
        post_id: null,
        metric: "followers",
        threshold,
        value_at_trigger: count,
        dedup_key: dedupKey,
      })
      .select("id")
      .single();

    if (insertRes.error) {
      if (insertRes.error.code === "23505") {
        return { triggered: false, reason: "already_recorded" };
      }
      if (!isSchemaError(insertRes.error)) {
        console.warn("[creator-notifications] fan milestone insert failed", insertRes.error.code, insertRes.error.message);
      }
      return { triggered: false, reason: "db_error" };
    }

    const milestoneId = String(insertRes.data.id);
    const prefs = await loadCreatorNotificationPrefs(admin, creatorId);
    if (!prefs.creatorMilestoneEnabled) {
      return { triggered: true, milestoneId, threshold, reason: "notification_disabled" };
    }

    await insertAppNotificationIdempotent(admin, {
      recipientId: creatorId,
      notificationType: "fan_milestone",
      entityId: milestoneId,
      postId: null,
      title: `恭喜粉丝突破 ${formatMilestoneCount(threshold)}！当前 ${count.toLocaleString("zh-CN")} 位粉丝`,
    });

    return { triggered: true, milestoneId, threshold };
  } catch {
    return { triggered: false, reason: "error" };
  }
}

export async function maybeNotifyPostMilestones(params: {
  admin: SupabaseClient;
  postId: string;
  metric: "like" | "save";
}): Promise<{ triggered: boolean; milestoneId?: string; threshold?: number; value?: number; reason?: string }> {
  try {
    const { admin, postId, metric } = params;
    const postRes = await admin
      .from("posts")
      .select("id,author_id,title,status")
      .eq("id", postId)
      .maybeSingle();

    if (postRes.error || !postRes.data || !postRes.data.author_id || postRes.data.status !== "published") {
      return { triggered: false, reason: "post_unavailable" };
    }

    const authorId = String(postRes.data.author_id);
    const countRes = metric === "like"
      ? await admin
          .from("user_interactions")
          .select("post_id", { count: "exact", head: true })
          .eq("post_id", postId)
          .eq("liked", true)
      : await admin
          .from("bookmarks")
          .select("post_id", { count: "exact", head: true })
          .eq("post_id", postId);

    if (countRes.error) {
      return { triggered: false, reason: "count_error" };
    }

    const count = Math.max(0, Number(countRes.count || 0));
    const thresholds = metric === "like" ? POST_LIKE_MILESTONE_THRESHOLDS : POST_SAVE_MILESTONE_THRESHOLDS;
    const threshold = pickHighestThreshold(count, thresholds);
    if (threshold === null) {
      return { triggered: false, value: count, reason: "below_threshold" };
    }

    const dedupKey = `post_milestone:${postId}:${metric}:${threshold}`;
    const insertRes = await admin
      .from("creator_milestones")
      .insert({
        creator_id: authorId,
        post_id: postId,
        metric,
        threshold,
        value_at_trigger: count,
        dedup_key: dedupKey,
      })
      .select("id")
      .single();

    if (insertRes.error) {
      if (insertRes.error.code === "23505") {
        return { triggered: false, value: count, reason: "already_recorded" };
      }
      if (!isSchemaError(insertRes.error)) {
        console.warn("[creator-notifications] post milestone insert failed", insertRes.error.code, insertRes.error.message);
      }
      return { triggered: false, value: count, reason: "db_error" };
    }

    const milestoneId = String(insertRes.data.id);
    const prefs = await loadCreatorNotificationPrefs(admin, authorId);
    if (!prefs.creatorMilestoneEnabled) {
      return { triggered: true, milestoneId, threshold, value: count, reason: "notification_disabled" };
    }

    const rawTitle = String(postRes.data.title || "你的作品").trim();
    const shortTitle = rawTitle.length > 18 ? `${rawTitle.slice(0, 18)}…` : rawTitle;
    const metricLabel = metric === "like" ? "点赞" : "收藏";

    await insertAppNotificationIdempotent(admin, {
      recipientId: authorId,
      notificationType: "post_milestone",
      entityId: milestoneId,
      postId,
      title: `作品「${shortTitle}」${metricLabel}突破 ${formatMilestoneCount(threshold)}！`,
    });

    return { triggered: true, milestoneId, threshold, value: count };
  } catch {
    return { triggered: false, reason: "error" };
  }
}

export async function evaluateCreatorDailyAutoEligibility(
  admin: SupabaseClient,
  creatorId: string,
  knownPostIds?: string[],
): Promise<{ daily30dViews: number; yesterdayViews: number; dailyAutoEligible: boolean }> {
  try {
    const yesterdayKey = getShanghaiYesterdayKey();
    const [y, m, d] = yesterdayKey.split("-").map(Number);
    const start30Key = new Date(Date.UTC(y, (m || 1) - 1, d || 1) - 29 * 86400_000)
      .toISOString()
      .slice(0, 10);

    const statsRes = await admin
      .from("creator_daily_stats")
      .select("stat_date,views")
      .eq("creator_id", creatorId)
      .gte("stat_date", start30Key)
      .lte("stat_date", yesterdayKey)
      .limit(60);

    let daily30dViews = 0;
    let yesterdayViews = 0;
    if (!statsRes.error && statsRes.data && statsRes.data.length > 0) {
      for (const row of statsRes.data) {
        const v = Number(row.views || 0);
        daily30dViews += v;
        if (String(row.stat_date) === yesterdayKey) {
          yesterdayViews = v;
        }
      }
      return {
        daily30dViews,
        yesterdayViews,
        dailyAutoEligible:
          daily30dViews >= DAILY_REPORT_AUTO_30D_VIEWS ||
          yesterdayViews >= DAILY_REPORT_AUTO_YESTERDAY_VIEWS,
      };
    }

    // Fallback: compute live from user_interactions when creator_daily_stats is empty or unmigrated.
    let postIds = knownPostIds;
    if (!postIds) {
      const postsRes = await admin
        .from("posts")
        .select("id")
        .eq("author_id", creatorId)
        .eq("status", "published")
        .limit(500);
      if (postsRes.error || !postsRes.data?.length) {
        return { daily30dViews: 0, yesterdayViews: 0, dailyAutoEligible: false };
      }
      postIds = postsRes.data.map((p) => String(p.id));
    }
    if (!postIds.length) {
      return { daily30dViews: 0, yesterdayViews: 0, dailyAutoEligible: false };
    }

    const { startIso: yStartIso, endIso: yEndIso } = shanghaiDayBoundsIso(yesterdayKey);
    const { startIso: start30Iso } = shanghaiDayBoundsIso(start30Key);

    const [views30Res, viewsYRes] = await Promise.all([
      admin
        .from("user_interactions")
        .select("post_id", { count: "exact", head: true })
        .in("post_id", postIds)
        .gte("opened_at", start30Iso)
        .lt("opened_at", yEndIso),
      admin
        .from("user_interactions")
        .select("post_id", { count: "exact", head: true })
        .in("post_id", postIds)
        .gte("opened_at", yStartIso)
        .lt("opened_at", yEndIso),
    ]);

    daily30dViews = Number(views30Res.count || 0);
    yesterdayViews = Number(viewsYRes.count || 0);
    return {
      daily30dViews,
      yesterdayViews,
      dailyAutoEligible:
        daily30dViews >= DAILY_REPORT_AUTO_30D_VIEWS ||
        yesterdayViews >= DAILY_REPORT_AUTO_YESTERDAY_VIEWS,
    };
  } catch {
    return { daily30dViews: 0, yesterdayViews: 0, dailyAutoEligible: false };
  }
}

export async function maybeDeliverCreatorDailyReport(params: {
  admin: SupabaseClient;
  creatorId: string;
  force?: boolean;
  includeMeta?: boolean;
}): Promise<DailyReportResult> {
  const dateKey = getShanghaiYesterdayKey();
  try {
    const { admin, creatorId, force = false, includeMeta = false } = params;
    const dedupKey = `creator_daily:${creatorId}:${dateKey}`;
    const entityId = deterministicNotificationEntityId(dedupKey);

    // Fast-path idempotency check before running heavier queries.
    const existingRes = await admin
      .from("app_notifications")
      .select("id")
      .eq("recipient_id", creatorId)
      .eq("notification_type", "creator_daily")
      .eq("entity_id", entityId)
      .maybeSingle();

    if (existingRes.error && isSchemaError(existingRes.error)) {
      return { delivered: false, reason: "schema_unavailable", dateKey };
    }
    if (existingRes.data?.id && !includeMeta) {
      return { delivered: false, reason: "already_delivered", dateKey };
    }

    const prefs = await loadCreatorNotificationPrefs(admin, creatorId);
    const mode = prefs.creatorDailyMode;

    if (existingRes.data?.id) {
      const eligibility = await evaluateCreatorDailyAutoEligibility(admin, creatorId);
      return {
        delivered: false,
        reason: "already_delivered",
        dateKey,
        mode,
        ...eligibility,
      };
    }

    // Never override explicit 'off'.
    if (mode === "off") {
      const eligibility = includeMeta
        ? await evaluateCreatorDailyAutoEligibility(admin, creatorId)
        : undefined;
      return {
        delivered: false,
        reason: "disabled",
        dateKey,
        mode,
        ...eligibility,
      };
    }

    const postsRes = await admin
      .from("posts")
      .select("id,title")
      .eq("author_id", creatorId)
      .eq("status", "published")
      .limit(500);

    if (postsRes.error || !postsRes.data?.length) {
      return {
        delivered: false,
        reason: "no_published_posts",
        dateKey,
        mode,
        daily30dViews: 0,
        yesterdayViews: 0,
        dailyAutoEligible: false,
      };
    }

    const posts = postsRes.data as Array<{ id: string; title: string }>;
    const postIds = posts.map((p) => String(p.id));
    const titleById = new Map(posts.map((p) => [String(p.id), String(p.title || "")]));

    const { startIso, endIso } = shanghaiDayBoundsIso(dateKey);

    const [eligibility, viewsInterRes, likesInterRes, savesRes, followsRes] = await Promise.all([
      evaluateCreatorDailyAutoEligibility(admin, creatorId, postIds),
      admin
        .from("user_interactions")
        .select("post_id")
        .in("post_id", postIds)
        .gte("opened_at", startIso)
        .lt("opened_at", endIso)
        .limit(5000),
      admin
        .from("user_interactions")
        .select("post_id")
        .in("post_id", postIds)
        .eq("liked", true)
        .gte("liked_at", startIso)
        .lt("liked_at", endIso)
        .limit(5000),
      admin
        .from("bookmarks")
        .select("post_id")
        .in("post_id", postIds)
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .limit(5000),
      admin
        .from("creator_follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("creator_id", creatorId)
        .gte("created_at", startIso)
        .lt("created_at", endIso),
    ]);

    const scoreByPost = new Map<string, number>();
    let views = 0;
    for (const row of viewsInterRes.data || []) {
      const pid = String(row.post_id);
      views += 1;
      scoreByPost.set(pid, (scoreByPost.get(pid) || 0) + 1);
    }
    let likes = 0;
    for (const row of likesInterRes.data || []) {
      const pid = String(row.post_id);
      likes += 1;
      scoreByPost.set(pid, (scoreByPost.get(pid) || 0) + 3);
    }
    let saves = 0;
    for (const row of savesRes.data || []) {
      const pid = String(row.post_id);
      saves += 1;
      scoreByPost.set(pid, (scoreByPost.get(pid) || 0) + 4);
    }
    const followers = Number(followsRes.count || 0);

    const effectiveYesterdayViews = Math.max(views, eligibility.yesterdayViews);
    const effective30dViews = Math.max(eligibility.daily30dViews, effectiveYesterdayViews);
    const dailyAutoEligible =
      effective30dViews >= DAILY_REPORT_AUTO_30D_VIEWS ||
      effectiveYesterdayViews >= DAILY_REPORT_AUTO_YESTERDAY_VIEWS;

    if (!force && mode === "auto" && !dailyAutoEligible) {
      return {
        delivered: false,
        reason: "auto_threshold_not_met",
        dateKey,
        mode,
        daily30dViews: effective30dViews,
        yesterdayViews: effectiveYesterdayViews,
        dailyAutoEligible,
      };
    }

    if (views + likes + saves + followers <= 0) {
      return {
        delivered: false,
        reason: "no_activity",
        dateKey,
        mode,
        daily30dViews: effective30dViews,
        yesterdayViews: effectiveYesterdayViews,
        dailyAutoEligible,
      };
    }

    let topPostId: string | null = null;
    let topPostTitle: string | null = null;
    const best = [...scoreByPost.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) {
      topPostId = best[0];
      const rawTitle = (titleById.get(best[0]) || "").trim();
      if (rawTitle) {
        topPostTitle = rawTitle.length > 14 ? `${rawTitle.slice(0, 14)}…` : rawTitle;
      }
    }

    const parts: string[] = [];
    if (views > 0) parts.push(`浏览 ${views}`);
    if (likes > 0) parts.push(`赞 ${likes}`);
    if (saves > 0) parts.push(`藏 ${saves}`);
    if (followers > 0) parts.push(`涨粉 ${followers}`);
    const topSegment = topPostTitle ? ` · Top「${topPostTitle}」` : "";
    const title = `昨日创作简报（${dateKey.slice(5)}）：${parts.join(" · ")}${topSegment}`;

    const inserted = await insertAppNotificationIdempotent(admin, {
      recipientId: creatorId,
      notificationType: "creator_daily",
      entityId,
      postId: topPostId,
      title,
    });

    return {
      delivered: inserted,
      reason: inserted ? undefined : "already_delivered",
      dateKey,
      mode,
      daily30dViews: effective30dViews,
      yesterdayViews: effectiveYesterdayViews,
      dailyAutoEligible,
      summary: {
        views,
        likes,
        saves,
        followers,
        topPostId,
        topPostTitle,
      },
    };
  } catch {
    return { delivered: false, reason: "error", dateKey };
  }
}
