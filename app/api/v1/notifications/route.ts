import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { officialNotificationId, officialNoticeIdFromNotificationId, pageMergedNotifications } from "@/lib/notifications";
import { markVisibleOfficialNoticesRead, userMembershipTier, type VisibleOfficialNotice } from "@/lib/server/official-notices";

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

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const admin = adminClient();
    const page = Math.max(1, Math.min(100, Number(req.nextUrl.searchParams.get("page")) || 1));
    const limit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 20));
    const fetchCount = page * limit;
    const [notifications, unreadCount, visibleNotices] = await Promise.all([
      db.from("app_notifications").select("id,actor_id,notification_type,entity_id,post_id,comment_id,title,created_at,read_at", { count: "exact" }).eq("recipient_id", user!.id).order("created_at", { ascending: false }).limit(fetchCount),
      db.from("app_notifications").select("id", { count: "exact", head: true }).eq("recipient_id", user!.id).is("read_at", null),
      userMembershipTier(db, user!.id).then((tier) => loadVisibleOfficialNoticesThrottled(admin, user!.id, tier, 100)),
    ]);
    dbError(notifications.error); dbError(unreadCount.error);
    const rows = notifications.data || [];
    const actorIds = [...new Set((rows || []).flatMap((row) => row.actor_id ? [row.actor_id] : []))];
    const postIds = [...new Set((rows || []).flatMap((row) => row.post_id ? [row.post_id] : []))];
    const [profiles, posts] = await Promise.all([
      actorIds.length ? db.from("profiles").select("id,nickname,avatar_url").in("id", actorIds) : Promise.resolve({ data: [], error: null }),
      postIds.length ? db.from("posts").select("id,client_id,title,cover_text,image_url,channel,content_type,created_at,status,is_demo").in("id", postIds) : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(profiles.error); dbError(posts.error);
    const profileById = new Map((profiles.data || []).map((item) => [item.id, item]));
    const postById = new Map((posts.data || []).map((item) => [item.id, presentNotificationPost(item as unknown as NotificationPostRow)]));
    const rawSocialItems = rows.map((row) => ({ ...row, actor: row.actor_id ? profileById.get(row.actor_id) || null : null, post: row.post_id ? postById.get(row.post_id) || null : null }));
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
      entity_id: notice.id,
      post_id: null,
      comment_id: null,
      title: notice.title,
      body: notice.body,
      image_url: notice.image_url,
      action_label: notice.action_label,
      action_url: notice.action_url,
      created_at: notice.delivered_at || notice.published_at,
      read_at: notice.read_at,
      actor: { id: null, nickname: "黑卡系统", avatar_url: null },
      post: null,
    }));
    return {
      items: pageMergedNotifications(socialItems, systemItems, page, limit),
      total: (notifications.count || 0) + systemItems.length,
      unread: (unreadCount.count || 0) + systemItems.filter((item) => !item.read_at).length,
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
