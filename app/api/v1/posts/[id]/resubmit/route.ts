import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { getReviewModeForPost } from "@/lib/server/review-modes";

type Params = { params: Promise<{ id: string }> };

/**
 * 质量驳回后的修改重提：同一作品仅可被质量驳回一次，重提只进入安全审核
 * （process-ai-task 检测到 post_rejections 记录后自动关闭质量门槛）。
 */
export async function POST(req: NextRequest, { params }: Params) {
  return respond(async () => {
    const { user } = await context(req);
    const id = uuid((await params).id, "作品");
    const body = await jsonBody(req);
    const admin = adminClient();
    const { data: post, error: postError } = await admin
      .from("posts")
      .select("id,status,author_id,channel,title,body")
      .eq("id", id)
      .maybeSingle();
    dbError(postError);
    if (!post || post.author_id !== user!.id) throw new ApiError(404, "作品不存在");
    if (post.status !== "hidden") throw new ApiError(409, "当前作品状态不可修改重提");

    const rejection = await admin.from("post_rejections").select("id").eq("post_id", id).limit(1).maybeSingle();
    dbError(rejection.error);
    if (!rejection.data) throw new ApiError(400, "该作品不属于质量驳回，请通过申诉中心处理");

    const openAppeal = await admin.from("moderation_appeals").select("id")
      .eq("target_type", "content").eq("target_id", id).eq("status", "open").maybeSingle();
    dbError(openAppeal.error);
    if (openAppeal.data) throw new ApiError(409, "申诉正在人工复核中，处理完成后再修改重提");

    const nextTitle = body.title === undefined ? String(post.title) : textField(body.title, "标题", 1, 80);
    const nextBody = body.body === undefined ? String(post.body) : textField(body.body, "正文", 1, 5000);
    if (body.title === undefined && body.body === undefined) throw new ApiError(400, "请先修改标题或正文");

    const patch: Record<string, unknown> = {
      title: nextTitle,
      body: nextBody,
      status: "pending_review",
      moderation_review_note: null,
      moderation_reviewed_at: null,
      updated_at: new Date().toISOString(),
    };
    if (body.tag_id !== undefined) {
      const tagId = Number(body.tag_id);
      if (!Number.isInteger(tagId) || tagId < 1) throw new ApiError(400, "分类无效");
      const tag = await admin.from("interest_tags").select("id,channel,kind,active,moderation_status").eq("id", tagId).maybeSingle();
      dbError(tag.error);
      if (!tag.data || !tag.data.active || tag.data.moderation_status !== "approved" || tag.data.channel !== post.channel || tag.data.kind !== "category") {
        throw new ApiError(400, "分类无效");
      }
      patch.tag_id = tagId;
    }
    const updated = await admin.from("posts").update(patch).eq("id", id).eq("author_id", user!.id).eq("status", "hidden").select("id,status").maybeSingle();
    dbError(updated.error);
    if (!updated.data) throw new ApiError(409, "作品状态已变化，请刷新后重试");
    await admin.from("post_rejections").update({ resubmitted_at: new Date().toISOString() }).eq("post_id", id).is("resubmitted_at", null);

    const queued = await admin.rpc("enqueue_ai_review_for_post", { p_post_id: id });
    if (queued.error) throw new ApiError(503, "重提已保存，但审核队列暂时不可用，请稍后重试");
    const queuedResult = queued.data as { queued?: boolean; reason?: string } | null;
    const reviewMode = queuedResult?.reason === "manual_review_mode"
      ? "manual"
      : queuedResult?.queued
        ? "auto"
        : await getReviewModeForPost(admin, id);
    await admin.from("moderation_audit_logs").insert({
      actor_id: user!.id,
      action: "post_quality_resubmitted",
      target_type: "post",
      target_id: id,
      reason: "作者按驳回意见修改后重提，仅做安全审核",
      details: { quality_exempt: true, review_mode: reviewMode },
    });
    return { id, status: "pending_review", queued: Boolean(queuedResult?.queued), reviewMode };
  });
}
