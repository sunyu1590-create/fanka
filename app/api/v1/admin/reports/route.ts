import { NextRequest } from "next/server";
import { ApiError, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { signPostMedia } from "@/lib/server/media";
import { isVideoMediaPath } from "@/lib/media-path";
import { requirePermission } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const reportFields = "id,post_id,comment_id,reporter_id,reason,status,created_at,review_note,reviewed_at";

type MediaRow = { storage_path: string; sort_order: number };
type PostRow = {
  id: string;
  author_id: string;
  title: string;
  body: string;
  status: string;
  image_url: string | null;
  post_media?: MediaRow[];
};
type CommentRow = {
  id: string;
  author_id: string;
  body: string;
  status: string;
  post_id: string;
  created_at: string;
  deleted_at: string | null;
  ai_flag?: string | null;
  ai_score?: number | null;
  ai_reason?: string | null;
  deletion_source?: string | null;
  posts: { title: string } | { title: string }[] | null;
};
type ProfileRow = {
  id: string;
  nickname: string | null;
  avatar_url: string | null;
  created_at: string | null;
  reporter_downweighted?: boolean | null;
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "reports.manage");
    const admin = adminClient();
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "open";
    if (!["open", "resolved", "dismissed", "all"].includes(status)) throw new ApiError(400, "筛选状态无效");
    const grouped = params.get("grouped") === "1";
    const page = Math.max(1, Math.min(10000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 20));

    let query = admin.from("reports").select(reportFields, { count: "exact" }).order("created_at", { ascending: false });
    if (status !== "all") query = query.eq("status", status);
    const { data, error, count } = grouped
      ? await query.limit(300)
      : await query.range((page - 1) * limit, page * limit - 1);
    dbError(error);
    const rawRows = (data || []) as Array<{
      id: string;
      post_id: string | null;
      comment_id: string | null;
      reporter_id: string | null;
      reason: string;
      status: string;
      created_at: string;
      review_note: string | null;
      reviewed_at: string | null;
    }>;

    // Group open reports sharing the same target when grouped=1
    type GroupEntry = {
      primary: (typeof rawRows)[number];
      report_ids: string[];
      reasons: string[];
      reporter_ids: string[];
    };
    let entries: GroupEntry[];
    if (grouped) {
      const map = new Map<string, GroupEntry>();
      for (const row of rawRows) {
        const key = row.comment_id ? `comment:${row.comment_id}` : row.post_id ? `post:${row.post_id}` : `report:${row.id}`;
        const existing = map.get(key);
        if (existing) {
          existing.report_ids.push(row.id);
          if (row.reason && !existing.reasons.includes(row.reason)) existing.reasons.push(row.reason);
          if (row.reporter_id && !existing.reporter_ids.includes(row.reporter_id)) existing.reporter_ids.push(row.reporter_id);
        } else {
          map.set(key, {
            primary: row,
            report_ids: [row.id],
            reasons: row.reason ? [row.reason] : [],
            reporter_ids: row.reporter_id ? [row.reporter_id] : [],
          });
        }
      }
      entries = [...map.values()];
    } else {
      entries = rawRows.map((row) => ({
        primary: row,
        report_ids: [row.id],
        reasons: row.reason ? [row.reason] : [],
        reporter_ids: row.reporter_id ? [row.reporter_id] : [],
      }));
    }

    const postIds = [...new Set(entries.map((e) => e.primary.post_id).filter((id): id is string => Boolean(id)))];
    const commentIds = [...new Set(entries.map((e) => e.primary.comment_id).filter((id): id is string => Boolean(id)))];
    const reporterIds = [...new Set(entries.flatMap((e) => e.reporter_ids))];

    const [postsRes, commentsRes] = await Promise.all([
      postIds.length
        ? admin.from("posts").select("id,author_id,title,body,status,image_url,post_media(storage_path,sort_order)").in("id", postIds)
        : Promise.resolve({ data: [], error: null }),
      commentIds.length
        ? (async () => {
            const rich = await admin
              .from("comments")
              .select("id,author_id,body,status,post_id,created_at,deleted_at,ai_flag,ai_score,ai_reason,deletion_source,posts(title)")
              .in("id", commentIds);
            if (rich.error && isMissingColumnError(rich.error)) {
              return admin
                .from("comments")
                .select("id,author_id,body,status,post_id,created_at,deleted_at,posts(title)")
                .in("id", commentIds);
            }
            return rich;
          })()
        : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(postsRes.error);
    dbError(commentsRes.error);

    const postList = (postsRes.data || []) as unknown as PostRow[];
    const postMap = new Map(postList.map((post) => [post.id, post]));
    const commentRows = (commentsRes.data || []) as unknown as CommentRow[];
    const commentMap = new Map(commentRows.map((c) => [c.id, c]));

    const mediaPaths = [...new Set(postList.flatMap((post) => (post.post_media || []).map((item) => item.storage_path)))];
    const signed = mediaPaths.length ? await signPostMedia(admin, mediaPaths, 600) : { data: [], error: null };
    dbError(signed.error);
    const signedByPath = new Map((signed.data || []).map((item) => [item.path, item.signedUrl]));

    const offenderIds = [...new Set([
      ...postList.map((p) => p.author_id),
      ...commentRows.map((c) => c.author_id),
    ].filter(Boolean))];
    const allProfileIds = [...new Set([...offenderIds, ...reporterIds])];

    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [profilesRes, reporterStatsRes, violationsRes] = await Promise.all([
      allProfileIds.length
        ? (async () => {
            const rich = await admin
              .from("profiles")
              .select("id,nickname,avatar_url,created_at,reporter_downweighted")
              .in("id", allProfileIds);
            if (rich.error && isMissingColumnError(rich.error)) {
              return admin.from("profiles").select("id,nickname,avatar_url,created_at").in("id", allProfileIds);
            }
            return rich;
          })()
        : Promise.resolve({ data: [], error: null }),
      reporterIds.length
        ? admin.from("reports").select("reporter_id,status").in("reporter_id", reporterIds).limit(2000)
        : Promise.resolve({ data: [], error: null }),
      offenderIds.length
        ? admin
            .from("moderation_audit_logs")
            .select("target_id,action,details,created_at")
            .gte("created_at", thirtyDaysAgoIso)
            .in("action", ["comment_ai_auto_deleted", "comment_deleted", "comment_hidden", "post_hidden", "report_resolved"])
            .limit(2000)
        : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(profilesRes.error);
    const profileMap = new Map(((profilesRes.data || []) as ProfileRow[]).map((p) => [p.id, p]));

    // Reporter accuracy map
    const reporterAgg = new Map<string, { resolved: number; decided: number }>();
    for (const r of (reporterStatsRes.data || []) as Array<{ reporter_id: string | null; status: string }>) {
      if (!r.reporter_id || (r.status !== "resolved" && r.status !== "dismissed")) continue;
      const cur = reporterAgg.get(r.reporter_id) || { resolved: 0, decided: 0 };
      cur.decided += 1;
      if (r.status === "resolved") cur.resolved += 1;
      reporterAgg.set(r.reporter_id, cur);
    }

    // Offender 30d violation count
    const violationCountByUser = new Map<string, number>();
    for (const log of (violationsRes.data || []) as Array<{ target_id: string | null; details: Record<string, unknown> | null }>) {
      const uid = typeof log.details?.author_id === "string"
        ? log.details.author_id
        : typeof log.details?.authorId === "string"
          ? log.details.authorId
          : log.target_id;
      if (uid && offenderIds.includes(uid)) {
        violationCountByUser.set(uid, (violationCountByUser.get(uid) || 0) + 1);
      }
    }

    // Total reports per offender across loaded targets
    const totalReportsByOffender = new Map<string, number>();
    for (const e of entries) {
      const post = e.primary.post_id ? postMap.get(e.primary.post_id) : undefined;
      const comment = e.primary.comment_id ? commentMap.get(e.primary.comment_id) : undefined;
      const uid = comment?.author_id || post?.author_id;
      if (uid) totalReportsByOffender.set(uid, (totalReportsByOffender.get(uid) || 0) + e.report_ids.length);
    }

    // Fetch adjacent sibling comment context (prev / next) for top 40 comment reports
    const contextMap = new Map<string, { prev: { id: string; body: string; created_at: string } | null; next: { id: string; body: string; created_at: string } | null }>();
    const contextTargets = commentRows.slice(0, 40);
    await Promise.all(
      contextTargets.map(async (c) => {
        const [prevRes, nextRes] = await Promise.all([
          admin
            .from("comments")
            .select("id,body,created_at")
            .eq("post_id", c.post_id)
            .lt("created_at", c.created_at)
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          admin
            .from("comments")
            .select("id,body,created_at")
            .eq("post_id", c.post_id)
            .gt("created_at", c.created_at)
            .is("deleted_at", null)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle(),
        ]);
        contextMap.set(c.id, {
          prev: prevRes.data ? { id: prevRes.data.id, body: prevRes.data.body, created_at: prevRes.data.created_at } : null,
          next: nextRes.data ? { id: nextRes.data.id, body: nextRes.data.body, created_at: nextRes.data.created_at } : null,
        });
      }),
    );

    const enriched = entries.map((entry) => {
      const row = entry.primary;
      const post = row.post_id ? postMap.get(row.post_id) : undefined;
      const comment = row.comment_id ? commentMap.get(row.comment_id) : undefined;
      const commentPost = Array.isArray(comment?.posts) ? comment?.posts[0] : comment?.posts;

      const images = post ? [
        ...(post.image_url ? [post.image_url] : []),
        ...(post.post_media || []).sort((a, b) => a.sort_order - b.sort_order).flatMap((media) => {
          const url = signedByPath.get(media.storage_path);
          return url && !isVideoMediaPath(media.storage_path) ? [url] : [];
        }),
      ] : [];
      const videos = post ? (post.post_media || []).flatMap((media) => {
        const url = signedByPath.get(media.storage_path);
        return url && isVideoMediaPath(media.storage_path) ? [url] : [];
      }) : [];

      const offenderId = comment?.author_id || post?.author_id || null;
      const offenderProf = offenderId ? profileMap.get(offenderId) : undefined;
      const accountAgeDays = offenderProf?.created_at
        ? Math.max(0, Math.floor((Date.now() - Date.parse(offenderProf.created_at)) / 86_400_000))
        : null;

      const reporterProf = row.reporter_id ? profileMap.get(row.reporter_id) : undefined;
      const repStat = row.reporter_id ? reporterAgg.get(row.reporter_id) : undefined;
      const accuracy = repStat && repStat.decided > 0 ? Number((repStat.resolved / repStat.decided).toFixed(2)) : null;

      const isAiFlagged = Boolean(comment?.ai_flag && comment.ai_flag !== "safe");
      const downweighted = Boolean(reporterProf?.reporter_downweighted);
      const priorityScore =
        (isAiFlagged ? 1000 : 0) +
        (downweighted ? -200 : entry.report_ids.length * 100);

      return {
        priorityScore,
        item: {
          id: row.id,
          report_ids: entry.report_ids,
          report_count: entry.report_ids.length,
          reason: row.reason,
          reasons: entry.reasons,
          status: row.status,
          created_at: row.created_at,
          review_note: row.review_note,
          reviewed_at: row.reviewed_at,
          target: post && !comment
            ? {
                type: "post" as const,
                id: post.id,
                post_id: post.id,
                title: post.title,
                body: post.body,
                status: post.status,
                images,
                videos,
                ai_flag: null,
                ai_reason: null,
                ai_score: null,
                deletion_source: null,
              }
            : {
                type: "comment" as const,
                id: comment?.id || row.comment_id || null,
                post_id: comment?.post_id || row.post_id || null,
                title: commentPost?.title || "评论",
                body: comment?.deleted_at ? "[已删除]" : (comment?.body || "评论内容已删除"),
                status: comment?.deleted_at ? "deleted" : (comment?.status || "deleted"),
                images: [],
                videos: [],
                ai_flag: comment?.ai_flag || null,
                ai_reason: comment?.ai_reason || null,
                ai_score: comment?.ai_score ?? null,
                deletion_source: comment?.deletion_source || (comment?.deleted_at ? "self" : null),
              },
          offender: offenderId
            ? {
                id: offenderId,
                nickname: offenderProf?.nickname || "探索者",
                avatar_url: offenderProf?.avatar_url || null,
                violations_30d: violationCountByUser.get(offenderId) || 0,
                total_reports: totalReportsByOffender.get(offenderId) || 0,
                account_age_days: accountAgeDays,
              }
            : null,
          context: comment ? (contextMap.get(comment.id) || { prev: null, next: null }) : { prev: null, next: null },
          reporter: row.reporter_id
            ? {
                id: row.reporter_id,
                nickname: reporterProf?.nickname || "用户",
                accuracy,
                downweighted,
              }
            : null,
        },
      };
    });

    if (grouped || status === "open") {
      enriched.sort((a, b) => b.priorityScore - a.priorityScore || b.item.created_at.localeCompare(a.item.created_at));
    }

    const total = grouped ? enriched.length : (count || 0);
    const paged = grouped ? enriched.slice((page - 1) * limit, page * limit) : enriched;

    return {
      items: paged.map((e) => e.item),
      total,
      page,
      limit,
    };
  });
}
