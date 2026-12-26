import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { computeCreatorMilestone, formatCreatorSentence } from "@/lib/growth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const admin = adminClient();
    const days = req.nextUrl.searchParams.get("days") === "30" ? 30 : 7;
    const sinceIso = new Date(Date.now() - days * 86400 * 1000).toISOString();

    const [postsRes, seriesRes, followersTotalRes, followersPeriodRes] = await Promise.all([
      admin
        .from("posts")
        .select("id,client_id,title,image_url,view_count,created_at")
        .eq("author_id", user!.id)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(200),
      admin
        .from("post_series")
        .select("id,title")
        .eq("creator_id", user!.id)
        .limit(50),
      admin
        .from("creator_follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("creator_id", user!.id),
      admin
        .from("creator_follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("creator_id", user!.id)
        .gte("created_at", sinceIso),
    ]);
    dbError(postsRes.error);

    const posts = (postsRes.data || []) as Array<{
      id: string;
      client_id: number;
      title: string;
      image_url: string | null;
      view_count: number | null;
      created_at: string;
    }>;
    const postIds = posts.map((p) => String(p.id));
    const seriesList = (seriesRes.data || []) as Array<{ id: string; title: string }>;
    const seriesIds = seriesList.map((s) => String(s.id));

    let periodViews = 0;
    let totalViews = posts.reduce((sum, p) => sum + Number(p.view_count || 0), 0);
    let periodLikes = 0;
    let periodSaves = 0;
    let periodComments = 0;
    const viewsByPost = new Map<string, number>();
    const likesByPost = new Map<string, number>();
    const savesByPost = new Map<string, number>();

    if (postIds.length) {
      const [interViewsRes, interLikesRes, savesRes, commentsRes] = await Promise.all([
        admin
          .from("user_interactions")
          .select("post_id")
          .in("post_id", postIds)
          .gte("opened_at", sinceIso)
          .limit(3000),
        admin
          .from("user_interactions")
          .select("post_id")
          .in("post_id", postIds)
          .eq("liked", true)
          .gte("liked_at", sinceIso)
          .limit(2000),
        admin
          .from("bookmarks")
          .select("post_id")
          .in("post_id", postIds)
          .gte("created_at", sinceIso)
          .limit(2000),
        admin
          .from("comments")
          .select("post_id", { count: "exact", head: true })
          .in("post_id", postIds)
          .eq("status", "visible")
          .neq("author_id", user!.id)
          .gte("created_at", sinceIso),
      ]);

      for (const r of interViewsRes.data || []) {
        const pid = String(r.post_id);
        periodViews += 1;
        viewsByPost.set(pid, (viewsByPost.get(pid) || 0) + 1);
      }
      for (const r of interLikesRes.data || []) {
        const pid = String(r.post_id);
        periodLikes += 1;
        likesByPost.set(pid, (likesByPost.get(pid) || 0) + 1);
      }
      for (const r of savesRes.data || []) {
        const pid = String(r.post_id);
        periodSaves += 1;
        savesByPost.set(pid, (savesByPost.get(pid) || 0) + 1);
      }
      periodComments = Number(commentsRes.count || 0);
      totalViews = Math.max(totalViews, periodViews);
    }

    // Series urge counts (gracefully skip if migration hasn't applied yet)
    let totalUrges = 0;
    let periodUrges = 0;
    let mostUrgedSeries: { id: string; title: string; urgeCount: number; periodUrgeCount: number } | null = null;
    if (seriesIds.length) {
      const urgesRes = await admin
        .from("series_urges")
        .select("series_id,created_at")
        .in("series_id", seriesIds)
        .limit(2000);
      if (!urgesRes.error && urgesRes.data) {
        const totalMap = new Map<string, number>();
        const periodMap = new Map<string, number>();
        const sinceMs = Date.parse(sinceIso);
        for (const row of urgesRes.data) {
          const sid = String(row.series_id);
          totalUrges += 1;
          totalMap.set(sid, (totalMap.get(sid) || 0) + 1);
          if (Date.parse(String(row.created_at)) >= sinceMs) {
            periodUrges += 1;
            periodMap.set(sid, (periodMap.get(sid) || 0) + 1);
          }
        }
        const bestEntry = [...totalMap.entries()].sort((a, b) => b[1] - a[1])[0];
        if (bestEntry) {
          const meta = seriesList.find((s) => String(s.id) === bestEntry[0]);
          if (meta) {
            mostUrgedSeries = {
              id: meta.id,
              title: meta.title,
              urgeCount: bestEntry[1],
              periodUrgeCount: periodMap.get(bestEntry[0]) || 0,
            };
          }
        }
      }
    }

    const periodFollowers = Number(followersPeriodRes.count || 0);
    const totalFollowers = Number(followersTotalRes.count || 0);

    // Pick standout post based on recent engagement score (or fallback to highest view_count)
    let topPost: { id: string; clientId: number; title: string; image: string | null; views: number; likes: number; saves: number } | null = null;
    if (posts.length) {
      const scored = posts
        .map((p) => {
          const pid = String(p.id);
          const v = viewsByPost.get(pid) || 0;
          const l = likesByPost.get(pid) || 0;
          const s = savesByPost.get(pid) || 0;
          const score = v + l * 3 + s * 4;
          return { p, v, l, s, score, lifetime: Number(p.view_count || 0) };
        })
        .sort((a, b) => b.score - a.score || b.lifetime - a.lifetime)[0];
      if (scored) {
        topPost = {
          id: scored.p.id,
          clientId: Number(scored.p.client_id),
          title: scored.p.title,
          image: scored.p.image_url || null,
          views: scored.score > 0 ? scored.v : scored.lifetime,
          likes: scored.l,
          saves: scored.s,
        };
      }
    }

    const sentence = formatCreatorSentence({
      days,
      publishedCount: posts.length,
      periodViews,
      periodLikes,
      periodSaves,
      periodFollowers,
      periodUrges,
    });
    const milestone = computeCreatorMilestone({
      publishedCount: posts.length,
      periodViews,
      totalViews,
      periodFollowers,
      totalUrges,
    });

    return {
      days,
      publishedCount: posts.length,
      periodViews,
      totalViews,
      periodLikes,
      periodSaves,
      periodComments,
      periodFollowers,
      totalFollowers,
      totalUrges,
      periodUrges,
      topPost,
      mostUrgedSeries,
      sentence,
      milestone,
    };
  });
}
