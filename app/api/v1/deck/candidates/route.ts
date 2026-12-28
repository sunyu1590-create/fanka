import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { interleaveDailyApps, rankBalancedDailyCandidates } from "@/lib/daily";
import { loadConfig } from "@/lib/server/distribution";
import { loadRankedFlipAppIds } from "@/lib/server/flip-apps";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const response = await respond(async () => {
    const { db, user } = await context(req, false);
    const [postsResult, interestsResult, interactionsResult, profileResult, distConfig] = await Promise.all([
      db.from("posts")
        .select("id,client_id,channel,created_at,featured_at,view_count,interest_tags!posts_tag_id_fkey(name)")
        .eq("status", "published")
        .eq("visibility", "public")
        .in("channel", ["community", "ai"])
        .order("created_at", { ascending: false })
        .limit(1000),
      user
        ? db.from("user_interests").select("interest_tags(name)").eq("user_id", user.id)
        : Promise.resolve({ data: [], error: null }),
      user
        ? db.from("user_interactions").select("post_id,opened_at,viewed_at,skipped_at").eq("user_id", user.id)
            .or(`opened_at.gte.${new Date(Date.now() - 21 * 86_400_000).toISOString()},viewed_at.gte.${new Date(Date.now() - 21 * 86_400_000).toISOString()},skipped_at.gte.${new Date(Date.now() - 21 * 86_400_000).toISOString()}`)
            .limit(5000)
        : Promise.resolve({ data: [], error: null }),
      user ? db.from("profiles").select("timezone").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      loadConfig(db).catch(() => null),
    ]);
    dbError(postsResult.error);
    dbError(interestsResult.error);
    dbError(interactionsResult.error);
    dbError(profileResult.error);

    const posts = (postsResult.data || []) as unknown as Array<{
      id: string;
      client_id: number;
      channel: "community" | "ai";
      created_at: string;
      featured_at: string | null;
      view_count: number | null;
      interest_tags: { name: string } | { name: string }[] | null;
    }>;
    if (!posts.length) return [];
    const postIdChunks: string[][] = [];
    for (let i = 0; i < posts.length; i += 100) {
      postIdChunks.push(posts.slice(i, i + 100).map((post) => post.id));
    }
    const ratingChunks = await Promise.all(
      postIdChunks.map((chunk) =>
        db.from("post_rating_stats").select("post_id,rating_count,rating_sum").in("post_id", chunk),
      ),
    );
    const ratings: Array<{ post_id: string; rating_count: number | null; rating_sum: number | null }> = [];
    for (const chunkRes of ratingChunks) {
      dbError(chunkRes.error);
      if (chunkRes.data?.length) ratings.push(...chunkRes.data);
    }
    const ratingsById = new Map(ratings.map((row) => [row.post_id, row]));
    const interestRows = (interestsResult.data || []) as unknown as Array<{ interest_tags: { name: string } | { name: string }[] | null }>;
    const interestNames = interestRows.flatMap((row) => {
      const topic = row.interest_tags;
      const value = Array.isArray(topic) ? topic[0]?.name : topic?.name;
      return typeof value === "string" ? [value] : [];
    });
    const clientIdByPostId = new Map(posts.map((post) => [post.id, Number(post.client_id)]));
    const recentIds = (interactionsResult.data || []).flatMap((row) => {
      const clientId = clientIdByPostId.get(row.post_id);
      return clientId ? [clientId] : [];
    });
    const timezone = profileResult.data?.timezone || "Asia/Shanghai";
    let seed = "";
    try {
      seed = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
      }).format(new Date());
    } catch {
      seed = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
      }).format(new Date());
    }
    const postIds = rankBalancedDailyCandidates(posts.map((post) => {
      const rating = ratingsById.get(post.id);
      const count = Number(rating?.rating_count || 0);
      return {
        id: Number(post.client_id),
        channel: post.channel === "ai" ? "ai" as const : "community" as const,
        tag: Array.isArray(post.interest_tags) ? post.interest_tags[0]?.name : post.interest_tags?.name,
        createdAt: post.created_at,
        featuredAt: post.featured_at,
        viewCount: Number(post.view_count || 0),
        ratingAverage: count ? Number(rating!.rating_sum || 0) / count : 0,
        ratingCount: count,
      };
    }), interestNames, recentIds.filter(Number.isSafeInteger), 50, seed);
    const flipCfg = distConfig?.config?.flipApps;
    const effectiveRatio = flipCfg?.ratioPercent && flipCfg.ratioPercent >= 25 ? flipCfg.ratioPercent : 30;
    const effectiveMaxPerDeck = Math.max(flipCfg?.maxPerDeck ?? 15, Math.round((50 * effectiveRatio) / 100));
    const mixedIds = (!flipCfg || flipCfg.enabled)
      ? interleaveDailyApps(
          postIds,
          await loadRankedFlipAppIds(user?.id || null, {
            gravity: flipCfg?.gravity ?? 0.45,
            freshBoostDays: flipCfg?.freshBoostDays ?? 14,
          }),
          {
            maxPerDeck: effectiveMaxPerDeck,
            ratioPercent: effectiveRatio,
            limit: 50,
            seed,
          },
        )
      : postIds;
    return mixedIds.map((id) => ({ id }));
  });
  if (response.ok) response.headers.set("Cache-Control", "private, no-store");
  return response;
}
