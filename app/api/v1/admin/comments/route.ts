import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireAdmin } from "@/lib/server/require-admin";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requireAdmin(req);
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "all";
    if (!["all", "visible", "hidden"].includes(status)) throw new ApiError(400, "评论状态筛选无效");
    const queryText = (params.get("q") || "").trim().replace(/[%_,]/g, "").slice(0, 80);
    const authorQ = (params.get("author") || "").trim().replace(/[%_,]/g, "").slice(0, 80);
    const postQ = (params.get("post") || "").trim().slice(0, 200);
    const page = Math.max(1, Math.min(10000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 30));
    const service = adminClient();

    // 按作者昵称或 UID 精准/模糊定位
    let authorIds: string[] | null = null;
    if (authorQ) {
      if (UUID_RE.test(authorQ)) {
        authorIds = [authorQ.match(UUID_RE)![0]];
      } else {
        const { data: profs, error: profErr } = await service.from("profiles").select("id").ilike("nickname", `%${authorQ}%`).limit(50);
        dbError(profErr);
        authorIds = (profs || []).map((p) => String(p.id));
        if (!authorIds.length) return { items: [], total: 0, page, limit };
      }
    }

    // 按作品链接 (/p/12345)、UUID、client_id 或标题定位
    let postIds: string[] | null = null;
    if (postQ) {
      const uuidMatch = postQ.match(UUID_RE);
      const clientMatch = postQ.match(/(?:\/p\/|[?&](?:post|postId|v)=)(\d{1,12})(?:[/?#&]|$)/i) || (/^\d{1,12}$/.test(postQ) ? [postQ, postQ] : null);
      if (uuidMatch) {
        postIds = [uuidMatch[0]];
      } else if (clientMatch) {
        const { data: matched, error: mErr } = await service.from("posts").select("id").eq("client_id", Number(clientMatch[1])).limit(10);
        dbError(mErr);
        postIds = (matched || []).map((p) => String(p.id));
        if (!postIds.length) return { items: [], total: 0, page, limit };
      } else {
        const safePostQ = postQ.replace(/[%_,]/g, "").slice(0, 80);
        const { data: matched, error: mErr } = await service.from("posts").select("id").ilike("title", `%${safePostQ}%`).limit(50);
        dbError(mErr);
        postIds = (matched || []).map((p) => String(p.id));
        if (!postIds.length) return { items: [], total: 0, page, limit };
      }
    }

    let query = service
      .from("comments")
      .select("id,post_id,author_id,parent_id,body,status,created_at", { count: "exact" })
      .order("created_at", { ascending: false });
    if (status !== "all") query = query.eq("status", status);
    if (queryText) query = query.ilike("body", `%${queryText}%`);
    if (authorIds) query = query.in("author_id", authorIds);
    if (postIds) query = query.in("post_id", postIds);

    const { data, error, count } = await query.range((page - 1) * limit, page * limit - 1);
    dbError(error);
    const rows = data || [];
    const [profiles, posts] = await Promise.all([
      rows.length ? service.from("profiles").select("id,nickname").in("id", [...new Set(rows.map((row) => row.author_id))]) : Promise.resolve({ data: [], error: null }),
      rows.length ? service.from("posts").select("id,title,client_id").in("id", [...new Set(rows.map((row) => row.post_id))]) : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(profiles.error);
    dbError(posts.error);
    const nicknameById = new Map((profiles.data || []).map((profile) => [profile.id, profile.nickname || "探索者"]));
    const postById = new Map((posts.data || []).map((post) => [post.id, { title: post.title, client_id: post.client_id }]));
    return {
      items: rows.map((row) => ({
        ...row,
        author: nicknameById.get(row.author_id) || "探索者",
        post_title: postById.get(row.post_id)?.title || "作品已删除",
        post_client_id: postById.get(row.post_id)?.client_id ?? null,
      })),
      total: count || 0,
      page,
      limit,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const service = adminClient();
    const body = await jsonBody(req);
    const action = String(body.action || "");

    if (action === "batch_hide" || action === "batch_restore" || action === "batch_delete") {
      const rawIds = Array.isArray(body.ids) ? body.ids : [];
      const ids = [...new Set(rawIds.map((x) => String(x || "").trim()).filter((x) => UUID_RE.test(x)))].slice(0, 100);
      if (!ids.length) throw new ApiError(400, "请选择至少一条评论");
      const reason = typeof body.reason === "string" && body.reason.trim().length >= 2
        ? body.reason.trim().slice(0, 300)
        : action === "batch_restore" ? "管理员恢复评论显示" : "违反社区规范，管理员批量清理评论";

      const { data: rows, error: fetchErr } = await service.from("comments").select("id,author_id,body").in("id", ids);
      dbError(fetchErr);
      const list = rows || [];
      if (!list.length) throw new ApiError(404, "未找到选中的评论");

      if (action === "batch_delete") {
        const { error: delErr } = await service.from("comments").delete().in("id", ids);
        dbError(delErr);
      } else {
        const nextStatus = action === "batch_hide" ? "hidden" : "visible";
        const { error: updErr } = await service.from("comments").update({ status: nextStatus }).in("id", ids);
        dbError(updErr);
      }

      const byAuthor = new Map<string, number>();
      for (const item of list) {
        if (item.author_id) byAuthor.set(item.author_id, (byAuthor.get(item.author_id) || 0) + 1);
      }
      await recordModerationAudit(service, {
        actorId: user.id,
        action: `comments_${action}`,
        targetType: "comment",
        targetId: ids[0],
        reason,
        details: { count: list.length, ids: ids.slice(0, 20) },
      });

      if (action !== "batch_restore") {
        await Promise.all(
          [...byAuthor.entries()].map(([authorId, cnt]) =>
            dispatchUserInboxNotice(service, {
              userId: authorId,
              actorId: user.id,
              title: "评论处置通知",
              body: `你发布的 ${cnt} 条评论已被管理员${action === "batch_delete" ? "删除" : "隐藏"}。\n\n处理原因：${reason}`,
              actionLabel: "去申诉",
              actionUrl: "/?settings=feedback",
            }),
          ),
        );
      }

      return { affected: list.length, action };
    }

    if (action === "purge_author_comments") {
      const authorId = uuid(body.authorId, "用户 UID");
      const mode = body.mode === "delete" ? "delete" : "hide";
      const reason = textField(body.reason, "清理原因", 2, 300);

      const { data: targetProfile } = await service.from("profiles").select("role").eq("id", authorId).maybeSingle();
      if (!targetProfile) throw new ApiError(404, "目标用户不存在");
      if (targetProfile.role === "admin") throw new ApiError(400, "不可批量清理超级管理员评论");

      const { data: userComments, error: listErr } = await service.from("comments").select("id").eq("author_id", authorId);
      dbError(listErr);
      const ids = (userComments || []).map((c) => String(c.id));
      if (!ids.length) return { affected: 0, authorId, mode };

      if (mode === "delete") {
        const { error: delErr } = await service.from("comments").delete().eq("author_id", authorId);
        dbError(delErr);
      } else {
        const { error: updErr } = await service.from("comments").update({ status: "hidden" }).eq("author_id", authorId);
        dbError(updErr);
      }

      await recordModerationAudit(service, {
        actorId: user.id,
        action: `author_comments_purged_${mode}`,
        targetType: "user",
        targetId: authorId,
        reason,
        details: { count: ids.length, mode },
      });

      await dispatchUserInboxNotice(service, {
        userId: authorId,
        actorId: user.id,
        title: "评论批量清理通知",
        body: `管理员已将你发布的全部 ${ids.length} 条评论${mode === "delete" ? "永久删除" : "全部隐藏"}。\n\n处理原因：${reason}`,
        actionLabel: "去申诉",
        actionUrl: "/?settings=feedback",
      });

      return { affected: ids.length, authorId, mode };
    }

    throw new ApiError(400, "不支持的评论批量操作");
  });
}
