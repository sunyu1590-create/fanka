import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString, computeStreaks } from "@/lib/growth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const todayStr = bjDateString();
    const todayBjMs = Date.parse(`${todayStr}T00:00:00Z`);
    const dayKeys: string[] = [];
    for (let i = 27; i >= 0; i -= 1) {
      dayKeys.push(new Date(todayBjMs - i * 86400000).toISOString().slice(0, 10));
    }

    if (!user) {
      return {
        signedIn: false,
        today: todayStr,
        activeDayCount: 0,
        totalOpened: 0,
        currentStreak: 0,
        days: dayKeys.map((key) => ({ key, count: 0, items: [] })),
        recent: [],
      };
    }

    const admin = adminClient();
    const sinceIso = new Date(todayBjMs - 27 * 86400000 - 8 * 3600 * 1000).toISOString();

    const [tagsRes, recentInterRes, allDatesRes] = await Promise.all([
      admin.from("interest_tags").select("id,name").eq("active", true),
      admin
        .from("user_interactions")
        .select("post_id,opened_at,rarity_tier")
        .eq("user_id", user.id)
        .not("opened_at", "is", null)
        .gte("opened_at", sinceIso)
        .order("opened_at", { ascending: false })
        .limit(600),
      admin
        .from("user_interactions")
        .select("opened_at")
        .eq("user_id", user.id)
        .not("opened_at", "is", null)
        .order("opened_at", { ascending: false })
        .limit(800),
    ]);
    dbError(recentInterRes.error);

    const tagById = new Map<number, string>();
    for (const row of tagsRes.data || []) {
      tagById.set(Number(row.id), String(row.name));
    }

    const rows = (recentInterRes.data || []) as Array<{
      post_id: string;
      opened_at: string;
      rarity_tier: string | null;
    }>;
    const postIds = [...new Set(rows.map((r) => String(r.post_id)))];
    const postMap = new Map<
      string,
      { clientId: number; title: string; tag: string; image: string | null }
    >();
    if (postIds.length) {
      for (let i = 0; i < postIds.length; i += 200) {
        const chunk = postIds.slice(i, i + 200);
        const { data: posts } = await admin
          .from("posts")
          .select("id,client_id,title,tag_id,image_url")
          .in("id", chunk);
        for (const p of posts || []) {
          postMap.set(String(p.id), {
            clientId: Number(p.client_id),
            title: String(p.title || "未命名卡片"),
            tag: tagById.get(Number(p.tag_id)) || "生活",
            image: p.image_url ? String(p.image_url) : null,
          });
        }
      }
    }

    const itemsByDay = new Map<
      string,
      Array<{
        id: string;
        clientId: number;
        title: string;
        tag: string;
        image: string | null;
        rarityTier: string | null;
      }>
    >();
    for (const dk of dayKeys) itemsByDay.set(dk, []);

    const recent: Array<{
      date: string;
      id: string;
      clientId: number;
      title: string;
      tag: string;
      image: string | null;
      rarityTier: string | null;
    }> = [];
    const seenRecent = new Set<string>();

    for (const row of rows) {
      const dk = bjDateString(row.opened_at);
      const post = postMap.get(String(row.post_id));
      if (!post) continue;
      const tier =
        row.rarity_tier === "S" || row.rarity_tier === "SS" || row.rarity_tier === "SSS"
          ? row.rarity_tier
          : null;
      const list = itemsByDay.get(dk);
      if (list && !list.some((x) => x.id === String(row.post_id))) {
        list.push({ id: String(row.post_id), ...post, rarityTier: tier });
      }
      if (!seenRecent.has(String(row.post_id)) && recent.length < 24) {
        seenRecent.add(String(row.post_id));
        recent.push({ date: dk, id: String(row.post_id), ...post, rarityTier: tier });
      }
    }

    const allDates = new Set(
      (allDatesRes.data || [])
        .map((r) => r.opened_at)
        .filter(Boolean)
        .map((iso) => bjDateString(iso as string)),
    );
    const { currentStreak } = computeStreaks(allDates, todayStr);
    const days = dayKeys.map((key) => {
      const items = itemsByDay.get(key) || [];
      return { key, count: items.length, items };
    });

    return {
      signedIn: true,
      today: todayStr,
      activeDayCount: days.filter((d) => d.count > 0).length,
      totalOpened: postIds.length,
      currentStreak,
      days,
      recent,
    };
  });
}
