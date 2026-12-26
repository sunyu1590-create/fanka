import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";
import { STICKER_BY_ID } from "@/lib/arcade-catalog";
import { isMissingArcadeTable } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const admin = adminClient();
    const { data: bottles, error } = await admin
      .from("arcade_drift_bottles")
      .select("id,author_id,content,mood_sticker,post_client_id,post_title,created_date,created_at")
      .order("created_at", { ascending: false })
      .limit(24);

    if (error && isMissingArcadeTable(error)) {
      return { signedIn: Boolean(user), bottles: [], chainReactions: {}, migrationReady: false };
    }

    const bottleIds = (bottles || []).map((b) => String(b.id));
    const reactionMap: Record<string, Array<{ stickerId: string; count: number; mine: boolean }>> = {};

    if (bottleIds.length) {
      const { data: reacts } = await admin
        .from("arcade_reactions")
        .select("target_id,sticker_id,user_id")
        .eq("target_type", "bottle")
        .in("target_id", bottleIds);
      const tally = new Map<string, Map<string, { count: number; mine: boolean }>>();
      for (const r of reacts || []) {
        const tid = String(r.target_id);
        const sid = String(r.sticker_id);
        if (!tally.has(tid)) tally.set(tid, new Map());
        const m = tally.get(tid)!;
        const cur = m.get(sid) || { count: 0, mine: false };
        cur.count += 1;
        if (user && String(r.user_id) === user.id) cur.mine = true;
        m.set(sid, cur);
      }
      for (const [tid, m] of tally.entries()) {
        reactionMap[tid] = [...m.entries()].map(([stickerId, info]) => ({ stickerId, ...info }));
      }
    }

    return {
      signedIn: Boolean(user),
      migrationReady: true,
      bottles: (bottles || []).map((b) => ({
        id: String(b.id),
        isMine: Boolean(user && String(b.author_id) === user.id),
        content: String(b.content),
        moodSticker: String(b.mood_sticker || "mood-smile"),
        postClientId: b.post_client_id ? Number(b.post_client_id) : null,
        postTitle: b.post_title ? String(b.post_title) : null,
        createdDate: String(b.created_date || ""),
        reactions: reactionMap[String(b.id)] || [],
      })),
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "toss");
    const admin = adminClient();

    if (action === "react") {
      const targetType = body.targetType === "chain" ? "chain" : "bottle";
      const targetId = String(body.targetId || "").trim().slice(0, 80);
      const stickerId = String(body.stickerId || "mood-hug");
      if (!targetId) throw new ApiError(400, "缺少目标");
      if (!STICKER_BY_ID.has(stickerId)) throw new ApiError(400, "无效的贴纸");

      const existing = await admin
        .from("arcade_reactions")
        .select("id")
        .eq("target_type", targetType)
        .eq("target_id", targetId)
        .eq("user_id", user.id)
        .eq("sticker_id", stickerId)
        .maybeSingle();

      if (existing.error && isMissingArcadeTable(existing.error)) {
        throw new ApiError(503, "贴纸回应功能初始化中");
      }

      if (existing.data) {
        await admin.from("arcade_reactions").delete().eq("id", existing.data.id);
        return { toggled: false, notice: "已收回贴纸" };
      }
      await admin.from("arcade_reactions").insert({
        target_type: targetType,
        target_id: targetId,
        user_id: user.id,
        sticker_id: stickerId,
      });
      return { toggled: true, notice: "已盖上 3D 回应贴纸" };
    }

    const content = String(body.content || "").trim().slice(0, 80);
    if (content.length < 2) throw new ApiError(400, "写下两句小心事再扔出去吧");
    const moodSticker = STICKER_BY_ID.has(String(body.moodSticker || ""))
      ? String(body.moodSticker)
      : "mood-smile";
    const postClientId = body.postClientId ? Number(body.postClientId) : null;
    const postTitle = body.postTitle ? String(body.postTitle).slice(0, 32) : null;
    const today = bjDateString();

    const { count } = await admin
      .from("arcade_drift_bottles")
      .select("id", { count: "exact", head: true })
      .eq("author_id", user.id)
      .eq("created_date", today);
    if ((count || 0) >= 3) throw new ApiError(400, "今天已经扔满 3 只漂流瓶啦，明天再来");

    const { data, error } = await admin
      .from("arcade_drift_bottles")
      .insert({
        author_id: user.id,
        content,
        mood_sticker: moodSticker,
        post_client_id: postClientId,
        post_title: postTitle,
        created_date: today,
      })
      .select("id,content,mood_sticker,post_client_id,post_title,created_date")
      .single();
    if (error && isMissingArcadeTable(error)) throw new ApiError(503, "漂流瓶功能初始化中");
    if (error) throw new ApiError(500, "扔瓶子失败，请重试");

    return {
      bottle: {
        id: String(data.id),
        isMine: true,
        content: String(data.content),
        moodSticker: String(data.mood_sticker),
        postClientId: data.post_client_id ? Number(data.post_client_id) : null,
        postTitle: data.post_title ? String(data.post_title) : null,
        createdDate: String(data.created_date),
        reactions: [],
      },
      notice: "纸条已塞进漂流瓶",
    };
  });
}
