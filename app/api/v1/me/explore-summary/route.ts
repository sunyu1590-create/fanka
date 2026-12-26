import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { tags as defaultTags } from "@/lib/content";
import {
  bjDateString,
  bjWeekStart,
  computeDailyOracle,
  computeWeeklyChallenges,
} from "@/lib/growth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const admin = adminClient();
    const todayStr = bjDateString();
    const weekStartStr = bjWeekStart(todayStr);
    const weekStartIso = `${weekStartStr}T00:00:00+08:00`;

    const tagsRes = await admin
      .from("interest_tags")
      .select("id,name")
      .eq("active", true)
      .order("id");
    const tagById = new Map<number, string>();
    const activeTags: string[] = [];
    for (const row of tagsRes.data || []) {
      const name = String(row.name);
      tagById.set(Number(row.id), name);
      activeTags.push(name);
    }
    const fallbackTags = activeTags.length ? activeTags : [...defaultTags];

    const todayBjMs = Date.parse(`${todayStr}T00:00:00Z`);
    const makeOracleHistory = (preferred: string[]) =>
      Array.from({ length: 7 }, (_, i) => {
        const dStr = new Date(todayBjMs - i * 86400000).toISOString().slice(0, 10);
        return {
          dateKey: dStr,
          oracle: computeDailyOracle(dStr, preferred, fallbackTags),
        };
      });

    if (!user) {
      return {
        signedIn: false,
        weekKey: weekStartStr,
        oracle: computeDailyOracle(todayStr, [], fallbackTags),
        oracleHistory: makeOracleHistory([]),
        weekly: computeWeeklyChallenges({
          weekFlips: 0,
          weekDistinctTags: 0,
          weekInteractions: 0,
        }),
      };
    }

    const [weekInterRes, weekSavesRes, weekUrgesRes, weekChainRes, allTagsInterRes] =
      await Promise.all([
        admin
          .from("user_interactions")
          .select("post_id,opened_at")
          .eq("user_id", user.id)
          .gte("opened_at", weekStartIso)
          .limit(300),
        admin
          .from("bookmarks")
          .select("post_id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .gte("created_at", weekStartIso),
        admin
          .from("series_urges")
          .select("series_id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .gte("created_at", weekStartIso),
        admin
          .from("exploration_chain_entries")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .gte("created_at", weekStartIso),
        admin
          .from("user_interactions")
          .select("post_id")
          .eq("user_id", user.id)
          .not("opened_at", "is", null)
          .limit(500),
      ]);

    const weekPostIds = [...new Set((weekInterRes.data || []).map((r) => String(r.post_id)))];
    const exploredPostIds = [...new Set((allTagsInterRes.data || []).map((r) => String(r.post_id)))];
    const unionIds = [...new Set([...weekPostIds, ...exploredPostIds])].slice(0, 300);

    const postTagMap = new Map<string, string>();
    if (unionIds.length) {
      const { data: postRows } = await admin
        .from("posts")
        .select("id,tag_id")
        .in("id", unionIds);
      for (const p of postRows || []) {
        const tag = tagById.get(Number(p.tag_id));
        if (tag) postTagMap.set(String(p.id), tag);
      }
    }

    const weekTagSet = new Set<string>();
    for (const pid of weekPostIds) {
      const tag = postTagMap.get(pid);
      if (tag) weekTagSet.add(tag);
    }

    const exploredTagCounts = new Map<string, number>();
    for (const pid of exploredPostIds) {
      const tag = postTagMap.get(pid);
      if (tag) exploredTagCounts.set(tag, (exploredTagCounts.get(tag) || 0) + 1);
    }
    const freshTags = fallbackTags.filter((t) => !exploredTagCounts.has(t));
    const preferredTags = freshTags.length ? freshTags : fallbackTags;

    const weekUrgeCount = weekUrgesRes.error ? 0 : Number(weekUrgesRes.count || 0);
    const weekChainCount = weekChainRes.error ? 0 : Number(weekChainRes.count || 0);
    const weekSavesCount = weekSavesRes.error ? 0 : Number(weekSavesRes.count || 0);

    return {
      signedIn: true,
      weekKey: weekStartStr,
      oracle: computeDailyOracle(todayStr, preferredTags, fallbackTags),
      oracleHistory: makeOracleHistory(preferredTags),
      weekly: computeWeeklyChallenges({
        weekFlips: weekPostIds.length,
        weekDistinctTags: weekTagSet.size,
        weekInteractions: weekSavesCount + weekUrgeCount + weekChainCount,
      }),
    };
  });
}
