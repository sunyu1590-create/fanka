import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { loadVisibleOfficialNotices, markVisibleOfficialNoticesRead, userMembershipTier } from "@/lib/server/official-notices";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const admin = adminClient();
    const tier = await userMembershipTier(db, user!.id);
    const notices = await loadVisibleOfficialNotices(admin, user!.id, tier, 100);
    const items = notices.map((notice) => ({
      ...notice,
      delivered_at: notice.delivered_at,
      read_at: notice.read_at,
    }));
    return { items, unread: items.filter((item) => !item.read_at).length };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const admin = adminClient();
    const now = new Date().toISOString();
    if (body.id) {
      const id = uuid(body.id, "通知");
      const notice = await admin.from("official_notices").select("id,audience,target_user_id,published_at").eq("id", id).maybeSingle();
      dbError(notice.error);
      if (!notice.data) throw new ApiError(404, "官方通知不存在");
      const tier = await userMembershipTier(db, user!.id);
      const visible = notice.data.target_user_id === user!.id
        || (notice.data.target_user_id == null && ["all", tier].includes(String(notice.data.audience)));
      if (!visible) throw new ApiError(404, "官方通知不存在");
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
        return { read: true, count: 1 };
      }
      if (existing.data.read_at) return { read: true, count: 0 };
      const result = await admin.from("official_notice_recipients").update({ read_at: now }).eq("notice_id", id).eq("user_id", user!.id).is("read_at", null).select("notice_id");
      dbError(result.error);
      return { read: true, count: result.data?.length || 0 };
    }
    const tier = await userMembershipTier(db, user!.id);
    const count = await markVisibleOfficialNoticesRead(admin, user!.id, tier, now);
    return { read: true, count };
  });
}
