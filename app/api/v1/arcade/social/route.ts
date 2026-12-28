import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { STICKER_BY_ID } from "@/lib/arcade-catalog";
import { isMissingArcadeTable, pushInboxItem } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const view = req.nextUrl.searchParams.get("view") || "inbox";
    const admin = adminClient();

    if (view === "replies") {
      const bottleId = req.nextUrl.searchParams.get("bottleId") || "";
      if (!bottleId) return { replies: [] };
      const { data, error } = await admin
        .from("arcade_bottle_replies")
        .select("id,content,mood_sticker,created_at,author_id")
        .eq("bottle_id", bottleId)
        .order("created_at", { ascending: true })
        .limit(30);
      if (error && isMissingArcadeTable(error)) return { replies: [] };
      return {
        replies: (data || []).map((r) => ({
          id: String(r.id),
          content: String(r.content),
          moodSticker: String(r.mood_sticker || "mood-hug"),
          createdAt: String(r.created_at),
          isMine: Boolean(user && String(r.author_id) === user.id),
        })),
      };
    }

    if (view === "compliments") {
      if (!user) return { signedIn: false, received: [], sentCount: 0 };
      const [recRes, sentRes] = await Promise.all([
        admin
          .from("arcade_compliments")
          .select("id,content,mood_sticker,picked_at")
          .eq("picked_by", user.id)
          .order("picked_at", { ascending: false })
          .limit(12),
        admin
          .from("arcade_compliments")
          .select("id", { count: "exact", head: true })
          .eq("author_id", user.id),
      ]);
      if (recRes.error && isMissingArcadeTable(recRes.error)) {
        return { signedIn: true, received: [], sentCount: 0 };
      }
      return {
        signedIn: true,
        received: (recRes.data || []).map((c) => ({
          id: String(c.id),
          content: String(c.content),
          moodSticker: String(c.mood_sticker || "mood-cheer"),
          pickedAt: String(c.picked_at || ""),
        })),
        sentCount: Number(sentRes.count || 0),
      };
    }

    // Default: Unified Explore Inbox
    if (!user) return { signedIn: false, items: [], unreadCount: 0, syncSysNotify: true };
    const [inboxRes, profRes] = await Promise.all([
      admin
        .from("arcade_inbox")
        .select("id,kind,title,body,icon_path,href,is_read,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(40),
      admin
        .from("arcade_profiles")
        .select("sync_sys_notify")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);
    if (inboxRes.error && isMissingArcadeTable(inboxRes.error)) {
      return { signedIn: true, items: [], unreadCount: 0, syncSysNotify: true };
    }
    const items = inboxRes.data || [];
    return {
      signedIn: true,
      items,
      unreadCount: items.filter((i) => !i.is_read).length,
      syncSysNotify: profRes.data?.sync_sys_notify !== false,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const admin = adminClient();

    if (action === "reply_bottle") {
      const bottleId = String(body.bottleId || "").trim();
      const content = String(body.content || "").trim().slice(0, 60);
      const moodSticker = STICKER_BY_ID.has(String(body.moodSticker || "")) ? String(body.moodSticker) : "mood-hug";
      if (!bottleId || content.length < 2) throw new ApiError(400, "写一句暖心短回信吧");
      const { data: bottle } = await admin
        .from("arcade_drift_bottles")
        .select("id,author_id")
        .eq("id", bottleId)
        .maybeSingle();
      if (!bottle) throw new ApiError(404, "没找到这只漂流瓶");

      const { data: reply, error } = await admin
        .from("arcade_bottle_replies")
        .insert({
          bottle_id: bottleId,
          author_id: user.id,
          content,
          mood_sticker: moodSticker,
        })
        .select("id,content,mood_sticker,created_at")
        .single();
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "漂流瓶回信初始化中");
      if (error) throw new ApiError(500, "回信失败，请重试");

      if (String(bottle.author_id) !== user.id) {
        await pushInboxItem({
          userId: String(bottle.author_id),
          kind: "bottle_reply",
          title: "你的漂流瓶收到匿名回信",
          body: content,
          iconPath: "/images/explore/props/prop-letter.webp",
          href: "/explore/bottles",
        });
      }
      return {
        reply: {
          id: String(reply.id),
          content: String(reply.content),
          moodSticker: String(reply.mood_sticker),
          createdAt: String(reply.created_at),
          isMine: true,
        },
        notice: "已悄悄塞入匿名回信",
      };
    }

    if (action === "send_compliment") {
      const content = String(body.content || "").trim().slice(0, 60);
      const moodSticker = STICKER_BY_ID.has(String(body.moodSticker || "")) ? String(body.moodSticker) : "mood-cheer";
      if (content.length < 3) throw new ApiError(400, "多写几个字，把温柔送得更满一点");
      const { error } = await admin.from("arcade_compliments").insert({
        author_id: user.id,
        content,
        mood_sticker: moodSticker,
      });
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "夸夸信箱初始化中");
      if (error) throw new ApiError(500, "投递失败，请重试");
      return { notice: "已投进匿名夸夸信箱！" };
    }

    if (action === "pick_compliment") {
      const { data: avail, error } = await admin
        .from("arcade_compliments")
        .select("id,content,mood_sticker")
        .is("picked_by", null)
        .neq("author_id", user.id)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error && isMissingArcadeTable(error)) throw new ApiError(503, "夸夸信箱初始化中");
      if (!avail || !avail.length) {
        return {
          compliment: {
            id: "preset",
            content: "你认真把生活过成喜欢模样的样子，其实一直都很耀眼。",
            moodSticker: "mood-sun",
            pickedAt: new Date().toISOString(),
          },
          notice: "拆开一封今日特别夸夸",
        };
      }
      const picked = avail[0];
      const nowIso = new Date().toISOString();
      const { data: claimed, error: claimErr } = await admin
        .from("arcade_compliments")
        .update({ picked_by: user.id, picked_at: nowIso })
        .eq("id", picked.id)
        .is("picked_by", null)
        .select("id,content,mood_sticker,picked_at")
        .maybeSingle();
      if (claimErr) throw new ApiError(500, "拆信失败，请重试");
      if (!claimed) throw new ApiError(409, "慢了一步，这封夸夸刚被别人拆走了，再试试吧");
      return {
        compliment: {
          id: String(claimed.id),
          content: String(claimed.content),
          moodSticker: String(claimed.mood_sticker || "mood-cheer"),
          pickedAt: String(claimed.picked_at || nowIso),
        },
        notice: "拆开一封陌生人的夸夸信！",
      };
    }

    if (action === "mark_read") {
      await admin
        .from("arcade_inbox")
        .update({ is_read: true })
        .eq("user_id", user.id)
        .eq("is_read", false);
      return { ok: true, notice: "已全部标为已读" };
    }

    if (action === "clear_read") {
      await admin
        .from("arcade_inbox")
        .delete()
        .eq("user_id", user.id)
        .eq("is_read", true);
      return { ok: true, notice: "已清理已读消息" };
    }

    if (action === "toggle_sync_notify") {
      const enabled = Boolean(body.enabled);
      await admin
        .from("arcade_profiles")
        .upsert({ user_id: user.id, sync_sys_notify: enabled, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      return { syncSysNotify: enabled, notice: enabled ? "已开启同步至主站与 APP 通知" : "探索动态将仅保留在乐园信箱" };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
