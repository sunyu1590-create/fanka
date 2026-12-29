import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { officialNotificationId, officialNoticeIdFromNotificationId, pageMergedNotifications } from "@/lib/notifications";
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

type NotificationCategory = "creator" | "interaction" | "system";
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
const SYSTEM_TYPE_SET = new Set<string>([
  "system_announcement",
  "moderation",
  "post_rejected",
  "appeal_result",
  "help_resolved",
  "help_expiring_24h",
  "help_expiring_2h",
  "help_expired",
  "app_linked",
  "support_reply",
  "explore_arcade",
]);
const POST_LINK_TYPE_SET = new Set<string>([
  "creator_post",
  "topic_post",
  "series_post",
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
    const rawTab = (req.nextUrl.searchParams.get("tab") || "all").trim().toLowerCase();
    const tab = rawTab === "creator" ? "creator" : rawTab === "interaction" ? "interaction" : "all";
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
    const listQuery = (tab === "creator"
      ? baseQuery.in("notification_type", [...CREATOR_NOTIFICATION_TYPES])
      : tab === "interaction"
        ? baseQuery.not("notification_type", "in", `(${CREATOR_NOTIFICATION_TYPES.join(",")})`)
        : baseQuery)
      .order("created_at", { ascending: false })
      .limit(fetchCount);

    const [notifications, unreadCount, creatorUnreadCount, visibleNotices] = await Promise.all([
      listQuery,
      db.from("app_notifications").select("id", { count: "exact", head: true }).eq("recipient_id", user!.id).is("read_at", null),
      db.from("app_notifications").select("id", { count: "exact", head: true }).eq("recipient_id", user!.id).in("notification_type", [...CREATOR_NOTIFICATION_TYPES]).is("read_at", null),
      tab === "creator" || tab === "interaction"
        ? Promise.resolve([] as VisibleOfficialNotice[])
        : userMembershipTier(db, user!.id).then((tier) => loadVisibleOfficialNoticesThrottled(admin, user!.id, tier, 100)),
    ]);
    dbError(notifications.error); dbError(unreadCount.error); dbError(creatorUnreadCount.error);
    const rows = notifications.data || [];
    const actorIds = [...new Set((rows || []).flatMap((row) => row.actor_id ? [row.actor_id] : []))];
    const postIds = [...new Set((rows || []).flatMap((row) => row.post_id ? [row.post_id] : []))];
    const milestoneIds = [...new Set(
      rows
        .filter((row) => (row.notification_type === "fan_milestone" || row.notification_type === "post_milestone") && row.entity_id)
        .map((row) => String(row.entity_id)),
    )];

    const [profiles, posts, milestonesRes] = await Promise.all([
      actorIds.length ? db.from("profiles").select("id,nickname,avatar_url").in("id", actorIds) : Promise.resolve({ data: [], error: null }),
      postIds.length ? db.from("posts").select("id,client_id,title,cover_text,image_url,channel,content_type,created_at,status,is_demo").in("id", postIds) : Promise.resolve({ data: [], error: null }),
      milestoneIds.length
        ? admin.from("creator_milestones").select("id,post_id,metric,threshold,value_at_trigger,created_at").in("id", milestoneIds).then((r) => r, () => ({ data: [], error: null }))
        : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(profiles.error); dbError(posts.error);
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
    const systemItems = visibleNotices.map((notice) => ({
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
    }));
    const creatorUnread = creatorUnreadCount.count || 0;
    const totalUnread = (unreadCount.count || 0) + (tab === "creator" ? 0 : systemItems.filter((item) => !item.read_at).length);
    return {
      items: pageMergedNotifications(socialItems, systemItems, page, limit),
      total: (notifications.count || 0) + systemItems.length,
      unread: tab === "creator" ? creatorUnread : totalUnread,
      creatorUnread,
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
      const [social, officialUpdated] = await Promise.all([
        db.from("app_notifications").update({ read_at: now }).eq("recipient_id", user!.id).is("read_at", null).select("id"),
        userMembershipTier(db, user!.id).then((tier) => markVisibleOfficialNoticesRead(admin, user!.id, tier, now)),
      ]);
      dbError(social.error);
      return { updated: (social.data?.length || 0) + officialUpdated };
    }
    if (body.action === "read") {
      const rawId = typeof body.id === "string" ? body.id : "";
      const noticeId = officialNoticeIdFromNotificationId(rawId);
      if (noticeId !== null) {
        const id = uuid(noticeId, "通知");
        const notice = await admin.from("official_notices").select("id,audience,target_user_id,published_at").eq("id", id).maybeSingle();
        dbError(notice.error);
        if (!notice.data) throw new ApiError(404, "通知不存在");
        const tier = await userMembershipTier(db, user!.id);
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
          return { updated: true };
        }
        if (existing.data.read_at) return { updated: false };
        const updated = await admin.from("official_notice_recipients").update({ read_at: now }).eq("notice_id", id).eq("user_id", user!.id).is("read_at", null).select("notice_id").maybeSingle();
        dbError(updated.error);
        return { updated: Boolean(updated.data) };
      }
      const id = uuid(rawId, "通知");
      const { data, error } = await db.from("app_notifications").update({ read_at: now }).eq("id", id).eq("recipient_id", user!.id).is("read_at", null).select("id").maybeSingle();
      dbError(error);
      return { updated: Boolean(data) };
    }
    throw new ApiError(400, "通知操作无效");
  });
}
