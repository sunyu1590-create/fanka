import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { adminClient } from "@/lib/server/admin-client";
import { isStaffRole } from "@/lib/server/require-permission";
import {
  checkKeywordRulesAndCount,
  enforcePostCommentMode,
  loadCommentAiPolicy,
  screenCommentAsyncOrSync,
} from "@/lib/server/comment-ai-screen";
import { sanitizeAndCanonicalizeCommentReferences } from "@/lib/server/comment-references";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { guestAccessLimits } from "@/lib/server/guest-flip-quota";

type Params = { params: Promise<{ id: string }> };

const REACTION_PAGE_SIZE = 1000;
const REACTION_PAGE_SCAN_CAP = 20_000;

async function loadCommentLikeCounts(
  db: Awaited<ReturnType<typeof context>>["db"],
  commentIds: string[],
): Promise<Map<string, number>> {
  const countById = new Map<string, number>();
  if (!commentIds.length) return countById;
  const firstPage = await db
    .from("comment_reactions")
    .select("comment_id", { count: "exact" })
    .in("comment_id", commentIds)
    .eq("kind", "like")
    .order("comment_id", { ascending: true })
    .order("user_id", { ascending: true })
    .range(0, REACTION_PAGE_SIZE - 1);
  dbError(firstPage.error);
  const totalRows = firstPage.count ?? (firstPage.data?.length || 0);
  if (totalRows > REACTION_PAGE_SCAN_CAP) {
    const counts = await Promise.all(
      commentIds.map(async (cid) => {
        const res = await db
          .from("comment_reactions")
          .select("comment_id", { count: "exact", head: true })
          .eq("comment_id", cid)
          .eq("kind", "like");
        dbError(res.error);
        return [cid, res.count || 0] as const;
      }),
    );
    for (const [cid, c] of counts) countById.set(cid, c);
    return countById;
  }
  for (const row of (firstPage.data || []) as { comment_id: string }[]) {
    countById.set(row.comment_id, (countById.get(row.comment_id) || 0) + 1);
  }
  if (totalRows > REACTION_PAGE_SIZE) {
    const starts: number[] = [];
    for (let offset = REACTION_PAGE_SIZE; offset < totalRows; offset += REACTION_PAGE_SIZE) {
      starts.push(offset);
    }
    const pages = await Promise.all(
      starts.map((offset) =>
        db
          .from("comment_reactions")
          .select("comment_id")
          .in("comment_id", commentIds)
          .eq("kind", "like")
          .order("comment_id", { ascending: true })
          .order("user_id", { ascending: true })
          .range(offset, offset + REACTION_PAGE_SIZE - 1),
      ),
    );
    for (const page of pages) {
      dbError(page.error);
      for (const row of (page.data || []) as { comment_id: string }[]) {
        countById.set(row.comment_id, (countById.get(row.comment_id) || 0) + 1);
      }
    }
  }
  return countById;
}

export async function GET(req: NextRequest, { params }: Params) {
  let isAuthed = false;
  const response = await respond(async () => {
    const { db, user } = await context(req, false);
    isAuthed = Boolean(user);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "detail");
    }
    const postId = uuid((await params).id);
    const sort = req.nextUrl.searchParams.get("sort") === "hot" ? "hot" : "new";
    const page = user ? Math.max(1, Math.min(1000, Number(req.nextUrl.searchParams.get("page")) || 1)) : 1;
    const requestedLimit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 30));
    const limit = user ? requestedLimit : Math.min(requestedLimit, guestAccessLimits.comments);
    const start = (page - 1) * limit;
    const hotWindow = 100;
    let query = db.from("comments").select("id,author_id,parent_id,body,created_at,pinned,pinned_at", { count: "exact" })
      .eq("post_id", postId).eq("status", "visible").is("deleted_at", null)
      .order("pinned", { ascending: false })
      .order("pinned_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true });
    if (sort === "new") query = query.range(start, start + limit - 1);
    else query = query.limit(hotWindow);
    const [postMeta, queryResult] = await Promise.all([
      db.from("posts").select("author_id").eq("id", postId).maybeSingle(),
      query,
    ]);
    const postAuthorId = postMeta.data?.author_id || null;
    const { data, error, count } = queryResult;
    dbError(error);
    const comments = data || [];
    const commentIds = comments.map((item) => item.id);
    const authorIds = [...new Set(comments.map((item) => item.author_id))];
    const [profiles, countById, ownLikesRes, authorLikesRes] = await Promise.all([
      authorIds.length ? db.from("profiles").select("id,nickname,avatar_url").in("id", authorIds) : Promise.resolve({ data: [], error: null }),
      loadCommentLikeCounts(db, commentIds),
      commentIds.length && user?.id
        ? db.from("comment_reactions").select("comment_id").in("comment_id", commentIds).eq("kind", "like").eq("user_id", user.id)
        : Promise.resolve({ data: [], error: null }),
      commentIds.length && postAuthorId
        ? db.from("comment_reactions").select("comment_id").in("comment_id", commentIds).eq("kind", "like").eq("user_id", postAuthorId)
        : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(profiles.error); dbError(ownLikesRes.error); dbError(authorLikesRes.error);
    const authorById = new Map((profiles.data || []).map((profile) => [profile.id, profile]));
    const ownLikes = new Set(((ownLikesRes.data || []) as { comment_id: string }[]).map((r) => r.comment_id));
    const authorLikes = new Set(((authorLikesRes.data || []) as { comment_id: string }[]).map((r) => r.comment_id));
    let result = comments.map((comment) => ({
      ...comment,
      author: authorById.get(comment.author_id) || null,
      isAuthor: Boolean(postAuthorId && comment.author_id === postAuthorId),
      likeCount: countById.get(comment.id) || 0,
      liked: ownLikes.has(comment.id),
      authorLiked: authorLikes.has(comment.id),
    }));
    if (sort === "hot") {
      result = result.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.likeCount - a.likeCount || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)).slice(start, start + limit);
    }
    const total = count || 0;
    const hasMore = user
      ? (sort === "hot" ? start + result.length < Math.min(total, hotWindow) : start + comments.length < total)
      : false;
    return {
      items: result,
      total,
      has_more: hasMore,
      guest_capped: !user && total > guestAccessLimits.comments,
      hot_window_limited: sort === "hot" && total > hotWindow,
      page,
      limit,
    };
  });
  response.headers.set("Vary", response.headers.get("Vary") ? `${response.headers.get("Vary")}, Authorization` : "Authorization");
  if (response.ok) {
    response.headers.set(
      "Cache-Control",
      isAuthed ? "private, no-store" : "public, max-age=0, s-maxage=15, stale-while-revalidate=60",
    );
  }
  return response;
}

export async function POST(req: NextRequest, { params }: Params) {
  return respond(async () => {
    await requireFeature("comment");
    const { db, user } = await context(req);
    await requireAbility(user!.id, "comment");
    const body = await jsonBody(req);
    const postId = uuid((await params).id);
    const parentId = body.parent_id ? uuid(body.parent_id, "回复目标") : null;
    const rawCommentText = textField(body.body, "评论", 1, 1000);
    const admin = adminClient();
    const [{ data: viewerProfile }, policy] = await Promise.all([
      admin.from("profiles").select("role").eq("id", user!.id).maybeSingle(),
      loadCommentAiPolicy(admin),
    ]);
    const isStaff = isStaffRole(viewerProfile?.role);
    const modeCheck = await enforcePostCommentMode(admin, postId, user!.id, isStaff);
    const commentText = await sanitizeAndCanonicalizeCommentReferences(admin, rawCommentText);

    if (parentId) {
      const { data: parent, error: parentError } = await db.from("comments").select("id,post_id,status,deleted_at").eq("id", parentId).maybeSingle();
      dbError(parentError);
      if (!parent || parent.post_id !== postId || parent.status !== "visible" || parent.deleted_at) throw new ApiError(400, "回复目标无效或已删除");
    }

    const matchedRule = await checkKeywordRulesAndCount(admin, commentText, "comment");
    if (matchedRule && policy.keywords_block) {
      throw new ApiError(400, "评论包含暂不允许发布的关键词，请修改后再提交", {
        code: "comment_keyword_blocked",
      });
    }

    const writer = modeCheck.holdHidden ? admin : db;
    const insertPayload = {
      post_id: postId,
      author_id: user!.id,
      body: commentText,
      parent_id: parentId,
      ...(modeCheck.holdHidden ? { status: "hidden" } : {}),
    };
    const { data, error } = await writer.from("comments").insert(insertPayload).select("id,author_id,parent_id,body,created_at").single();
    dbError(error);
    if (!data) throw new ApiError(500, "评论未保存");

    if (!modeCheck.holdHidden && !isStaff) {
      const screenResult = await screenCommentAsyncOrSync(admin, {
        commentId: data.id,
        postId,
        authorId: user!.id,
        body: commentText,
      });
      if (screenResult.autoDeleted) {
        throw new ApiError(400, "评论含辱骂或违规内容，已被 AI 自动删除", {
          code: "comment_ai_deleted",
          details: { reason: screenResult.verdict.reason, score: screenResult.verdict.score },
        });
      }
      if (screenResult.autoHidden) {
        throw new ApiError(400, "评论涉嫌违规，已进入人工复核", {
          code: "comment_ai_hidden",
          details: { reason: screenResult.verdict.reason },
        });
      }
    }

    const { data: profile } = await db.from("profiles").select("id,nickname,avatar_url").eq("id", user!.id).maybeSingle();
    return {
      ...data,
      author: profile || null,
      likeCount: 0,
      liked: false,
      ...(modeCheck.holdHidden ? { held_for_review: true } : {}),
    };
  });
}
