import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { adminClient } from "@/lib/server/admin-client";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requirePermission(req, "appeals.manage");
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "open";
    if (!["open", "accepted", "rejected", "all"].includes(status)) throw new ApiError(400, "申诉状态无效");
    const page = Math.max(1, Math.min(1000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(30, Number(params.get("limit")) || 20));
    let query = db.from("moderation_appeals").select("id,appellant_id,target_type,target_id,target_title,reason,status,review_note,handled_at,created_at,profiles!moderation_appeals_appellant_id_fkey(nickname)", { count: "exact" }).order("created_at", { ascending: false });
    if (status !== "all") query = query.eq("status", status);
    const result = await query.range((page - 1) * limit, page * limit - 1);
    dbError(result.error);
    const rows = result.data || [];
    const contentIds = rows.filter((item) => item.target_type === "content").map((item) => item.target_id);
    const rejections = contentIds.length
      ? await adminClient().from("post_rejections").select("post_id,reason,revision_sample,issues,quality_score,created_at").in("post_id", contentIds)
      : { data: [], error: null };
    const rejectionByPost = new Map(((rejections.data || []) as { post_id: string; reason: string; revision_sample: string; issues: unknown; quality_score: number | null; created_at: string }[]).map((row) => [row.post_id, {
      reason: row.reason, revisionSample: row.revision_sample, issues: Array.isArray(row.issues) ? row.issues : [], qualityScore: row.quality_score ?? null, createdAt: row.created_at,
    }]));
    return {
      items: rows.map((item) => ({ ...item, ...(rejectionByPost.has(item.target_id) ? { rejection: rejectionByPost.get(item.target_id) } : {}) })),
      total: result.count || 0, page, limit,
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await requirePermission(req, "appeals.manage");
    const body = await jsonBody(req);
    if (body.status !== "accepted" && body.status !== "rejected") throw new ApiError(400, "申诉决定无效");
    const id = uuid(body.id, "申诉");
    const reviewNote = textField(body.review_note, "处理说明", 3, 500);
    const result = await db.rpc("resolve_moderation_appeal", { p_id: id, p_decision: body.status, p_review_note: reviewNote });
    dbError(result.error);
    const data = result.data as { id: string; status: string; target_type: string; target_id: string };
    await recordModerationAudit(db, { actorId: user.id, action: body.status === "accepted" ? "moderation_appeal_accepted" : "moderation_appeal_rejected", targetType: data.target_type, targetId: data.target_id, reason: reviewNote });
    try {
      const appeal = await db.from("moderation_appeals").select("appellant_id,target_title").eq("id", id).maybeSingle();
      if (appeal.data) {
        const isContentPost = data.target_type === "content" && /^[0-9a-f-]{36}$/i.test(data.target_id);
        const accepted = body.status === "accepted";
        const targetTitle = String(appeal.data.target_title || "申诉内容").slice(0, 80);
        await adminClient().from("app_notifications").insert({
          recipient_id: appeal.data.appellant_id,
          notification_type: "appeal_result",
          entity_id: data.id,
          post_id: isContentPost ? data.target_id : null,
          title: `申诉${accepted ? "已通过" : "未通过"}：${targetTitle} · ${reviewNote}`.slice(0, 180),
        });
        await dispatchUserInboxNotice(adminClient(), {
          userId: appeal.data.appellant_id,
          actorId: user.id,
          title: `申诉结果通知：${accepted ? "申诉已通过" : "申诉未通过"}`,
          body: `你关于「${targetTitle}」的申诉已完成复核。\n\n处理结果：${accepted ? "已通过并恢复相关状态" : "未通过"}\n审核说明：${reviewNote}`,
          actionLabel: isContentPost ? "查看作品" : "查看详情",
          actionUrl: isContentPost ? `/p/${data.target_id}` : "/?settings=feedback",
        });
      }
    } catch (notifyError) {
      console.warn("[appeals] result notification skipped", notifyError instanceof Error ? notifyError.message : notifyError);
    }
    return data;
  });
}
