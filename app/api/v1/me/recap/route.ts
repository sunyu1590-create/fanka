import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  bjDateString,
  bjHour,
  computePeakSlot,
  computeRecapComment,
  computeStreaks,
} from "@/lib/growth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const admin = adminClient();
    const period = req.nextUrl.searchParams.get("period") === "week" ? "week" : "month";

    const now = new Date();
    const bjNow = new Date(now.getTime() + 8 * 3600 * 1000);
    const todayStr = bjNow.toISOString().slice(0, 10);

    let startIso: string;
    let dayKeys: string[] = [];
    let label: string;

    if (period === "week") {
      const startBjMs = Date.parse(`${todayStr}T00:00:00Z`) - 6 * 86400000;
      startIso = new Date(startBjMs - 8 * 3600 * 1000).toISOString();
      for (let i = 0; i < 7; i += 1) {
        dayKeys.push(new Date(startBjMs + i * 86400000).toISOString().slice(0, 10));
      }
      label = "近 7 天黑卡周报";
    } else {
      const ym = todayStr.slice(0, 7);
      const dayOfMonth = Number(todayStr.slice(8, 10));
      const startBjMs = Date.parse(`${ym}-01T00:00:00Z`);
      startIso = new Date(startBjMs - 8 * 3600 * 1000).toISOString();
      for (let i = 0; i < dayOfMonth; i += 1) {
        dayKeys.push(new Date(startBjMs + i * 86400000).toISOString().slice(0, 10));
      }
      label = `${ym.replace("-", " 年 ")} 月黑卡回顾`;
    }

    const [profileRes, tagsRes, interRes, savesRes, likesRes, allDatesRes] = await Promise.all([
      admin.from("profiles").select("nickname,avatar_url").eq("id", user!.id).maybeSingle(),
      admin.from("interest_tags").select("id,name").eq("active", true),
      admin
        .from("user_interactions")
        .select("post_id,opened_at,rarity_tier")
        .eq("user_id", user!.id)
        .gte("opened_at", startIso)
        .order("opened_at", { ascending: false })
        .limit(800),
      admin.from("bookmarks").select("post_id", { count: "exact", head: true }).eq("user_id", user!.id).gte("created_at", startIso),
      admin.from("user_interactions").select("post_id", { count: "exact", head: true }).eq("user_id", user!.id).eq("liked", true).gte("liked_at", startIso),
      admin.from("user_interactions").select("opened_at").eq("user_id", user!.id).not("opened_at", "is", null).order("opened_at", { ascending: false }).limit(500),
    ]);
    dbError(interRes.error);

    const tagById = new Map<number, string>();
    for (const t of tagsRes.data || []) tagById.set(Number(t.id), String(t.name));

    const interRows = (interRes.data || []) as Array<{ post_id: string; opened_at: string; rarity_tier: string | null }>;
    const postIds = [...new Set(interRows.map((r) => String(r.post_id)))];
    const postTagById = new Map<string, string>();
    if (postIds.length) {
      for (let i = 0; i < postIds.length; i += 200) {
        const chunk = postIds.slice(i, i + 200);
        const { data: postRows } = await admin.from("posts").select("id,tag_id").in("id", chunk);
        for (const p of postRows || []) {
          postTagById.set(String(p.id), tagById.get(Number(p.tag_id)) || "生活");
        }
      }
    }

    const dailyMap = new Map<string, number>();
    for (const dk of dayKeys) dailyMap.set(dk, 0);
    const activeDaySet = new Set<string>();
    const tagCounts = new Map<string, number>();
    const rareCounts = { S: 0, SS: 0, SSS: 0 };
    const hours: number[] = [];

    for (const row of interRows) {
      if (!row.opened_at) continue;
      const dk = bjDateString(row.opened_at);
      activeDaySet.add(dk);
      if (dailyMap.has(dk)) dailyMap.set(dk, (dailyMap.get(dk) || 0) + 1);
      hours.push(bjHour(row.opened_at));
      const tag = postTagById.get(String(row.post_id));
      if (tag) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      if (row.rarity_tier === "S" || row.rarity_tier === "SS" || row.rarity_tier === "SSS") {
        rareCounts[row.rarity_tier] += 1;
      }
    }

    const topTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([tag, count]) => ({ tag, count }));

    const allDates = new Set(
      (allDatesRes.data || [])
        .map((r) => r.opened_at)
        .filter(Boolean)
        .map((iso) => bjDateString(iso as string)),
    );
    const { currentStreak } = computeStreaks(allDates, todayStr);
    const peak = computePeakSlot(hours);
    const rareTotal = rareCounts.S + rareCounts.SS + rareCounts.SSS;
    const openedCount = postIds.length;
    const comment = computeRecapComment({
      period,
      openedCount,
      activeDays: activeDaySet.size,
      topTag: topTags[0]?.tag || null,
      peakLabel: peak.label,
      rareTotal,
    });

    return {
      period,
      label,
      dateRange: `${dayKeys[0]} — ${dayKeys[dayKeys.length - 1]}`,
      nickname: profileRes.data?.nickname || "黑卡探索者",
      avatarUrl: profileRes.data?.avatar_url || null,
      openedCount,
      activeDays: activeDaySet.size,
      totalDays: dayKeys.length,
      likedCount: Number(likesRes.count || 0),
      savedCount: Number(savesRes.count || 0),
      streakDays: currentStreak,
      rareCounts,
      rareTotal,
      topTags,
      peakSlot: peak.label,
      peakNote: peak.note,
      dailyBars: dayKeys.map((dk) => ({ date: dk, count: dailyMap.get(dk) || 0 })),
      comment,
    };
  });
}
