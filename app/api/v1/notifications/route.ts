import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  SYSTEM_NOTIFICATION_TYPES,
  normalizeNotificationTab,
  officialNotificationId,
  officialNoticeIdFromNotificationId,
  pageMergedNotifications,
  type NotificationCategory,
  type NotificationTab,
  type NotificationUnreadCounts,
} from "@/lib/notifications";
import { markVisibleOfficialNoticesRead, userMembershipTier, type VisibleOfficialNotice } from "@/lib/server/official-notices";
import {
  CREATOR_NOTIFICATION_TYPES,
  maybeDeliverCreatorDailyReport,
  milestoneBadgeLabel,
  type MilestoneMetric,
} from "@/lib/server/creator-notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NOTICE_FIELDS = "id,title,body,image_url,action_label,action_url,audience,target_user_id,published_at";
const RECEIPT_UPSERT_THROTTLE_MS = 60_000;
const RECEIPT_THROTTLE_MAX_USERS = 2_000;
const MAX_BATCH_READ_IDS = 100;
const lastNoticeReceiptUpsertAt = new Map<string, number>();

type NoticeRow = Omit<VisibleOfficialNotice, "delivered_at" | "read_at">;
type NotificationPostRow = {
  id: string;
  client_id: number;
  title: string;
  cover_text: string | null;
  image_url: string | null;
  channel: string | null;
  content_type: string | null;
  created_at: string;
  status: string | null;
  is_demo: boolean | null;
};

async function loadVisibleOfficialNoticesThrottled(
  admin: ReturnType<typeof adminClient>,
  userId: string,
  tier: string | null,
  limit = 100,
): Promise<VisibleOfficialNotice[]> {
  const normalizedTier = (tier || "free").toLowerCase();
  const audiences = [...new Set(["all", normalizedTier])];
  const [broadcast, targeted] = await Promise.all([
    admin.from("official_notices").select(NOTICE_FIELDS).is("target_user_id", null).in("audience", audiences).order("published_at", { ascending: false }).limit(limit),
    admin.from("official_notices").select(NOTICE_FIELDS).eq("target_user_id", userId).order("published_at", { ascending: false }).limit(limit),
  ]);
  dbError(broadcast.error);
  dbError(targeted.error);
  const byId = new Map<string, NoticeRow>();
  for (const row of [...((targeted.data || []) as NoticeRow[]), ...((broadcast.data || []) as NoticeRow[])]) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  const notices = [...byId.values()]
    .sort((left, right) => Date.parse(right.published_at) - Date.parse(left.published_at))
    .slice(0, limit);
  if (!notices.length) return [];

  const ids = notices.map((notice) => notice.id);
  const receipts = await admin
    .from("official_notice_recipients")
    .select("notice_id,delivered_at,read_at")
    .eq("user_id", userId)
    .in("notice_id", ids);
  dbError(receipts.error);
  const receiptById = new Map(
    ((receipts.data || []) as Array<{ notice_id: string; delivered_at: string | null; read_at: string | null }>)
      .map((row) => [row.notice_id, row]),
  );

  const missing = notices.filter((notice) => !receiptById.has(notice.id));
  if (missing.length) {
    const now = Date.now();
    const last = lastNoticeReceiptUpsertAt.get(userId) || 0;
    if (now - last >= RECEIPT_UPSERT_THROTTLE_MS) {
      if (lastNoticeReceiptUpsertAt.size >= RECEIPT_THROTTLE_MAX_USERS) {
        const oldest = lastNoticeReceiptUpsertAt.keys().next().value;
        if (oldest !== undefined) lastNoticeReceiptUpsertAt.delete(oldest);
      }
      lastNoticeReceiptUpsertAt.set(userId, now);
      const rows = missing.map((notice) => ({
        notice_id: notice.id,
        user_id: userId,
        delivered_at: notice.published_at,
      }));
      void Promise.resolve(
        admin.from("official_notice_recipients").upsert(rows, { onConflict: "notice_id,user_id", ignoreDuplicates: true }),
      ).then(() => {}, () => {});
    }
  }

  return notices.map((notice) => {
    const receipt = receiptById.get(notice.id);
    return {
      ...notice,
      delivered_at: receipt?.delivered_at || notice.published_at,
      read_at: receipt?.read_at ?? null,
    };
  });
}

async function loadUnreadOfficialNoticeCount(
  admin: ReturnType<typeof adminClient>,
  userId: string,
  tier: string | null,
  limit = 100,
): Promise<number> {
  const normalizedTier = (tier || "free").toLowerCase();
  const audiences = [...new Set(["all", normalizedTier])];
  const [broadcast, targeted] = await Promise.all([
    admin.from("official_notices").select("id,published_at").is("target_user_id", null).in("audience", audiences).order("published_at", { ascending: false }).limit(limit),
    admin.from("official_notices").select("id,published_at").eq("target_user_id", userId).order("published_at", { ascending: false }).limit(limit),
  ]);
  dbError(broadcast.error);
  dbError(targeted.error);
  const byId = new Map<string, string>();
  for (const row of [
    ...((targeted.data || []) as Array<{ id: string; published_at: string }>),
    ...((broadcast.data || []) as Array<{ id: string; published_at: string }>),
  ]) {
    if (!byId.has(row.id)) byId.set(row.id, row.published_at);
  }
  const ids = [...byId.entries()]
    .sort((left, right) => Date.parse(right[1]) - Date.parse(left[1]))
    .slice(0, limit)
    .map(([id]) => id);
  if (!ids.length) return 0;

  const readReceipts = await admin
    .from("official_notice_recipients")
    .select("notice_id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("notice_id", ids)
    .not("read_at", "is", null);
  dbError(readReceipts.error);
  return Math.max(0, ids.length - (readReceipts.count || 0));
}

function presentNotificationPost(row: NotificationPostRow) {
  const title = String(row.title || "");
  return {
    id: Number(row.client_id),
    cloudId: row.id,
    title,
    cover: row.cover_text || title.slice(0, 12),
    image: row.image_url || undefined,
    channel: row.channel || "community",
    contentType: row.content_type || "community_post",
    date: row.created_at ? row.created_at.slice(0, 10) : "",
    isDemo: Boolean(row.is_demo),
    status: row.status || "published",
  };
}

type PosterMode = "fan_milestone" | "post_milestone";
type MilestoneRow = {
  id: string;
  post_id: string | null;
  metric: MilestoneMetric;
  threshold: number;
  value_at_trigger: number;
  created_at: string;
};

const CREATOR_TYPE_SET = new Set<string>(CREATOR_NOTIFICATION_TYPES);
const SYSTEM_TYPE_SET = new Set<string>(SYSTEM_NOTIFICATION_TYPES);
const NON_INTERACTION_TYPES = [...new Set<string>([...CREATOR_NOTIFICATION_TYPES, ...SYSTEM_NOTIFICATION_TYPES])];
const NON_INTERACTION_IN_FILTER = `(${NON_INTERACTION_TYPES.join(",")})`;
const POST_LINK_TYPE_SET = new Set<string>([
  "creator_post",
  "topic_post",
  "series_post",
  "series_urge",
  "comment",
  "reply",
  "mention",
  "like",
  "bookmark",
]);

function notificationCategory(type: string): NotificationCategory {
  if (CREATOR_TYPE_SET.has(type)) return "creator";
  if (SYSTEM_TYPE_SET.has(type)) return "system";
  return "interaction";
}

function applyTabFilter<T extends { in: (column: string, values: readonly string[]) => T; not: (column: string, operator: string, value: string) => T }>(
  query: T,
  tab: NotificationTab,
): T {
  if (tab === "creator") {
    return query.in("notification_type", [...CREATOR_NOTIFICATION_TYPES]);
  }
  if (tab === "system") {
    return query.in("notification_type", [...SYSTEM_NOTIFICATION_TYPES]);
  }
  if (tab === "interaction") {
    return query.not("notification_type", "in", NON_INTERACTION_IN_FILTER);
  }
  return query;
}

async function computeUnreadCounts(
  db: ReturnType<typeof adminClient>,
  admin: ReturnType<typeof adminClient>,
  userId: string,
  tier: string,
  preloadedOfficialUnread?: number,
): Promise<NotificationUnreadCounts> {
  const [systemAppUnread, interactionUnread, creatorUnread, officialUnread] = await Promise.all([
    db
      .from("app_notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", userId)
      .in("notification_type", [...SYSTEM_NOTIFICATION_TYPES])
      .is("read_at", null),
    db
      .from("app_notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", userId)
      .not("notification_type", "in", NON_INTERACTION_IN_FILTER)
      .is("read_at", null),
    db
      .from("app_notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", userId)
      .in("notification_type", [...CREATOR_NOTIFICATION_TYPES])
      .is("read_at", null),
    preloadedOfficialUnread !== undefined
      ? Promise.resolve(preloadedOfficialUnread)
      : loadUnreadOfficialNoticeCount(admin, userId, tier, 100),
  ]);
  dbError(systemAppUnread.error);
  dbError(interactionUnread.error);
  dbError(creatorUnread.error);

  const system = (systemAppUnread.count || 0) + Math.max(0, officialUnread);
  const interaction = interactionUnread.count || 0;
  const creator = creatorUnread.count || 0;
  return {
    all: system + interaction + creator,
    system,
    interaction,
    creator,
  };
}

function parseThresholdFromTitle(title: string): number | undefined {
  const m = /突破\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(万)?/.exec(title || "");
  if (!m) return undefined;
  const num = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.round(m[2] ? num * 10000 : num);
}

function buildPosterEnrichment(
  row: { notification_type: string; entity_id: string; post_id: string | null; title: string; created_at: string },
  milestone: MilestoneRow | undefined,
): {
  posterMode?: PosterMode;
  posterParams?: {
    mode: PosterMode;
    milestoneId?: string;
    postId?: string;
    metric: MilestoneMetric;
    threshold?: number;
    valueAtTrigger?: number;
    achievedAt?: string;
    badgeLabel?: string;
  };
  actionUrl: string | null;
  actionLabel?: string | null;
} {
  const type = row.notification_type;
  if (type === "fan_milestone" || type === "post_milestone") {
    const mode: PosterMode = type;
    const metric: MilestoneMetric = milestone?.metric
      || (mode === "fan_milestone"
        ? "followers"
        : (row.title.includes("收藏") ? "save" : "like"));
    const threshold = milestone?.threshold ?? parseThresholdFromTitle(row.title);
    const postId = milestone?.post_id || row.post_id || undefined;
    const qs = new URLSearchParams({ mode });
    if (milestone?.id) qs.set("milestoneId", milestone.id);
    if (postId) qs.set("postId", postId);
    qs.set("metric", metric);
    if (threshold) qs.set("threshold", String(threshold));
    return {
      posterMode: mode,
      posterParams: {
        mode,
        ...(milestone?.id ? { milestoneId: milestone.id } : {}),
        ...(postId ? { postId } : {}),
        metric,
        ...(threshold ? { threshold } : {}),
        ...(milestone ? { valueAtTrigger: milestone.value_at_trigger, achievedAt: milestone.created_at } : { achievedAt: row.created_at }),
        ...(threshold ? { badgeLabel: milestoneBadgeLabel(metric, threshold) } : {}),
      },
      actionUrl: `/explore/poster?${qs.toString()}`,
      actionLabel: "生成纪念海报",
    };
  }
  if (type === "creator_incentive") {
    return { actionUrl: "/creator?tab=analytics&sub=rewards", actionLabel: "查看激励明细" };
  }
  if (type === "creator_daily") {
    return { actionUrl: "/creator?tab=analytics&sub=overview", actionLabel: "查看创作日报" };
  }
  return { actionUrl: null };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const admin = adminClient();
    const tab = normalizeNotificationTab(req.nextUrl.searchParams.get("tab"));
    const includeOfficial = tab === "all" || tab === "system";
    const page = Math.max(1, Math.min(100, Number(req.nextUrl.searchParams.get("page")) || 1));
    const limit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 20));
    const fetchCount = page * limit;

    // Fast-path daily report delivery check (1 indexed lookup once already sent today).
    try {
      await maybeDeliverCreatorDailyReport({ admin, creatorId: user!.id });
    } catch {
      // Never break notification listing on daily report errors.
    }

    const baseQuery = db
      .from("app_notifications")
      .select("id,actor_id,notification_type,entity_id,post_id,comment_id,title,created_at,read_at", { count: "exact" })
      .eq("recipient_id", user!.id);
    const listQuery = applyTabFilter(baseQuery, tab)
      .order("created_at", { ascending: false })
      .limit(fetchCount);

    const tierPromise = userMembershipTier(db, user!.id);
    const [notifications, visibleNotices, tier] = await Promise.all([
      listQuery,
      includeOfficial
        ? tierPromise.then((t) => loadVisibleOfficialNoticesThrottled(admin, user!.id, t, 100))
        : Promise.resolve([] as VisibleOfficialNotice[]),
      tierPromise,
    ]);
    dbError(notifications.error);

    const unreadCountsPromise = computeUnreadCounts(
      db,
      admin,
      user!.id,
      tier,
      includeOfficial ? visibleNotices.filter((item) => !item.read_at).length : undefined,
    );

    const rows = notifications.data || [];
    const actorIds = [...new Set(rows.flatMap((row) => row.actor_id ? [row.actor_id] : []))];
    const postIds = [...new Set(rows.flatMap((row) => row.post_id ? [row.post_id] : []))];
    const milestoneIds = [...new Set(
      rows
        .filter((row) => (row.notification_type === "fan_milestone" || row.notification_type === "post_milestone") && row.entity_id)
        .map((row) => String(row.entity_id)),
    )];

    const [profiles, posts, milestonesRes, unreadCounts] = await Promise.all([
      actorIds.length ? db.from("profiles").select("id,nickname,avatar_url").in("id", actorIds) : Promise.resolve({ data: [], error: null }),
      postIds.length ? db.from("posts").select("id,client_id,title,cover_text,image_url,channel,content_type,created_at,status,is_demo").in("id", postIds) : Promise.resolve({ data: [], error: null }),
      milestoneIds.length
        ? admin.from("creator_milestones").select("id,post_id,metric,threshold,value_at_trigger,created_at").in("id", milestoneIds).then((r) => r, () => ({ data: [], error: null }))
        : Promise.resolve({ data: [], error: null }),
      unreadCountsPromise,
    ]);
    dbError(profiles.error);
    dbError(posts.error);
    const profileById = new Map((profiles.data || []).map((item) => [item.id, item]));
    const postById = new Map((posts.data || []).map((item) => [item.id, presentNotificationPost(item as unknown as NotificationPostRow)]));
    const milestoneById = new Map<string, MilestoneRow>();
    if (!milestonesRes.error && Array.isArray(milestonesRes.data)) {
      for (const m of milestonesRes.data as MilestoneRow[]) {
        milestoneById.set(String(m.id), m);
      }
    }

    const rawSocialItems = rows.map((row) => {
      const post = row.post_id ? postById.get(row.post_id) || null : null;
      const category = notificationCategory(row.notification_type);
      const enrichment = buildPosterEnrichment(row, milestoneById.get(String(row.entity_id)));
      const fallbackActionUrl = POST_LINK_TYPE_SET.has(row.notification_type) && post
        ? `/?post=${post.id}`
        : null;
      return {
        ...row,
        category,
        actionUrl: enrichment.actionUrl ?? fallbackActionUrl,
        actionLabel: enrichment.actionLabel ?? null,
        ...(enrichment.posterMode ? { posterMode: enrichment.posterMode } : {}),
        ...(enrichment.posterParams ? { posterParams: enrichment.posterParams } : {}),
        actor: row.actor_id ? profileById.get(row.actor_id) || null : null,
        post,
      };
    });
    const seenEngagement = new Set<string>();
    const socialItems = rawSocialItems.filter((item) => {
      if ((item.notification_type === "like" || item.notification_type === "bookmark") && item.actor_id && item.post_id) {
        const day = String(item.created_at || "").slice(0, 10);
        const dedupKey = `${item.notification_type}:${item.actor_id}:${item.post_id}:${day}`;
        if (seenEngagement.has(dedupKey)) return false;
        seenEngagement.add(dedupKey);
      }
      return true;
    });
    const systemItems = includeOfficial
      ? visibleNotices.map((notice) => ({
          id: officialNotificationId(notice.id),
          actor_id: null,
          notification_type: "system_announcement" as const,
          category: "system" as const,
          entity_id: notice.id,
          post_id: null,
          comment_id: null,
          title: notice.title,
          body: notice.body,
          image_url: notice.image_url,
          action_label: notice.action_label,
          action_url: notice.action_url,
          actionLabel: notice.action_label,
          actionUrl: notice.action_url || null,
          created_at: notice.delivered_at || notice.published_at,
          read_at: notice.read_at,
          actor: { id: null, nickname: "黑卡系统", avatar_url: null },
          post: null,
        }))
      : [];

    return {
      items: pageMergedNotifications(socialItems, systemItems, page, limit),
      total: (notifications.count || 0) + systemItems.length,
      unread: unreadCounts.all,
      unreadCounts,
      creatorUnread: unreadCounts.creator,
      tab,
      page,
      limit,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const admin = adminClient();
    const now = new Date().toISOString();

    if (body.action === "read_all") {
      const tab = normalizeNotificationTab(typeof body.tab === "string" ? body.tab : "all");
      const tier = await userMembershipTier(db, user!.id);
      const shouldMarkOfficial = tab === "all" || tab === "system";
      const socialUpdateBase = db
        .from("app_notifications")
        .update({ read_at: now })
        .eq("recipient_id", user!.id)
        .is("read_at", null);
      const [social, officialUpdated] = await Promise.all([
        applyTabFilter(socialUpdateBase, tab).select("id"),
        shouldMarkOfficial ? markVisibleOfficialNoticesRead(admin, user!.id, tier, now) : Promise.resolve(0),
      ]);
      dbError(social.error);
      const unreadCounts = await computeUnreadCounts(db, admin, user!.id, tier, shouldMarkOfficial ? 0 : undefined);
      return {
        updated: (social.data?.length || 0) + officialUpdated,
        tab,
        unreadCounts,
      };
    }

    if (body.action === "read") {
      const isBatch = Array.isArray(body.ids);
      const rawIds: string[] = isBatch
        ? [...new Set(
            (body.ids as unknown[])
              .filter((v): v is string => typeof v === "string")
              .map((v) => v.trim())
              .filter(Boolean),
          )].slice(0, MAX_BATCH_READ_IDS)
        : [typeof body.id === "string" ? body.id.trim() : ""].filter(Boolean);

      if (rawIds.length === 0) {
        throw new ApiError(400, "通知ID无效");
      }

      const officialIds: string[] = [];
      const appIds: string[] = [];
      for (const rawId of rawIds) {
        const noticeId = officialNoticeIdFromNotificationId(rawId);
        if (noticeId !== null) {
          officialIds.push(uuid(noticeId, "通知"));
        } else {
          appIds.push(uuid(rawId, "通知"));
        }
      }

      const tier = await userMembershipTier(db, user!.id);
      let updatedCount = 0;

      if (officialIds.length > 0) {
        if (!isBatch && officialIds.length === 1) {
          const id = officialIds[0];
          const notice = await admin.from("official_notices").select("id,audience,target_user_id,published_at").eq("id", id).maybeSingle();
          dbError(notice.error);
          if (!notice.data) throw new ApiError(404, "通知不存在");
          const visible = notice.data.target_user_id === user!.id
            || (notice.data.target_user_id == null && ["all", tier].includes(String(notice.data.audience)));
          if (!visible) throw new ApiError(404, "通知不存在");
          const existing = await admin.from("official_notice_recipients").select("read_at").eq("notice_id", id).eq("user_id", user!.id).maybeSingle();
          dbError(existing.error);
          if (!existing.data) {
            const inserted = await admin.from("official_notice_recipients").upsert({
              notice_id: id,
              user_id: user!.id,
              delivered_at: notice.data.published_at || now,
              read_at: now,
            }, { onConflict: "notice_id,user_id" });
            dbError(inserted.error);
            updatedCount += 1;
          } else if (!existing.data.read_at) {
            const updated = await admin.from("official_notice_recipients").update({ read_at: now }).eq("notice_id", id).eq("user_id", user!.id).is("read_at", null).select("notice_id").maybeSingle();
            dbError(updated.error);
            if (updated.data) updatedCount += 1;
          }
        } else {
          const notices = await admin
            .from("official_notices")
            .select("id,audience,target_user_id,published_at")
            .in("id", officialIds);
          dbError(notices.error);
          const visibleNotices = ((notices.data || []) as Array<{
            id: string;
            audience: string;
            target_user_id: string | null;
            published_at: string | null;
          }>).filter((notice) =>
            notice.target_user_id === user!.id
            || (notice.target_user_id == null && ["all", tier].includes(String(notice.audience))),
          );
          if (visibleNotices.length > 0) {
            const visibleIds = visibleNotices.map((n) => n.id);
            const existing = await admin
              .from("official_notice_recipients")
              .select("notice_id,read_at")
              .eq("user_id", user!.id)
              .in("notice_id", visibleIds);
            dbError(existing.error);
            const existingById = new Map(
              ((existing.data || []) as Array<{ notice_id: string; read_at: string | null }>)
                .map((row) => [row.notice_id, row.read_at]),
            );
            const toInsert = visibleNotices
              .filter((n) => !existingById.has(n.id))
              .map((n) => ({
                notice_id: n.id,
                user_id: user!.id,
                delivered_at: n.published_at || now,
                read_at: now,
              }));
            const toUpdateIds = visibleIds.filter((id) => existingById.has(id) && !existingById.get(id));
            if (toInsert.length > 0) {
              const ins = await admin
                .from("official_notice_recipients")
                .upsert(toInsert, { onConflict: "notice_id,user_id" });
              dbError(ins.error);
              updatedCount += toInsert.length;
            }
            if (toUpdateIds.length > 0) {
              const upd = await admin
                .from("official_notice_recipients")
                .update({ read_at: now })
                .eq("user_id", user!.id)
                .in("notice_id", toUpdateIds)
                .is("read_at", null)
                .select("notice_id");
              dbError(upd.error);
              updatedCount += upd.data?.length || 0;
            }
          }
        }
      }

      if (appIds.length > 0) {
        const { data, error } = await db
          .from("app_notifications")
          .update({ read_at: now })
          .eq("recipient_id", user!.id)
          .in("id", appIds)
          .is("read_at", null)
          .select("id");
        dbError(error);
        updatedCount += data?.length || 0;
      }

      const unreadCounts = await computeUnreadCounts(db, admin, user!.id, tier);
      return {
        updated: isBatch ? updatedCount : updatedCount > 0,
        unreadCounts,
      };
    }

    throw new ApiError(400, "通知操作无效");
  });
}
