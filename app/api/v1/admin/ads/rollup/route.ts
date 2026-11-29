import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// POST /api/v1/admin/ads/rollup  { day: "YYYY-MM-DD" }
// 幂等重算某日汇总：对 ad_events 按 placement 分组聚合，覆盖写 ad_daily_stats。
// 仓库没有 cron 机制：每日由人工或外部调度触发一次。
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = await jsonBody(req);
    const day = String(body.day || "");
    if (!DAY.test(day)) throw new ApiError(400, "day 需为 YYYY-MM-DD");

    const { data, error } = await db
      .from("ad_events")
      .select("placement_id,user_id,kind")
      .eq("day", day)
      .limit(100000);
    dbError(error);

    type Agg = { impressions: number; clicks: number; uniques: Set<string> };
    const byPlacement = new Map<string, Agg>();
    for (const r of (data || []) as { placement_id: string | null; user_id: string | null; kind: string }[]) {
      if (!r.placement_id) continue;
      if (!byPlacement.has(r.placement_id)) byPlacement.set(r.placement_id, { impressions: 0, clicks: 0, uniques: new Set() });
      const a = byPlacement.get(r.placement_id)!;
      if (r.kind === "impression") a.impressions += 1;
      if (r.kind === "click") a.clicks += 1;
      a.uniques.add(r.user_id || "anon");
    }

    // 覆盖写：先删当日再批量插入，保证幂等（重算结果与事件明细严格一致）
    const del = await db.from("ad_daily_stats").delete().eq("day", day);
    dbError(del.error);
    if (byPlacement.size) {
      const rows = [...byPlacement.entries()].map(([placement_id, a]) => ({
        placement_id,
        day,
        impressions: a.impressions,
        clicks: a.clicks,
        uniques: a.uniques.size,
      }));
      const ins = await db.from("ad_daily_stats").insert(rows);
      dbError(ins.error);
    }
    return { day, placements: byPlacement.size };
  });
}
