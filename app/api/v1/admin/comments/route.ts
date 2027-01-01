import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission, roleHasPermission } from "@/lib/server/require-permission";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ALLOWED_SCOPES = new Set(["post", "comment", "message", "profile"]);

type CommentRow = {
  id: string;
  post_id: string;
  author_id: string;
  parent_id: string | null;
  body: string;
  status: string;
  created_at: string;
  deleted_at: string | null;
  attachments?: unknown;
  deletion_source?: string | null;
  deleted_body_backup?: string | null;
  ai_flag?: string | null;
  ai_score?: number | null;
  ai_reason?: string | null;
  ai_checked_at?: string | null;
};

function parseCursor(raw: string | null): { createdAt: string; id: string } | null {
  if (!raw) return null;
  const idx = raw.indexOf("|");
  if (idx <= 0) return null;
  const createdAt = raw.slice(0, idx).trim();
  const id = raw.slice(idx + 1).trim();
  if (!createdAt || !UUID_RE.test(id)) return null;
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return null;
  return { createdAt: new Date(ts).toISOString(), id };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "comments.manage");
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "all";
    if (!["all", "visible", "hidden"].includes(status)) throw new ApiError(400, "评论状态筛选无效");
    const exact = params.get("exact") === "1";
    const hasMedia = params.get("hasMedia") === "1";
    const reported = params.get("reported") === "1";
    const aiFlagged = params.get("aiFlagged") === "1";
    const deletedOnly = params.get("deleted") === "1";
    const rawQ = (params.get("q") || "").trim().slice(0, 120);
    const authorQ = (params.get("author") || "").trim().replace(/[%_,]/g, "").slice(0, 80);
    const postQ = (params.get("post") || "").trim().slice(0, 200);
    const cursor = parseCursor(params.get("cursor"));
    const page = Math.max(1, Math.min(10000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 25));
    const service = adminClient();

    // 按作者昵称或 UID 定位
    let authorIds: string[] | null = null;
    if (authorQ) {
      if (UUID_RE.test(authorQ)) {
        authorIds = [authorQ.match(UUID_RE)![0]];
      } else {
        const { data: profs, error: profErr } = exact
          ? await service.from("profiles").select("id").eq("nickname", authorQ).limit(50)
          : await service.from("profiles").select("id").ilike("nickname", `%${authorQ}%`).limit(50);
        dbError(profErr);
        authorIds = (profs || []).map((p) => String(p.id));
        if (!authorIds.length) return { items: [], total: 0, next_cursor: null, has_more: false, page, limit };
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
        if (!postIds.length) return { items: [], total: 0, next_cursor: null, has_more: false, page, limit };
      } else {
        const safePostQ = postQ.replace(/[%_,]/g, "").slice(0, 80);
        const { data: matched, error: mErr } = exact
          ? await service.from("posts").select("id").eq("title", safePostQ).limit(50)
          : await service.from("posts").select("id").ilike("title", `%${safePostQ}%`).limit(50);
        dbError(mErr);
        postIds = (matched || []).map((p) => String(p.id));
        if (!postIds.length) return { items: [], total: 0, next_cursor: null, has_more: false, page, limit };
      }
    }

    // 被举报评论筛选
    let reportedCommentIds: string[] | null = null;
    if (reported) {
      const { data: repRows, error: repErr } = await service
        .from("reports")
        .select("comment_id")
        .not("comment_id", "is", null)
        .limit(1000);
      dbError(repErr);
      reportedCommentIds = [...new Set((repRows || []).map((r) => String(r.comment_id)).filter(Boolean))];
      if (!reportedCommentIds.length) return { items: [], total: 0, next_cursor: null, has_more: false, page, limit };
    }

    const richFields = "id,post_id,author_id,parent_id,body,status,created_at,deleted_at,attachments,deletion_source,deleted_body_backup,ai_flag,ai_score,ai_reason,ai_checked_at";
    const legacyFields = "id,post_id,author_id,parent_id,body,status,created_at,deleted_at,attachments";
    const needTotal = !cursor;

    const buildQuery = (fields: string, withAiFilter: boolean) => {
      let query = service
        .from("comments")
        .select(fields, needTotal ? { count: "exact" } : undefined)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });

      if (status !== "all") query = query.eq("status", status);
      if (deletedOnly) query = query.not("deleted_at", "is", null);
      if (hasMedia) query = query.neq("attachments", "[]");
      if (withAiFilter && aiFlagged) query = query.not("ai_flag", "is", null).neq("ai_flag", "safe");
      if (authorIds) query = query.in("author_id", authorIds);
      if (postIds) query = query.in("post_id", postIds);
      if (reportedCommentIds) query = query.in("id", reportedCommentIds.slice(0, 300));

      if (rawQ) {
        const uuidMatch = rawQ.match(UUID_RE);
        const postClientMatch = rawQ.match(/(?:\/p\/)(\d{1,12})(?:[/?#&]|$)/i);
        if (uuidMatch && (exact || rawQ.trim() === uuidMatch[0])) {
          query = query.or(`id.eq.${uuidMatch[0]},author_id.eq.${uuidMatch[0]},post_id.eq.${uuidMatch[0]}`);
        } else if (postClientMatch && exact) {
          // Handled via postIds below if not already set; ignore fallback
        } else if (exact) {
          query = query.eq("body", rawQ);
        } else {
          const safeQ = rawQ.replace(/[%_,]/g, "").slice(0, 80);
          if (safeQ) query = query.ilike("body", `%${safeQ}%`);
        }
      }

      if (cursor) {
        query = query.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`);
        query = query.limit(limit + 1);
      } else if (page > 1) {
        query = query.range((page - 1) * limit, page * limit);
      } else {
        query = query.limit(limit + 1);
      }
      return query;
    };

    let result = await buildQuery(richFields, true);
    if (result.error && isMissingColumnError(result.error)) {
      if (aiFlagged) return { items: [], total: 0, next_cursor: null, has_more: false, page, limit };
      result = await buildQuery(legacyFields, false);
    }
    dbError(result.error);

    const rawRows = (result.data || []) as unknown as CommentRow[];
    const hasMore = rawRows.length > limit;
    const rows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const last = rows[rows.length - 1];
    const nextCursor = hasMore && last ? `${last.created_at}|${last.id}` : null;

    const rowIds = rows.map((r) => r.id);
    const authorIdList = [...new Set(rows.map((row) => row.author_id))];
    const postIdList = [...new Set(rows.map((row) => row.post_id))];

    const [profiles, posts, reportCountsRes] = await Promise.all([
      authorIdList.length ? service.from("profiles").select("id,nickname,avatar_url").in("id", authorIdList) : Promise.resolve({ data: [], error: null }),
      postIdList.length ? service.from("posts").select("id,title,client_id").in("id", postIdList) : Promise.resolve({ data: [], error: null }),
      rowIds.length ? service.from("reports").select("comment_id").in("comment_id", rowIds) : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(profiles.error);
    dbError(posts.error);

    const profileById = new Map(
      (profiles.data || []).map((p) => [p.id, { nickname: p.nickname || "探索者", avatar_url: p.avatar_url || null }]),
    );
    const postById = new Map((posts.data || []).map((post) => [post.id, { title: post.title, client_id: post.client_id }]));
    const reportCountById = new Map<string, number>();
    for (const r of (reportCountsRes.data || []) as Array<{ comment_id: string | null }>) {
      if (r.comment_id) reportCountById.set(r.comment_id, (reportCountById.get(r.comment_id) || 0) + 1);
    }

    return {
      items: rows.map((row) => {
        const prof = profileById.get(row.author_id);
        const post = postById.get(row.post_id);
        const attachmentsCount = Array.isArray(row.attachments) ? row.attachments.length : 0;
        return {
          ...row,
          author: prof?.nickname || "探索者",
          avatar_url: prof?.avatar_url || null,
          post_title: post?.title || "作品已删除",
          post_client_id: post?.client_id ?? null,
          attachments_count: attachmentsCount,
          deleted_at: row.deleted_at || null,
          deletion_source: row.deletion_source || (row.deleted_at ? "self" : null),
          deleted_body_backup: row.deleted_body_backup || null,
          ai_flag: row.ai_flag || null,
          ai_score: row.ai_score ?? null,
          ai_reason: row.ai_reason || null,
          ai_checked_at: row.ai_checked_at || null,
          report_count: reportCountById.get(row.id) || 0,
        };
      }),
      total: needTotal ? (result.count || 0) : null,
      next_cursor: nextCursor,
      has_more: hasMore,
      page,
      limit,
    };
  });
}

async function softDeleteCommentsWithBackup(
  service: ReturnType<typeof adminClient>,
  rows: Array<{ id: string; body: string; status: string; deleted_at: string | null; deletion_source?: string | null }>,
  actorId: string,
) {
  const nowIso = new Date().toISOString();
  for (const row of rows) {
    if (row.deleted_at) continue;
    const upd = await service
      .from("comments")
      .update({
        body: "",
        deleted_at: nowIso,
        pinned: false,
        pinned_at: null,
        deleted_by: actorId,
        deletion_source: "admin",
        deleted_body_backup: row.body || "",
      })
      .eq("id", row.id);
    if (upd.error && isMissingColumnError(upd.error)) {
      const fb = await service
        .from("comments")
        .update({ body: "", deleted_at: nowIso, pinned: false, pinned_at: null })
        .eq("id", row.id);
      dbError(fb.error);
    } else {
      dbError(upd.error);
    }
  }
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user, profile } = await requirePermission(req, "comments.manage");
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

      let rows: Array<{ id: string; author_id: string; body: string; status: string; deleted_at: string | null; deletion_source?: string | null; deleted_body_backup?: string | null }> = [];
      const primary = await service
        .from("comments")
        .select("id,author_id,body,status,deleted_at,deletion_source,deleted_body_backup")
        .in("id", ids);
      if (primary.error && isMissingColumnError(primary.error)) {
        const fb = await service.from("comments").select("id,author_id,body,status,deleted_at").in("id", ids);
        dbError(fb.error);
        rows = (fb.data || []) as typeof rows;
      } else {
        dbError(primary.error);
        rows = (primary.data || []) as typeof rows;
      }
      if (!rows.length) throw new ApiError(404, "未找到选中的评论");

      const beforeItems = rows.map((r) => ({
        id: r.id,
        status: r.status,
        body: r.body,
        deleted_at: r.deleted_at,
        deletion_source: r.deletion_source || null,
      }));

      if (action === "batch_delete") {
        await softDeleteCommentsWithBackup(service, rows, user.id);
      } else {
        const nextStatus = action === "batch_hide" ? "hidden" : "visible";
        const { error: updErr } = await service.from("comments").update({ status: nextStatus }).in("id", ids);
        dbError(updErr);
      }

      const byAuthor = new Map<string, number>();
      for (const item of rows) {
        if (item.author_id) byAuthor.set(item.author_id, (byAuthor.get(item.author_id) || 0) + 1);
      }
      await recordModerationAudit(service, {
        actorId: user.id,
        action: `comments_${action}`,
        targetType: "comment",
        targetId: ids[0],
        reason,
        details: {
          count: rows.length,
          ids: ids.slice(0, 20),
          before: beforeItems[0],
          before_items: beforeItems,
          after: { action },
          rollback_available: true,
        },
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

      return { affected: rows.length, action };
    }

    if (action === "purge_author_comments") {
      const authorId = uuid(body.authorId, "用户 UID");
      const mode = body.mode === "delete" ? "delete" : "hide";
      const reason = typeof body.reason === "string" && body.reason.trim().length >= 2
        ? body.reason.trim().slice(0, 300)
        : "违反社区规范，批量清理评论";

      const { data: targetProfile } = await service.from("profiles").select("role").eq("id", authorId).maybeSingle();
      if (!targetProfile) throw new ApiError(404, "目标用户不存在");
      if (targetProfile.role === "admin") throw new ApiError(400, "不可批量清理超级管理员评论");

      const { data: userComments, error: listErr } = await service
        .from("comments")
        .select("id,body,status,deleted_at")
        .eq("author_id", authorId)
        .limit(500);
      dbError(listErr);
      const list = userComments || [];
      if (!list.length) return { affected: 0, authorId, mode };

      const beforeItems = list.slice(0, 100).map((r) => ({
        id: r.id,
        status: r.status,
        body: r.body,
        deleted_at: r.deleted_at,
      }));

      if (mode === "delete") {
        await softDeleteCommentsWithBackup(service, list, user.id);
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
        details: { count: list.length, mode, before_items: beforeItems, rollback_available: true },
      });

      await dispatchUserInboxNotice(service, {
        userId: authorId,
        actorId: user.id,
        title: "评论批量清理通知",
        body: `管理员已将你发布的全部 ${list.length} 条评论${mode === "delete" ? "删除" : "隐藏"}。\n\n处理原因：${reason}`,
        actionLabel: "去申诉",
        actionUrl: "/?settings=feedback",
      });

      return { affected: list.length, authorId, mode };
    }

    if (action === "purge_recent_10m") {
      const authorId = uuid(body.authorId, "用户 UID");
      const muteHours = Math.max(0, Math.min(24 * 365, Number(body.muteHours) || 0));
      const reason = typeof body.reason === "string" && body.reason.trim().length >= 2
        ? body.reason.trim().slice(0, 300)
        : "短时间刷屏或发布违规评论，清理近 10 分钟发言";

      const { data: targetProfile } = await service.from("profiles").select("role").eq("id", authorId).maybeSingle();
      if (!targetProfile) throw new ApiError(404, "目标用户不存在");
      if (targetProfile.role === "admin") throw new ApiError(400, "不可清理超级管理员评论");

      const sinceIso = new Date(Date.now() - 10 * 60_000).toISOString();
      const { data: recent, error: listErr } = await service
        .from("comments")
        .select("id,body,status,deleted_at")
        .eq("author_id", authorId)
        .gte("created_at", sinceIso)
        .is("deleted_at", null)
        .limit(200);
      dbError(listErr);
      const list = recent || [];
      if (list.length) {
        await softDeleteCommentsWithBackup(service, list, user.id);
      }

      let mutedUntil: string | null = null;
      if (muteHours > 0) {
        mutedUntil = new Date(Date.now() + muteHours * 3600_000).toISOString();
        await service.from("account_ability_restrictions").upsert(
          {
            user_id: authorId,
            ability: "comment",
            active: true,
            until: mutedUntil,
            reason,
            set_by: user.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,ability" },
        );
      }

      await recordModerationAudit(service, {
        actorId: user.id,
        action: "author_comments_purged_10m",
        targetType: "user",
        targetId: authorId,
        reason,
        details: {
          count: list.length,
          mute_hours: muteHours,
          muted_until: mutedUntil,
          before_items: list.slice(0, 100).map((r) => ({ id: r.id, status: r.status, body: r.body, deleted_at: r.deleted_at })),
          rollback_available: list.length > 0,
        },
      });

      await dispatchUserInboxNotice(service, {
        userId: authorId,
        actorId: user.id,
        title: "评论清理与禁言提醒",
        body: `管理员已清理你近 10 分钟内的 ${list.length} 条评论${mutedUntil ? `，并限制评论能力至 ${mutedUntil.slice(0, 16).replace("T", " ")}` : ""}。\n\n原因：${reason}`,
        actionLabel: "去申诉",
        actionUrl: "/?settings=feedback",
      });

      return { affected: list.length, authorId, muted_until: mutedUntil };
    }

    if (action === "set_post_comment_mode") {
      const postId = uuid(body.postId, "作品 ID");
      const mode = String(body.mode || "open");
      if (!["open", "slow", "review", "closed"].includes(mode)) {
        throw new ApiError(400, "评论区模式无效");
      }
      const slowSeconds = Math.max(0, Math.min(3600, Math.round(Number(body.slowSeconds) || 0)));
      const { data: beforePost } = await service
        .from("posts")
        .select("id,title,comment_mode,comment_slow_seconds")
        .eq("id", postId)
        .maybeSingle();
      if (!beforePost) throw new ApiError(404, "作品不存在");

      const { error: updErr } = await service
        .from("posts")
        .update({ comment_mode: mode, comment_slow_seconds: mode === "slow" ? slowSeconds : 0 })
        .eq("id", postId);
      if (updErr && isMissingColumnError(updErr)) {
        throw new ApiError(503, "数据库尚未迁移评论区应急阀门字段");
      }
      dbError(updErr);

      await recordModerationAudit(service, {
        actorId: user.id,
        action: "post_comment_mode_changed",
        targetType: "post",
        targetId: postId,
        reason: `作品评论区切换为 ${mode}${mode === "slow" ? `（${slowSeconds}s）` : ""}`,
        details: {
          before: { comment_mode: beforePost.comment_mode, comment_slow_seconds: beforePost.comment_slow_seconds },
          after: { comment_mode: mode, comment_slow_seconds: mode === "slow" ? slowSeconds : 0 },
        },
      });
      return { postId, mode, slowSeconds: mode === "slow" ? slowSeconds : 0 };
    }

    if (action === "extract_keyword") {
      if (!roleHasPermission(profile.role, "keywords.manage")) {
        throw new ApiError(403, "需要关键词规则管理权限");
      }
      const keyword = textField(body.keyword, "关键词", 1, 80);
      const rawScopes = Array.isArray(body.scopes) ? body.scopes : ["comment"];
      const scopes = [...new Set(rawScopes.map((s) => String(s)).filter((s) => ALLOWED_SCOPES.has(s)))];
      if (!scopes.length) throw new ApiError(400, "请选择至少一个拦截范围");

      const { data: existing } = await service
        .from("moderation_keyword_rules")
        .select("id,keyword,scopes,enabled")
        .ilike("keyword", keyword)
        .limit(1)
        .maybeSingle();

      if (existing) {
        const mergedScopes = [...new Set([...(existing.scopes || []), ...scopes])];
        const { data: updated, error: uErr } = await service
          .from("moderation_keyword_rules")
          .update({ scopes: mergedScopes, enabled: true, updated_at: new Date().toISOString(), updated_by: user.id })
          .eq("id", existing.id)
          .select("id,keyword,scopes,enabled")
          .single();
        dbError(uErr);
        await recordModerationAudit(service, {
          actorId: user.id,
          action: "keyword_rule_updated",
          targetType: "keyword_rule",
          targetId: existing.id,
          reason: `从评论提取合并关键词：${keyword}`,
          details: { before: existing, after: updated, rollback_available: true },
        });
        return { rule: updated, created: false };
      }

      const { data: created, error: cErr } = await service
        .from("moderation_keyword_rules")
        .insert({ keyword, scopes, enabled: true, created_by: user.id, updated_by: user.id })
        .select("id,keyword,scopes,enabled")
        .single();
      dbError(cErr);
      await recordModerationAudit(service, {
        actorId: user.id,
        action: "keyword_rule_created",
        targetType: "keyword_rule",
        targetId: created?.id || null,
        reason: `从评论提取关键词：${keyword}`,
        details: { after: created, rollback_available: true },
      });
      return { rule: created, created: true };
    }

    throw new ApiError(400, "不支持的评论批量操作");
  });
}
