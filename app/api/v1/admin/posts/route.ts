import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { signPostMedia } from "@/lib/server/media";
import { isVideoMediaPath, mediaBucketForPath } from "@/lib/media-path";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { getPostVideoSet, isVideoMediaRow } from "@/lib/server/review-modes";

type MediaRow = { storage_path: string; sort_order: number };
const first = <T,>(value: T | T[] | null | undefined): T | null => Array.isArray(value) ? value[0] || null : value || null;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requirePermission(req, "content.read");
    const params = req.nextUrl.searchParams;
    const mode = params.get("mode") || "review";
    const rawMedia = params.get("media") || "all";
    const mediaFilter = rawMedia === "video" || rawMedia === "article" ? rawMedia : "all";
    const rawReviewMode = params.get("reviewMode") || "all";
    const reviewModeFilter = rawReviewMode === "auto" || rawReviewMode === "manual" ? rawReviewMode : "all";
    const page = Math.max(1, Math.min(10000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 20));
    const from = (page - 1) * limit;

    if (mode === "manage") {
      const admin = adminClient();
      const status = params.get("status") || "all";
      const channel = params.get("channel") || "all";
      const q = (params.get("q") || "").trim().slice(0, 120);
      const authorQ = (params.get("author") || "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80);

      let authorIds: string[] | null = null;
      if (authorQ) {
        if (UUID_RE.test(authorQ)) {
          authorIds = [authorQ.match(UUID_RE)![0]];
        } else {
          const { data: profs, error: profErr } = await admin.from("profiles").select("id").ilike("nickname", `%${authorQ.replace(/[\\%_]/g, "\\$&")}%`).limit(50);
          dbError(profErr);
          authorIds = (profs || []).map((p) => String(p.id));
          if (!authorIds.length) return { items: [], total: 0, page, limit };
        }
      }

      let videoPostIdsFilter: string[] | null = null;
      if (mediaFilter !== "all") {
        const { data: vmRows, error: vmErr } = await admin
          .from("post_media")
          .select("post_id,storage_path,hls_manifest_path")
          .or("storage_path.ilike.%.mp4,storage_path.ilike.%.webm,storage_path.ilike.%.mov,storage_path.ilike.%.m4v,storage_path.ilike.%.m3u8,hls_manifest_path.not.is.null")
          .limit(500);
        dbError(vmErr);
        const ids = new Set<string>();
        for (const vm of vmRows || []) {
          if (isVideoMediaRow(vm as { storage_path?: string | null; hls_manifest_path?: string | null })) {
            ids.add(String((vm as { post_id: string }).post_id));
          }
        }
        videoPostIdsFilter = [...ids];
        if (mediaFilter === "video" && !videoPostIdsFilter.length) {
          return { items: [], total: 0, page, limit };
        }
      }

      let pq = admin
        .from("posts")
        .select("id,client_id,title,summary,channel,status,review_mode,author_id,created_at,updated_at,likes_count,comments_count,views_count", { count: "exact" })
        .order("created_at", { ascending: false });
      if (status !== "all") pq = pq.eq("status", status);
      if (channel !== "all") pq = pq.eq("channel", channel);
      if (reviewModeFilter !== "all") pq = pq.eq("review_mode", reviewModeFilter);
      if (authorIds) pq = pq.in("author_id", authorIds);
      if (mediaFilter === "video" && videoPostIdsFilter && videoPostIdsFilter.length <= 150) {
        pq = pq.in("id", videoPostIdsFilter);
      } else if (mediaFilter === "article" && videoPostIdsFilter && videoPostIdsFilter.length > 0 && videoPostIdsFilter.length <= 150) {
        pq = pq.not("id", "in", `(${videoPostIdsFilter.join(",")})`);
      }
      if (q) {
        const uuidMatch = q.match(UUID_RE);
        const clientMatch = q.match(/(?:\/p\/|[?&](?:post|postId|v)=)(\d{1,12})(?:[/?#&]|$)/i) || (/^\d{1,12}$/.test(q) ? [q, q] : null);
        if (uuidMatch) pq = pq.eq("id", uuidMatch[0]);
        else if (clientMatch) pq = pq.eq("client_id", Number(clientMatch[1]));
        else {
          const safeQ = q.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").slice(0, 80);
          if (safeQ) pq = pq.or(`title.ilike.%${safeQ}%,summary.ilike.%${safeQ}%`);
        }
      }

      const needMemoryMediaFilter = mediaFilter !== "all" && videoPostIdsFilter !== null && videoPostIdsFilter.length > 150;
      const { data, error, count } = needMemoryMediaFilter
        ? await pq.limit(500)
        : await pq.range(from, from + limit - 1);
      dbError(error);
      let rows = data || [];
      let total = count || 0;
      if (needMemoryMediaFilter && videoPostIdsFilter) {
        const vidSet = new Set(videoPostIdsFilter);
        const filtered = rows.filter((r) => (mediaFilter === "video" ? vidSet.has(String(r.id)) : !vidSet.has(String(r.id))));
        total = filtered.length;
        rows = filtered.slice(from, from + limit);
      }
      const aIds = [...new Set(rows.map((r) => r.author_id).filter(Boolean))];
      const [profsRes, videoSet] = await Promise.all([
        aIds.length ? admin.from("profiles").select("id,nickname").in("id", aIds) : Promise.resolve({ data: [] }),
        getPostVideoSet(admin, rows.map((r) => String(r.id))),
      ]);
      const nameById = new Map((profsRes.data || []).map((p) => [p.id, p.nickname || "探索者"]));
      return {
        items: rows.map((r) => ({
          ...r,
          review_mode: r.review_mode === "manual" ? "manual" : "auto",
          has_video: videoSet.has(String(r.id)),
          author: nameById.get(r.author_id) || "探索者",
        })),
        total,
        page,
        limit,
      };
    }

    const fetchWindow = mediaFilter !== "all" || reviewModeFilter !== "all"
      ? Math.min(499, Math.max(199, from + limit - 1))
      : from + limit - 1;
    let newPostsQuery = db
      .from("posts")
      .select("id,title,body,status,review_mode,created_at,image_url,profiles!posts_author_id_fkey(nickname),post_media(storage_path,sort_order)", { count: "exact" })
      .eq("channel", "community")
      .eq("status", "pending_review");
    if (reviewModeFilter !== "all") {
      newPostsQuery = newPostsQuery.eq("review_mode", reviewModeFilter);
    }
    let revisionsQuery = db
      .from("post_revisions")
      .select("post_id,payload,created_at,posts!inner(id,title,body,status,review_mode,author_id,channel,profiles!posts_author_id_fkey(nickname))", { count: "exact" })
      .eq("status", "pending")
      .eq("posts.channel", "community");
    if (reviewModeFilter !== "all") {
      revisionsQuery = revisionsQuery.eq("posts.review_mode", reviewModeFilter);
    }
    const [newPosts, revisions] = await Promise.all([
      newPostsQuery.order("created_at", { ascending: true }).range(0, fetchWindow),
      revisionsQuery.order("created_at", { ascending: true }).range(0, fetchWindow),
    ]);
    dbError(newPosts.error); dbError(revisions.error);
    const newRows = (newPosts.data || []) as unknown as { id: string; title: string; body: string; status: string; review_mode?: string; created_at: string; image_url: string | null; profiles: { nickname: string } | { nickname: string }[] | null; post_media?: MediaRow[] }[];
    const revisionRows = (revisions.data || []) as unknown as { post_id: string; payload: Record<string, unknown>; created_at: string; posts: { title: string; body: string; status: string; review_mode?: string; profiles: { nickname: string } | { nickname: string }[] | null } | { title: string; body: string; status: string; review_mode?: string; profiles: { nickname: string } | { nickname: string }[] | null }[] }[];
    const allSubmissions = [
      ...newRows.map((post) => {
        const paths = (post.post_media || []).slice().sort((a, b) => a.sort_order - b.sort_order).map((item) => item.storage_path);
        return { kind: "new" as const, id: post.id, title: post.title, body: post.body, status: post.status, review_mode: post.review_mode === "manual" ? "manual" as const : "auto" as const, has_video: paths.some((p) => isVideoMediaPath(p)), created_at: post.created_at, author: first(post.profiles)?.nickname || "探索者", originalTitle: null, originalBody: null, paths, coverUrl: post.image_url };
      }),
      ...revisionRows.flatMap((revision) => {
        const post = first(revision.posts);
        if (!post || post.status !== "published") return [];
        const paths = Array.isArray(revision.payload.mediaPaths) ? revision.payload.mediaPaths.filter((path): path is string => typeof path === "string") : [];
        return [{ kind: "revision" as const, id: revision.post_id, title: String(revision.payload.title || ""), body: String(revision.payload.body || ""), status: "pending_review", review_mode: post.review_mode === "manual" ? "manual" as const : "auto" as const, has_video: paths.some((p) => isVideoMediaPath(p)), created_at: revision.created_at, author: first(post.profiles)?.nickname || "探索者", originalTitle: post.title, originalBody: String(post.body || ""), paths, coverUrl: typeof revision.payload.coverUrl === "string" ? revision.payload.coverUrl : null }];
      }),
    ].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const filteredSubmissions = allSubmissions.filter((item) => {
      if (reviewModeFilter !== "all" && item.review_mode !== reviewModeFilter) return false;
      if (mediaFilter === "video" && !item.has_video) return false;
      if (mediaFilter === "article" && item.has_video) return false;
      return true;
    });
    const total = mediaFilter !== "all"
      ? filteredSubmissions.length
      : (newPosts.count || 0) + (revisions.count || 0);
    const submissions = filteredSubmissions.slice(from, from + limit);
    const allPaths = [...new Set(submissions.flatMap((submission) => submission.paths))];
    const signed = allPaths.length ? await signPostMedia(db, allPaths, 600) : { data: [], error: null };
    dbError(signed.error);
    const signedByPath = new Map((signed.data || []).flatMap((item) => item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : []));
    return {
      items: submissions.map((submission) => ({ id: submission.id, title: submission.title, body: submission.body, status: submission.status, review_mode: submission.review_mode, has_video: submission.has_video, created_at: submission.created_at, author: submission.author, originalTitle: submission.originalTitle, originalBody: submission.originalBody || null, kind: submission.kind, images: [...(submission.coverUrl ? [submission.coverUrl] : []), ...submission.paths.flatMap((path) => !isVideoMediaPath(path) && signedByPath.has(path) ? [signedByPath.get(path)!] : [])], videos: submission.paths.flatMap((path) => isVideoMediaPath(path) && signedByPath.has(path) ? [signedByPath.get(path)!] : []) })),
      total,
      page,
      limit,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "content.manage");
    const admin = adminClient();
    const body = await jsonBody(req);
    const action = String(body.action || "");
    if (!["batch_approve", "batch_hide", "batch_delete"].includes(action)) {
      throw new ApiError(400, "不支持的批量作品操作");
    }
    const rawIds = Array.isArray(body.postIds) ? body.postIds : [];
    const postIds = [...new Set(rawIds.map((x) => String(x || "").trim()).filter((x) => UUID_RE.test(x)))].slice(0, 100);
    if (!postIds.length) throw new ApiError(400, "请选择至少一篇作品");
    const reason = typeof body.reason === "string" && body.reason.trim().length >= 2
      ? body.reason.trim().slice(0, 300)
      : action === "batch_approve" ? "批量审核通过" : "违反社区规范，批量处置";

    const { data: rows, error: fetchErr } = await admin.from("posts").select("id,title,author_id,client_id").in("id", postIds);
    dbError(fetchErr);
    const list = rows || [];
    if (!list.length) throw new ApiError(404, "未找到选中作品");

    if (action === "batch_delete") {
      const { data: mediaList } = await admin.from("post_media").select("storage_path,thumbnail_path,retina_thumbnail_path,motion_video_path").in("post_id", postIds);
      const byBucket = new Map<string, string[]>();
      for (const m of mediaList || []) {
        for (const p of [m.storage_path, m.thumbnail_path, m.retina_thumbnail_path, m.motion_video_path]) {
          if (typeof p === "string" && p.trim() && !p.startsWith("http")) {
            const bucket = mediaBucketForPath(p);
            byBucket.set(bucket, [...(byBucket.get(bucket) || []), p]);
          }
        }
      }
      for (const [bucket, paths] of byBucket.entries()) {
        if (paths.length) await admin.storage.from(bucket).remove(paths).catch(() => {});
      }
      await admin.from("post_media").delete().in("post_id", postIds);
      const { error: delErr } = await admin.from("posts").delete().in("id", postIds);
      dbError(delErr);
    } else {
      const nextStatus = action === "batch_approve" ? "published" : "hidden";
      const { error: updErr } = await admin.from("posts").update({
        status: nextStatus,
        moderation_review_note: reason,
        moderation_reviewed_at: new Date().toISOString(),
        moderation_reviewed_by: user.id,
        updated_at: new Date().toISOString(),
      }).in("id", postIds);
      dbError(updErr);
    }

    await Promise.all(
      list.map(async (p) => {
        await recordModerationAudit(admin, {
          actorId: user.id,
          action: action === "batch_delete" ? "post_batch_deleted" : action === "batch_approve" ? "post_approved" : "post_hidden",
          targetType: "post",
          targetId: String(p.id),
          reason,
        });
        if (p.author_id) {
          await dispatchUserInboxNotice(admin, {
            userId: String(p.author_id),
            actorId: user.id,
            title: action === "batch_approve"
              ? `作品审核通过：《${String(p.title || "你的作品").slice(0, 36)}》`
              : `作品处置通知：《${String(p.title || "你的作品").slice(0, 36)}》`,
            body: action === "batch_approve"
              ? `你的作品已通过审核并公开显示。\n\n说明：${reason}`
              : `你的作品已被管理员${action === "batch_delete" ? "永久删除" : "下架隐藏"}。\n\n原因：${reason}`,
            actionLabel: action === "batch_approve" ? "查看作品" : "去申诉",
            actionUrl: action === "batch_approve" ? `/p/${p.client_id ?? p.id}` : "/?settings=feedback",
          });
        }
      }),
    );

    return { affected: list.length, action };
  });
}
