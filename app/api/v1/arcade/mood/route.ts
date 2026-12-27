import { NextRequest } from "next/server";
import { context, ApiError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString, computeDailyOracle, computePeakSlot, bjHour } from "@/lib/growth";
import { STICKER_BY_ID } from "@/lib/arcade-catalog";
import { isMissingArcadeTable, loadAndSyncArcadeProfile } from "@/lib/arcade-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const today = bjDateString();
    const todayMs = Date.parse(`${today}T00:00:00Z`);
    const days: string[] = [];
    for (let i = 29; i >= 0; i -= 1) {
      days.push(new Date(todayMs - i * 86400000).toISOString().slice(0, 10));
    }

    if (!user) {
      return {
        signedIn: false,
        today,
        ownedBoxIds: [],
        entries: days.map((date) => ({
          date,
          oracle: computeDailyOracle(date, [], ["生活", "设计", "摄影", "AI 知识"]),
          mood: null,
          flips: 0,
          highlight: null,
        })).reverse(),
        monthlyMagazine: null,
      };
    }

    const admin = adminClient();
    const sinceDate = days[0];
    const sinceIso = new Date(Date.parse(`${sinceDate}T00:00:00Z`) - 8 * 3600 * 1000).toISOString();

    const [moodRes, interRes, prof] = await Promise.all([
      admin
        .from("arcade_mood_logs")
        .select("log_date,sticker_id,note,weather_id,tags,attached_box_id,photo_sticker_id")
        .eq("user_id", user.id)
        .gte("log_date", sinceDate),
      admin
        .from("user_interactions")
        .select("post_id,opened_at,liked")
        .eq("user_id", user.id)
        .not("opened_at", "is", null)
        .gte("opened_at", sinceIso)
        .order("opened_at", { ascending: false })
        .limit(600),
      loadAndSyncArcadeProfile(user.id),
    ]);

    const moodByDate = new Map<string, { stickerId: string; note: string; weatherId: string; tags: string[]; attachedBoxId: string | null; photoStickerId: string | null }>();
    if (!moodRes.error || !isMissingArcadeTable(moodRes.error)) {
      for (const r of moodRes.data || []) {
        moodByDate.set(String(r.log_date).slice(0, 10), {
          stickerId: String(r.sticker_id),
          note: String(r.note || ""),
          weatherId: String(r.weather_id || "wx-sunny"),
          tags: Array.isArray(r.tags) ? r.tags.map(String) : [],
          attachedBoxId: r.attached_box_id ? String(r.attached_box_id) : null,
          photoStickerId: r.photo_sticker_id ? String(r.photo_sticker_id) : null,
        });
      }
    }

    const interRows = (interRes.data || []) as Array<{ post_id: string; opened_at: string; liked: boolean | null }>;
    const postIds = [...new Set(interRows.map((r) => String(r.post_id)))].slice(0, 150);
    const postTitleMap = new Map<string, { title: string; clientId: number }>();
    if (postIds.length) {
      const { data: posts } = await admin.from("posts").select("id,client_id,title").in("id", postIds);
      for (const p of posts || []) {
        postTitleMap.set(String(p.id), { title: String(p.title || "未命名卡片"), clientId: Number(p.client_id) });
      }
    }

    const flipsByDate = new Map<string, number>();
    const highlightByDate = new Map<string, { title: string; clientId: number }>();
    const hours: number[] = [];

    for (const r of interRows) {
      const d = bjDateString(r.opened_at);
      flipsByDate.set(d, (flipsByDate.get(d) || 0) + 1);
      hours.push(bjHour(r.opened_at));
      const pInfo = postTitleMap.get(String(r.post_id));
      if (pInfo && (!highlightByDate.has(d) || r.liked)) {
        highlightByDate.set(d, pInfo);
      }
    }

    const entries = [...days].reverse().map((date) => ({
      date,
      oracle: computeDailyOracle(date, [], ["生活", "设计", "摄影", "AI 知识"]),
      mood: moodByDate.get(date) || null,
      flips: flipsByDate.get(date) || 0,
      highlight: highlightByDate.get(date) || null,
    }));

    const monthKey = today.slice(0, 7);
    const monthEntries = entries.filter((e) => e.date.startsWith(monthKey));
    const topMoodMap = new Map<string, number>();
    for (const e of monthEntries) {
      if (e.mood) topMoodMap.set(e.mood.stickerId, (topMoodMap.get(e.mood.stickerId) || 0) + 1);
    }
    const topMoodId = [...topMoodMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "mood-smile";
    const peakSlot = computePeakSlot(hours);

    return {
      signedIn: true,
      today,
      ownedBoxIds: prof.profile.owned_ids,
      entries,
      monthlyMagazine: {
        monthLabel: `${monthKey.slice(0, 4)}年${Number(monthKey.slice(5, 7))}月刊`,
        totalFlips: monthEntries.reduce((s, e) => s + e.flips, 0),
        activeDays: monthEntries.filter((e) => e.flips > 0 || e.mood).length,
        moodDays: monthEntries.filter((e) => Boolean(e.mood)).length,
        ownedBoxCount: prof.profile.owned_ids.length,
        completedSeriesCount: prof.seriesProgress.filter((s) => s.completed).length,
        topMood: STICKER_BY_ID.get(topMoodId) || { id: topMoodId, label: "开心", image: `/images/explore/moods/${topMoodId}.webp`, group: "mood" },
        peakLabel: peakSlot.label,
      },
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user) throw new ApiError(401, "请先登录");
    const body = (await req.json().catch(() => ({}))) as {
      date?: string;
      stickerId?: string;
      note?: string;
      weatherId?: string;
      tags?: string[];
      attachedBoxId?: string | null;
      photoStickerId?: string | null;
    };
    const logDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || ""))
      ? String(body.date)
      : bjDateString();
    const stickerId = String(body.stickerId || "mood-smile");
    if (!STICKER_BY_ID.has(stickerId)) throw new ApiError(400, "无效的心情贴纸");
    const weatherId = STICKER_BY_ID.has(String(body.weatherId || "")) ? String(body.weatherId) : "wx-sunny";
    const note = String(body.note || "").trim().slice(0, 200);
    const tags = Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim().slice(0, 8)).filter(Boolean).slice(0, 4) : [];
    const attachedBoxId = body.attachedBoxId ? String(body.attachedBoxId).slice(0, 48) : null;
    const photoStickerId = body.photoStickerId && STICKER_BY_ID.has(body.photoStickerId) ? body.photoStickerId : null;

    const admin = adminClient();
    const { error } = await admin.from("arcade_mood_logs").upsert(
      {
        user_id: user.id,
        log_date: logDate,
        sticker_id: stickerId,
        note,
        weather_id: weatherId,
        tags,
        attached_box_id: attachedBoxId,
        photo_sticker_id: photoStickerId,
      },
      { onConflict: "user_id,log_date" },
    );
    if (error && isMissingArcadeTable(error)) throw new ApiError(503, "心情日历初始化中");
    if (error) throw new ApiError(500, "保存心情失败");
    return { ok: true, logDate, stickerId, note, weatherId, tags, attachedBoxId, photoStickerId, notice: "今日手账已保存" };
  });
}
