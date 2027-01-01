import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { isStaffRole } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

type Params = { params: Promise<{ id: string }> };

async function isAdminOrStaff(userId: string): Promise<boolean> {
  const admin = adminClient();
  const { data } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  return isStaffRole(data?.role);
}

/**
 * 删除评论（支持评论本人 / 视频或帖子作者 / 管理员软删）。
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  return respond(async () => {
    const { user } = await context(req);
    const commentId = uuid((await params).id);
    const admin = adminClient();

    const { data: comment, error: cErr } = await admin
      .from("comments")
      .select("id,post_id,author_id,body,status,deleted_at")
      .eq("id", commentId)
      .maybeSingle();
    dbError(cErr);
    if (!comment || comment.deleted_at) throw new ApiError(404, "评论不存在或已删除");

    const { data: post } = await admin
      .from("posts")
      .select("id,author_id")
      .eq("id", comment.post_id)
      .maybeSingle();

    const isCommentOwner = comment.author_id === user!.id;
    const isPostAuthor = Boolean(post && post.author_id === user!.id);
    const staff = isCommentOwner || isPostAuthor ? false : await isAdminOrStaff(user!.id);

    if (!isCommentOwner && !isPostAuthor && !staff) {
      throw new ApiError(403, "无权删除该评论");
    }

    const deletionSource: "self" | "author" | "admin" = isCommentOwner
      ? "self"
      : isPostAuthor
        ? "author"
        : "admin";
    const nowIso = new Date().toISOString();
    // 软删除：comments_status_check 仅允许 visible/hidden，通过 deleted_at + 清空正文软删（与 library-comments 保持一致）
    const patch: Record<string, unknown> = {
      body: "",
      deleted_at: nowIso,
      pinned: false,
      pinned_at: null,
      deleted_by: user!.id,
      deletion_source: deletionSource,
    };
    if (deletionSource === "admin") {
      patch.deleted_body_backup = comment.body || "";
    }
    const upd = await admin.from("comments").update(patch).eq("id", commentId);
    if (upd.error && isMissingColumnError(upd.error)) {
      const legacy = await admin
        .from("comments")
        .update({ body: "", deleted_at: nowIso, pinned: false, pinned_at: null })
        .eq("id", commentId);
      dbError(legacy.error);
    } else {
      dbError(upd.error);
    }
    return { id: commentId, deleted: true, deletionSource };
  });
}

/**
 * 作者置顶 / 取消置顶评论（仅帖子作者或管理员可操作；单帖仅保留一条置顶）。
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  return respond(async () => {
    const { user } = await context(req);
    const commentId = uuid((await params).id);
    const body = await jsonBody(req);
    const pinned = Boolean(body.pinned);
    const admin = adminClient();

    const { data: comment, error: cErr } = await admin
      .from("comments")
      .select("id,post_id,parent_id,status,deleted_at")
      .eq("id", commentId)
      .maybeSingle();
    dbError(cErr);
    if (!comment || comment.deleted_at || comment.status !== "visible") {
      throw new ApiError(404, "评论不存在或已删除");
    }

    const { data: post } = await admin
      .from("posts")
      .select("id,author_id")
      .eq("id", comment.post_id)
      .maybeSingle();
    const isPostAuthor = Boolean(post && post.author_id === user!.id);
    const staff = isPostAuthor ? false : await isAdminOrStaff(user!.id);
    if (!isPostAuthor && !staff) {
      throw new ApiError(403, "仅作者或管理员可以置顶评论");
    }

    if (pinned) {
      await admin
        .from("comments")
        .update({ pinned: false, pinned_at: null })
        .eq("post_id", comment.post_id)
        .eq("pinned", true)
        .neq("id", commentId);
    }

    const nowIso = pinned ? new Date().toISOString() : null;
    const { data: updated, error: uErr } = await admin
      .from("comments")
      .update({ pinned, pinned_at: nowIso })
      .eq("id", commentId)
      .select("id,pinned,pinned_at")
      .single();
    dbError(uErr);
    return updated;
  });
}
