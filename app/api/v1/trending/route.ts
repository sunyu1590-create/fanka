/**
 * 趋势热榜 API：基于 content_events 最近窗口内的交互密度 + 排行榜快照
 * 返回 topN 条当前最热内容（帖子 / 合集），支持种类过滤。
 */
import { NextRequest } from "next/server";
import { ApiError, client, context, mergeVaryHeader, respond } from "@/lib/server/api";
import { loadConfig } from "@/lib/server/distribution";
import { adminClient } from "@/lib/server/admin-client";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import type { SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TrendingEntity {
  entity_id: string;
  entity_type: string;
  event_count: number;
}

interface PostRow {
  id: string;
  title: string;
  excerpt: string;
  cover: string | null;
  channel: string;
  kind: string;
  tag_id: number;
  author_id: string;
  created_at: string;
  status: string;
}

interface SeriesRow {
  id: string;
  title: string;
  description: string;
  cover: string | null;
  channel: string;
  kind: string;
  tag_id: number;
  author_id: string;
  created_at: string;
  approval_status: string;
}

interface EnrichedItem extends Record<string, unknown> {
  entity_type: string;
  hot_score: number;
  id: string;
  title: string;
}

export async function GET(req: NextRequest) {
  const isAuthed = Boolean(req.headers.get("authorization"));
  const response = await respond(async () => {
    await context(req, false);
    return getCachedOrFetch(
      "api:trending",
      async () => {
        const anonDb = client();
        const dbc = adminClient();
        const config = (await loadConfig(anonDb)).config;
        const { windowHours, minEventCount, topN } = config.trending;

        const since = new Date(Date.now() - windowHours * 3600_000).toISOString();

        const { data: hotEntities, error: hotErr } = await dbc.rpc("get_trending_entities", {
          _since: since,
          _min_events: minEventCount,
          _limit: topN * 2,
        });
        if (hotErr) {
          if ((hotErr as { code?: string }).code === "PGRST202") {
            return await fallbackRankings(anonDb, topN);
          }
          console.error("[trending] get_trending_entities failed", hotErr);
          throw new ApiError(503, "热榜数据暂时不可用");
        }

        const entities = (hotEntities || []) as TrendingEntity[];
        if (entities.length === 0) {
          return await fallbackRankings(anonDb, topN);
        }

        const postIds = entities.filter((e) => e.entity_type === "post").map((e) => e.entity_id);
        const seriesIds = entities.filter((e) => e.entity_type === "series").map((e) => e.entity_id);

        const [postRows, seriesRows] = await Promise.all([
          postIds.length
            ? anonDb.from("posts").select("id,title,excerpt,cover,channel,kind,tag_id,author_id,created_at,status").in("id", postIds).eq("status", "published").eq("visibility", "public")
            : { data: [], error: null },
          seriesIds.length
            ? anonDb.from("post_series").select("id,title,description,cover,channel,kind,tag_id,author_id,created_at,approval_status").in("id", seriesIds).eq("approval_status", "approved").eq("is_public", true)
            : { data: [], error: null },
        ]);
        if (postRows.error) {
          console.error("[trending] postRows failed", postRows.error);
          throw new ApiError(503, "热榜内容暂时不可用");
        }
        if (seriesRows.error) {
          console.error("[trending] seriesRows failed", seriesRows.error);
          throw new ApiError(503, "热榜合集暂时不可用");
        }

        const eventMap = new Map<string, number>(entities.map((e) => [e.entity_id, e.event_count]));
        const rawPosts = (postRows.data || []) as PostRow[];
        const rawSeries = (seriesRows.data || []) as SeriesRow[];
        const authorIds = [...new Set([...rawPosts.map((p) => p.author_id), ...rawSeries.map((s) => s.author_id)].filter(Boolean))];
        let privateAuthors = new Set<string>();
        if (authorIds.length) {
          const { data: profs, error: profErr } = await dbc.from("profiles").select("id,notes_private").in("id", authorIds);
          if (profErr) {
            console.error("[trending] profiles lookup failed", profErr);
            throw new ApiError(503, "热榜作者信息暂时不可用");
          }
          privateAuthors = new Set((profs || []).filter((p) => p.notes_private === true).map((p) => String(p.id)));
        }
        const posts = rawPosts.filter((p) => !privateAuthors.has(p.author_id));
        const series = rawSeries.filter((s) => !privateAuthors.has(s.author_id));

        const enrichedPosts = posts.map((p) => ({ ...p, __type: "post", __score: eventMap.get(p.id) || 0 }));
        const enrichedSeries = series.map((s) => ({ ...s, __type: "series", __score: eventMap.get(s.id) || 0 }));

        const items: EnrichedItem[] = [...enrichedPosts, ...enrichedSeries]
          .sort((a, b) => (b.__score as number) - (a.__score as number))
          .slice(0, topN)
          .map(({ __type, __score, ...rest }) => ({ entity_type: __type as string, hot_score: __score as number, ...rest } as EnrichedItem));

        return { window_hours: windowHours, generated_at: new Date().toISOString(), items };
      },
      { ttlMs: 30_000, staleMs: 60_000 },
    );
  });
  response.headers.set("Vary", mergeVaryHeader(response.headers.get("Vary"), "Authorization"));
  if (response.ok) {
    response.headers.set(
      "Cache-Control",
      isAuthed ? "private, no-store" : "public, max-age=0, s-maxage=30, stale-while-revalidate=60",
    );
  } else {
    response.headers.set("Cache-Control", "no-store");
  }
  return response;
}

async function fallbackRankings(db: SupabaseClient, topN: number) {
  const { data: snap } = await db.from("ranking_snapshots").select("payload").eq("key", "global").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  const payload = (snap as { payload?: { items?: unknown[] } } | null)?.payload;
  const items = (payload?.items || []).slice(0, topN);
  return { window_hours: 0, fallback: true, generated_at: new Date().toISOString(), items };
}
