import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { tags as defaultTags } from "@/lib/content";
import { experienceProgress } from "@/lib/progression";
import {
  bjDateString,
  bjHour,
  buildMilestoneTimeline,
  computeExplorerPersona,
  computeHourBuckets,
  computePeakSlot,
  computeStreaks,
  evaluateAchievements,
  formatLevelHeadline,
} from "@/lib/growth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type InteractionRow = {
  post_id: string;
  opened_at: string;
  liked: boolean | null;
  rating: number | null;
  rarity_tier: string | null;
};

type PostRow = {
  id: string;
  client_id: number;
  title: string;
  image_url: string | null;
  tag_id: number;
  status: string;
  author_id: string | null;
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user, db } = await context(req, false);
    const admin = adminClient();

    // Load active categories so both guest preview and signed-in progress share real counts.
    const [tagsRes, tagTotalsRes] = await Promise.all([
      admin.from("interest_tags").select("id,name").eq("active", true).order("id"),
      admin.from("posts").select("tag_id").eq("status", "published").limit(4000),
    ]);
    dbError(tagsRes.error);
    const tagById = new Map<number, string>();
    for (const t of tagsRes.data || []) tagById.set(Number(t.id), String(t.name));
    const totalByTag = new Map<string, number>();
    for (const name of defaultTags) totalByTag.set(name, 0);
    for (const row of tagTotalsRes.data || []) {
      const name = tagById.get(Number(row.tag_id));
      if (name) totalByTag.set(name, (totalByTag.get(name) || 0) + 1);
    }

    if (!user) {
      const achievements = evaluateAchievements({
        totalOpened: 0,
        bestStreak: 0,
        savedCount: 0,
        rareCount: 0,
        distinctTags: 0,
        nightFlips: 0,
        publishedWithEngagement: 0,
      });
      return {
        signedIn: false,
        stats: {
          totalOpened: 0,
          activeDays: 0,
          currentStreak: 0,
          bestStreak: 0,
          savedCount: 0,
          rareCount: 0,
          rareBreakdown: { S: 0, SS: 0, SSS: 0 },
          distinctTags: 0,
        },
        level: {
          level: 1,
          headline: "LV.1 · 黑卡探索者",
          totalXp: 0,
          percent: 0,
          reward: "黑卡探索者",
          nextReward: "LV2 探索徽章",
          nextThreshold: 100,
          claimedLevels: [],
        },
        categories: [...totalByTag.entries()]
          .filter(([, total]) => total > 0)
          .map(([tag, total]) => ({ tag, unlocked: 0, total, percent: 0 })),
        achievements,
        unlockedCount: 0,
        nextBadge: achievements[0] || null,
        portrait: {
          personaTitle: "待启程的探索者",
          personaDesc: "翻开第一张卡，你的黑卡性格标签就会亮起来。",
          personaTag: "NEW",
          peakSlot: "待开启",
          peakNote: "翻几张卡就知道你的灵感钟点",
          hourBuckets: computeHourBuckets([]),
          topTags: [],
        },
        timeline: [],
        cards: [],
      };
    }

    const [
      interactionsRes,
      bookmarksRes,
      ownPostsRes,
      expRes,
      claimsRes,
    ] = await Promise.all([
      admin
        .from("user_interactions")
        .select("post_id,opened_at,liked,rating,rarity_tier")
        .eq("user_id", user.id)
        .not("opened_at", "is", null)
        .order("opened_at", { ascending: false })
        .limit(1000),
      admin.from("bookmarks").select("post_id,created_at").eq("user_id", user.id).order("created_at", { ascending: true }).limit(500),
      admin.from("posts").select("id,created_at").eq("author_id", user.id).eq("status", "published").order("created_at", { ascending: true }).limit(200),
      db.rpc("my_experience_summary"),
      db.from("experience_reward_claims").select("level").eq("user_id", user.id),
    ]);
    dbError(interactionsRes.error);
    dbError(bookmarksRes.error);

    const interactions = (interactionsRes.data || []) as InteractionRow[];
    const openedPostIds = [...new Set(interactions.map((r) => String(r.post_id)))];
    const postById = new Map<string, PostRow>();
    if (openedPostIds.length) {
      // Chunk IN queries to stay comfortably within URL length limits.
      for (let i = 0; i < openedPostIds.length; i += 200) {
        const chunk = openedPostIds.slice(i, i + 200);
        const { data: postRows } = await admin
          .from("posts")
          .select("id,client_id,title,image_url,tag_id,status,author_id")
          .in("id", chunk);
        for (const p of (postRows || []) as PostRow[]) {
          postById.set(String(p.id), p);
        }
      }
    }

    const ownPostIds = (ownPostsRes.data || []).map((p) => String(p.id));
    let publishedWithEngagement = 0;
    if (ownPostIds.length) {
      const [likeHit, saveHit] = await Promise.all([
        admin.from("user_interactions").select("post_id", { count: "exact", head: true }).in("post_id", ownPostIds).eq("liked", true),
        admin.from("bookmarks").select("post_id", { count: "exact", head: true }).in("post_id", ownPostIds),
      ]);
      if ((likeHit.count || 0) > 0 || (saveHit.count || 0) > 0) {
        publishedWithEngagement = 1;
      }
    }

    const dateSet = new Set<string>();
    const dayCounts = new Map<string, number>();
    const hours: number[] = [];
    const unlockedByTag = new Map<string, number>();
    const rareBreakdown = { S: 0, SS: 0, SSS: 0 };
    let nightFlips = 0;
    const seenPosts = new Set<string>();
    const openedChronological: Array<{ date: string; tag: string; isRare: boolean }> = [];

    const cards: Array<{
      id: string;
      clientId: number;
      title: string;
      tag: string;
      image: string | null;
      rarityTier: string;
      openedAt: string;
      liked: boolean;
    }> = [];

    for (const row of interactions) {
      if (!row.opened_at) continue;
      const d = bjDateString(row.opened_at);
      dateSet.add(d);
      dayCounts.set(d, (dayCounts.get(d) || 0) + 1);
      const hour = bjHour(row.opened_at);
      hours.push(hour);
      if (hour >= 22 || hour < 5) nightFlips += 1;

      const pid = String(row.post_id);
      if (seenPosts.has(pid)) continue;
      seenPosts.add(pid);

      const post = postById.get(pid);
      const tag = post ? tagById.get(Number(post.tag_id)) || "生活" : "生活";
      if (post) {
        unlockedByTag.set(tag, (unlockedByTag.get(tag) || 0) + 1);
      }

      const tier = row.rarity_tier || "pending";
      const isRare = tier === "S" || tier === "SS" || tier === "SSS";
      if (isRare) {
        rareBreakdown[tier] += 1;
      }
      openedChronological.push({ date: d, tag, isRare });

      if (post && post.status === "published" && cards.length < 180) {
        cards.push({
          id: pid,
          clientId: Number(post.client_id),
          title: post.title,
          tag,
          image: post.image_url || null,
          rarityTier: tier,
          openedAt: row.opened_at,
          liked: Boolean(row.liked),
        });
      }
    }

    const totalOpened = seenPosts.size;
    const rareCount = rareBreakdown.S + rareBreakdown.SS + rareBreakdown.SSS;
    const bookmarkRows = (bookmarksRes.data || []) as Array<{ post_id: string; created_at: string | null }>;
    const savedCount = bookmarkRows.length;
    const firstSaveDate = bookmarkRows[0]?.created_at ? bjDateString(bookmarkRows[0].created_at) : null;
    const ownPostRows = (ownPostsRes.data || []) as Array<{ id: string; created_at: string | null }>;
    const firstPublishedDate = ownPostRows[0]?.created_at ? bjDateString(ownPostRows[0].created_at) : null;

    const { currentStreak, bestStreak } = computeStreaks(dateSet);

    // Find best streak end date for milestone timeline
    const sortedDates = [...dateSet].sort();
    let bestStreakEndDate: string | null = sortedDates[0] || null;
    let run = 1;
    let maxRun = sortedDates.length ? 1 : 0;
    for (let i = 1; i < sortedDates.length; i += 1) {
      const diff = Math.round((Date.parse(`${sortedDates[i]}T00:00:00Z`) - Date.parse(`${sortedDates[i - 1]}T00:00:00Z`)) / 86400000);
      if (diff === 1) {
        run += 1;
        if (run >= maxRun) {
          maxRun = run;
          bestStreakEndDate = sortedDates[i];
        }
      } else if (diff > 1) {
        run = 1;
      }
    }

    const peakDayEntry = [...dayCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const peakDay = peakDayEntry ? { date: peakDayEntry[0], count: peakDayEntry[1] } : null;

    const achievements = evaluateAchievements({
      totalOpened,
      bestStreak,
      savedCount,
      rareCount,
      distinctTags: unlockedByTag.size,
      nightFlips,
      publishedWithEngagement,
    });
    const nextBadge =
      achievements
        .filter((a) => !a.unlocked)
        .sort((a, b) => b.percent - a.percent)[0] || null;

    const peak = computePeakSlot(hours);
    const hourBuckets = computeHourBuckets(hours);
    const persona = computeExplorerPersona({
      totalOpened,
      bestStreak,
      distinctTags: unlockedByTag.size,
      rareCount,
      peakSlot: peak.label,
    });
    const topTags = [...unlockedByTag.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([tag, count]) => ({
        tag,
        count,
        percent: totalOpened > 0 ? Math.min(100, Math.round((count / totalOpened) * 100)) : 0,
      }));

    const timeline = buildMilestoneTimeline({
      openedDatesAsc: [...openedChronological].reverse(),
      bestStreak,
      bestStreakEndDate,
      savedCount,
      firstSaveDate,
      peakDay,
      publishedCount: ownPostRows.length,
      firstPublishedDate,
    });

    const expTotal = Number((expRes.data as { total?: number } | null)?.total || 0);
    const exp = experienceProgress(expTotal);
    const claimedLevels = (claimsRes.data || []).map((c) => Number(c.level));

    const categories = [...totalByTag.entries()]
      .filter(([name, total]) => total > 0 || (unlockedByTag.get(name) || 0) > 0)
      .map(([tag, total]) => {
        const unlocked = unlockedByTag.get(tag) || 0;
        const safeTotal = Math.max(total, unlocked);
        return {
          tag,
          unlocked,
          total: safeTotal,
          percent: safeTotal > 0 ? Math.min(100, Math.round((unlocked / safeTotal) * 100)) : 0,
        };
      });

    return {
      signedIn: true,
      stats: {
        totalOpened,
        activeDays: dateSet.size,
        currentStreak,
        bestStreak,
        savedCount,
        rareCount,
        rareBreakdown,
        distinctTags: unlockedByTag.size,
      },
      level: {
        level: exp.current.level,
        headline: formatLevelHeadline(exp.current.level, exp.current.reward),
        totalXp: expTotal,
        percent: exp.percent,
        reward: exp.current.reward,
        nextReward: exp.next?.reward || null,
        nextThreshold: exp.next?.threshold || null,
        claimedLevels,
      },
      categories,
      achievements,
      unlockedCount: achievements.filter((a) => a.unlocked).length,
      nextBadge,
      portrait: {
        personaTitle: persona.title,
        personaDesc: persona.desc,
        personaTag: persona.tag,
        peakSlot: peak.label,
        peakNote: peak.note,
        hourBuckets,
        topTags,
      },
      timeline,
      cards,
    };
  });
}
