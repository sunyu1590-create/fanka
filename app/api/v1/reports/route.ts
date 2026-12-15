import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { validateReportInput } from "@/lib/report-validation";
import { adminClient } from "@/lib/server/admin-client";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data, error } = await db.from("reports")
      .select("id,post_id,comment_id,reason,status,created_at,review_note,reviewed_at")
      .eq("reporter_id", user!.id)
      .order("created_at", { ascending: false })
      .limit(50);
    dbError(error);
    const rows = data || [];
    const admin = adminClient();
    const postIds = [...new Set(rows.flatMap((row) => row.post_id ? [row.post_id] : []))];
    const commentIds = [...new Set(rows.flatMap((row) => row.comment_id ? [row.comment_id] : []))];
    const [posts, comments] = await Promise.all([
      postIds.length ? admin.from("posts").select("id,title,channel,status").in("id", postIds) : Promise.resolve({ data: [], error: null }),
      commentIds.length ? admin.from("comments").select("id,body,post_id,status").in("id", commentIds) : Promise.resolve({ data: [], error: null }),
    ]);
    const postById = new Map((posts.data || []).map((post) => [post.id, post]));
    const commentById = new Map((comments.data || []).map((comment) => [comment.id, comment]));
    return {
      items: rows.map((row) => {
        const post = row.post_id ? postById.get(row.post_id) : undefined;
        const comment = row.comment_id ? commentById.get(row.comment_id) : undefined;
        return {
          id: row.id,
          targetType: post ? "post" : "comment",
          targetId: post?.id || comment?.id || null,
          targetTitle: post?.title || (comment?.body ? `评论：${String(comment.body).slice(0, 40)}` : "内容已删除"),
          reason: row.reason,
          status: row.status,
          createdAt: row.created_at,
          reviewNote: row.review_note,
          reviewedAt: row.reviewed_at,
        };
      }),
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    if (!!body.post_id === !!body.comment_id) throw new ApiError(400, "请选择一个举报对象");
    const checked = validateReportInput(body.reason, body.note);
    if (checked.error) throw new ApiError(400, checked.error);

    // 举报落库统一走服务端管理客户端：不受浏览器端 RLS / 会话刷新影响，
    // 保证「前端提示成功」与「后台确实收到」是同一件事。
    const admin = adminClient();
    let postId: string | null = null;
    let commentId: string | null = null;
    if (body.post_id) {
      postId = uuid(body.post_id, "内容");
      const { data, error } = await admin.from("posts").select("id,author_id").eq("id", postId).eq("status", "published").maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "内容不存在或不可举报");
      if (data.author_id === user!.id) throw new ApiError(400, "不能举报自己的内容");
    } else {
      commentId = uuid(body.comment_id, "评论");
      const { data, error } = await admin.from("comments").select("id,author_id,posts!inner(status)").eq("id", commentId).eq("status", "visible").eq("posts.status", "published").maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "评论不存在或不可举报");
      if (data.author_id === user!.id) throw new ApiError(400, "不能举报自己的评论");
    }

    const reasonBase = checked.reason || "";
    const reason = checked.note ? `${reasonBase} · ${checked.note}` : reasonBase;
    const existing = postId
      ? await admin.from("reports").select("id").eq("reporter_id", user!.id).eq("post_id", postId).eq("status", "open").maybeSingle()
      : await admin.from("reports").select("id").eq("reporter_id", user!.id).eq("comment_id", commentId!).eq("status", "open").maybeSingle();
    if (existing.error) dbError(existing.error);
    if (existing.data) return { submitted: true, duplicate: true, report_id: existing.data.id, status: "open" };

    const { data, error } = await admin.from("reports")
      .insert({ reporter_id: user!.id, post_id: postId, comment_id: commentId, reason, status: "open" })
      .select("id,status")
      .single();
    if (error?.code === "23505") {
      const raced = postId
        ? await admin.from("reports").select("id").eq("reporter_id", user!.id).eq("post_id", postId).eq("status", "open").maybeSingle()
        : await admin.from("reports").select("id").eq("reporter_id", user!.id).eq("comment_id", commentId!).eq("status", "open").maybeSingle();
      if (raced.data) return { submitted: true, duplicate: true, report_id: raced.data.id, status: "open" };
    }
    dbError(error);
    if (!data) throw new ApiError(500, "举报提交失败，请稍后重试");
    // 审计留痕：即使管理端入口不同，也能按 target 追溯到这条举报。
    await admin.from("moderation_audit_logs").insert({
      actor_id: user!.id,
      action: "content_report_submitted",
      target_type: postId ? "post" : "comment",
      target_id: postId || commentId,
      reason: reason.slice(0, 500),
      details: { report_id: data.id },
    }).then(({ error: auditError }) => { if (auditError) console.warn("[reports] audit skipped", auditError.message); });
    // Never return reporter_id to the normal user UI.
    return { submitted: true, duplicate: false, report_id: data.id, status: data.status };
  });
}
