import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requirePermission } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requirePermission(req, "comments.manage");
    const service = adminClient();
    const body = await jsonBody(req);
    const id = uuid((await params).id);

    type CommentRow = {
      id: string;
      status: string;
      post_id: string;
      author_id: string;
      body: string;
      deleted_at: string | null;
      deletion_source?: string | null;
      deleted_body_backup?: string | null;
    };

    const primary = await service
      .from("comments")
      .select("id,status,post_id,author_id,body,deleted_at,deletion_source,deleted_body_backup")
      .eq("id", id)
      .maybeSingle();
    let current: CommentRow | null;
    if (primary.error && isMissingColumnError(primary.error)) {
      const fb = await service.from("comments").select("id,status,post_id,author_id,body,deleted_at").eq("id", id).maybeSingle();
      dbError(fb.error);
      current = fb.data as CommentRow | null;
    } else {
      dbError(primary.error);
      current = primary.data as CommentRow | null;
    }
    if (!current) throw new ApiError(404, "评论不存在或已删除");

    const before = {
      status: current.status,
      body: current.body,
      deleted_at: current.deleted_at,
      deletion_source: current.deletion_source || null,
    };

    if (body.delete === true) {
      const reason = typeof body.review_note === "string" && body.review_note.trim().length >= 2
        ? body.review_note.trim().slice(0, 500)
        : "管理员删除评论";
      const nowIso = new Date().toISOString();
      const upd = await service
        .from("comments")
        .update({
          body: "",
          deleted_at: nowIso,
          pinned: false,
          pinned_at: null,
          deleted_by: user.id,
          deletion_source: "admin",
          deleted_body_backup: current.body || current.deleted_body_backup || "",
        })
        .eq("id", id);
      if (upd.error && isMissingColumnError(upd.error)) {
        const fb = await service.from("comments").update({ body: "", deleted_at: nowIso, pinned: false, pinned_at: null }).eq("id", id);
        dbError(fb.error);
      } else {
        dbError(upd.error);
      }
      await recordModerationAudit(service, {
        actorId: user.id,
        action: "comment_deleted",
        targetType: "comment",
        targetId: id,
        reason,
        details: { postId: current.post_id, authorId: current.author_id, before, after: { deleted_at: nowIso, deletion_source: "admin" }, rollback_available: true },
      });
      return { id, deleted: true, deletion_source: "admin", post_id: current.post_id, author_id: current.author_id };
    }

    if (body.restore_deleted === true) {
      const reason = typeof body.review_note === "string" && body.review_note.trim().length >= 2
        ? body.review_note.trim().slice(0, 500)
        : "管理员恢复已删除评论";
      const restoredBody = current.deleted_body_backup || current.body || "";
      const upd = await service
        .from("comments")
        .update({
          body: restoredBody,
          status: "visible",
          deleted_at: null,
          deleted_by: null,
          deletion_source: null,
          deleted_body_backup: null,
        })
        .eq("id", id);
      if (upd.error && isMissingColumnError(upd.error)) {
        const fb = await service.from("comments").update({ body: restoredBody, status: "visible", deleted_at: null }).eq("id", id);
        dbError(fb.error);
      } else {
        dbError(upd.error);
      }
      await recordModerationAudit(service, {
        actorId: user.id,
        action: "comment_restored",
        targetType: "comment",
        targetId: id,
        reason,
        details: { postId: current.post_id, authorId: current.author_id, before, after: { status: "visible", deleted_at: null }, rollback_available: false },
      });
      return { id, status: "visible", body: restoredBody, deleted_at: null, post_id: current.post_id, author_id: current.author_id };
    }

    if (body.status !== "visible" && body.status !== "hidden") throw new ApiError(400, "评论状态无效");
    const reason = typeof body.review_note === "string" && body.review_note.trim().length >= 2
      ? body.review_note.trim().slice(0, 500)
      : body.status === "hidden" ? "管理员隐藏评论" : "管理员恢复评论";
    const { data, error } = await service
      .from("comments")
      .update({ status: body.status })
      .eq("id", id)
      .select("id,status,post_id,author_id")
      .maybeSingle();
    dbError(error);
    if (!data) throw new ApiError(404, "评论不存在或已删除");
    await recordModerationAudit(service, {
      actorId: user.id,
      action: body.status === "hidden" ? "comment_hidden" : "comment_restored",
      targetType: "comment",
      targetId: id,
      reason,
      details: { postId: data.post_id, authorId: data.author_id, before, after: { status: body.status }, rollback_available: true },
    });
    return data;
  });
}
