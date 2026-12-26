import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { resolveMemberBenefits } from "@/lib/server/member-benefits";
import { libraryFields, presentMany, type LibraryRow } from "@/lib/server/library";
import { adminClient } from "@/lib/server/admin-client";
import { presentFlipAppsByCardIds } from "@/lib/server/flip-apps";

const TIME_ZONE = "Asia/Shanghai";

function localDate(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(value));
}

function shiftDays(date: Date, amount: number) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + amount);
  return next;
}

/** 原生客户端的探索日历：每日翻卡次数、当月记录与连续天数。 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const me = user!.id;
    const now = new Date();
    const today = localDate(now.toISOString());
    const requested = req.nextUrl.searchParams.get("month");
    const month = /^\d{4}-\d{2}$/.test(requested ?? "") ? requested! : today.slice(0, 7);

    const admin = adminClient();
    const [rowsResult, lifetimeResult, appRowsResult, appLifetimeResult] = await Promise.all([
      db
        .from("user_interactions")
        .select("post_id,opened_at")
        .eq("user_id", me)
        .not("opened_at", "is", null)
        .order("opened_at", { ascending: false })
        .limit(2000),
      // 累计翻卡必须读全量记录：客户端只保留当天与近期数据，用它统计会漏掉历史。
      db
        .from("user_interactions")
        .select("post_id", { count: "exact", head: true })
        .eq("user_id", me)
        .not("opened_at", "is", null),
      admin
        .from("app_flip_opens")
        .select("flip_card_id,opened_at")
        .eq("user_id", me)
        .order("opened_at", { ascending: false })
        .limit(1000),
      admin
        .from("app_flip_opens")
        .select("id", { count: "exact", head: true })
        .eq("user_id", me),
    ]);
    dbError(rowsResult.error);
    dbError(lifetimeResult.error);
    const data = rowsResult.data;
    const appOpenRows = ((appRowsResult.data ?? []) as { flip_card_id: number; opened_at: string }[])
      .filter((r) => Number.isSafeInteger(Number(r.flip_card_id)) && r.opened_at);
    const lifetimeTotal = (lifetimeResult.count ?? 0) + (appLifetimeResult.count ?? appOpenRows.length);

    type MergedFlipRow = { kind: "post"; key: string; opened_at: string } | { kind: "app"; key: string; flipCardId: number; opened_at: string };
    const rows: MergedFlipRow[] = [
      ...((data ?? []) as { post_id: string; opened_at: string }[]).map((row) => ({
        kind: "post" as const,
        key: row.post_id,
        opened_at: row.opened_at,
      })),
      ...appOpenRows.map((row) => ({
        kind: "app" as const,
        key: `app:${row.flip_card_id}`,
        flipCardId: Number(row.flip_card_id),
        opened_at: row.opened_at,
      })),
    ].sort((a, b) => Date.parse(b.opened_at) - Date.parse(a.opened_at));
    const openedDays = new Set(rows.map((row) => localDate(row.opened_at)));

    let streak = 0;
    let cursor = now;
    if (!openedDays.has(today)) cursor = shiftDays(now, -1);
    while (openedDays.has(localDate(cursor.toISOString()))) {
      streak += 1;
      cursor = shiftDays(cursor, -1);
    }

    const monthly = rows.filter((row) => localDate(row.opened_at).startsWith(month));
    const counts = new Map<string, number>();
    const allCounts = new Map<string, number>();
    for (const row of rows) {
      const date = localDate(row.opened_at);
      allCounts.set(date, (allCounts.get(date) ?? 0) + 1);
    }
    for (const row of monthly) {
      const date = localDate(row.opened_at);
      counts.set(date, (counts.get(date) ?? 0) + 1);
    }

    // 最近 28 天轨迹与「最近发现」不受月份边界影响，服务端一次算好供原生端直接渲染。
    const recentRows = rows.slice(0, 8);
    const windowDays = Array.from({ length: 28 }, (_, index) => {
      const date = localDate(shiftDays(now, index - 27).toISOString());
      return { date, count: allCounts.get(date) ?? 0 };
    });

    const postIds = [...new Set(
      [...monthly, ...recentRows].filter((r): r is Extract<MergedFlipRow, { kind: "post" }> => r.kind === "post").map((row) => row.key),
    )];
    const appFlipIds = [...new Set(
      [...monthly, ...recentRows].filter((r): r is Extract<MergedFlipRow, { kind: "app" }> => r.kind === "app").map((row) => row.flipCardId),
    )];
    const presentById = new Map<string, Record<string, unknown>>();
    const appByFlipId = new Map<number, Record<string, unknown>>();
    await Promise.all([
      postIds.length
        ? (async () => {
            const result = await db.from("posts").select(libraryFields).in("id", postIds);
            dbError(result.error);
            const items = await presentMany(db, (result.data ?? []) as unknown as LibraryRow[]);
            for (const item of items) {
              presentById.set(String(item.cloudId), item as unknown as Record<string, unknown>);
            }
          })()
        : Promise.resolve(),
      appFlipIds.length
        ? (async () => {
            const apps = await presentFlipAppsByCardIds(db, appFlipIds);
            for (const app of apps) {
              const fid = Number(app.id);
              if (Number.isSafeInteger(fid) && fid > 0) appByFlipId.set(fid, app);
            }
          })()
        : Promise.resolve(),
    ]);

    const toRecord = (row: MergedFlipRow) => {
      const post = row.kind === "post" ? presentById.get(row.key) : appByFlipId.get(row.flipCardId);
      if (!post) return [];
      return [{ date: localDate(row.opened_at), openedAt: row.opened_at, post }];
    };
    const records = monthly.flatMap(toRecord);
    const recentRecords = recentRows.flatMap(toRecord);

    const requestedRange = req.nextUrl.searchParams.get("range");
    if (requestedRange === "quarter" || requestedRange === "year") {
      const benefits = await resolveMemberBenefits(db, me);
      const allowedReport = benefits.isUnlimited || benefits.featureFlags.some((flag) => flag.key === "long_report");
      if (!allowedReport) {
        throw new ApiError(403, "长周期探索报告尚未对你开放，升级或等待灰度开启后可查看");
      }
      const spanDays = requestedRange === "quarter" ? 90 : 365;
      const monthCount = requestedRange === "quarter" ? 3 : 12;
      const startIso = shiftDays(now, -spanDays).toISOString();
      const midTime = now.getTime() - (spanDays * 86400 * 1000) / 2;
      const rangeRows = rows.filter((row) => row.opened_at >= startIso);
      const activeDaySet = new Set(rangeRows.map((row) => localDate(row.opened_at)));

      const monthMap = new Map<string, number>();
      for (let i = monthCount - 1; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        monthMap.set(key, 0);
      }
      for (const row of rangeRows) {
        const mKey = localDate(row.opened_at).slice(0, 7);
        if (monthMap.has(mKey)) monthMap.set(mKey, (monthMap.get(mKey) ?? 0) + 1);
      }

      const rangeIds = [...new Set(
        rangeRows.filter((r): r is Extract<MergedFlipRow, { kind: "post" }> => r.kind === "post").map((row) => row.key),
      )];
      const tagByPostId = new Map<string, string>();
      if (rangeIds.length) {
        const tagRes = await db.from("posts").select("id,tag").in("id", rangeIds);
        dbError(tagRes.error);
        for (const row of (tagRes.data ?? []) as Array<{ id: string; tag?: string | null }>) {
          if (row.tag) tagByPostId.set(String(row.id), String(row.tag));
        }
      }

      const tagCounts = new Map<string, number>();
      const earlyTags = new Map<string, number>();
      const lateTags = new Map<string, number>();
      for (const row of rangeRows) {
        const tag = row.kind === "post" ? tagByPostId.get(row.key) : "应用";
        if (!tag) continue;
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
        const ts = new Date(row.opened_at).getTime();
        if (ts >= midTime) lateTags.set(tag, (lateTags.get(tag) ?? 0) + 1);
        else earlyTags.set(tag, (earlyTags.get(tag) ?? 0) + 1);
      }

      const topTags = [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([tag, count]) => ({ tag, count }));

      const allTagKeys = new Set([...earlyTags.keys(), ...lateTags.keys()]);
      const deltas = [...allTagKeys].map((tag) => ({
        tag,
        delta: (lateTags.get(tag) ?? 0) - (earlyTags.get(tag) ?? 0),
      }));
      const rising = deltas.filter((d) => d.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 3).map((d) => d.tag);
      const fading = deltas.filter((d) => d.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 3).map((d) => d.tag);

      return {
        month,
        timeZone: TIME_ZONE,
        today,
        streak,
        lifetimeTotal,
        days: [...counts].map(([date, count]) => ({ date, count })),
        windowDays,
        records,
        recentRecords,
        total: records.length,
        report: {
          range: requestedRange,
          periodLabel: requestedRange === "quarter" ? "近 90 天季度报告" : "近 365 天年度报告",
          totalFlips: rangeRows.length,
          activeDays: activeDaySet.size,
          streak,
          topTags,
          monthlySeries: [...monthMap.entries()].map(([m, count]) => ({ month: m, count })),
          drift: { rising, fading },
        },
      };
    }

    return {
      month,
      timeZone: TIME_ZONE,
      today,
      streak,
      lifetimeTotal,
      days: [...counts].map(([date, count]) => ({ date, count })),
      windowDays,
      records,
      recentRecords,
      total: records.length
    };
  });
}
