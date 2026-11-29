import { NextRequest } from "next/server";
import { ApiError, dbError, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET /api/v1/admin/ads/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&slot=AD-03&campaign=<id>
// 返回：按位置与按日的曝光、点击、CTR、去重人数、eCPM。
// 填充率：serve 请求不上报则取不到有效请求数，统一为 null（UI 显示“—”），不编造数字。
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type EventRow = { placement_id: string | null; slot_code: string; user_id: string | null; kind: string; day: string };

type SlotAgg = { slot: string; impressions: number; clicks: number; uniques: Set<string>; revenueCents: number };
type DayAgg = { day: string; impressions: number; clicks: number; uniques: Set<string> };

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const from = req.nextUrl.searchParams.get("from") || "";
    const to = req.nextUrl.searchParams.get("to") || "";
    if (!DAY.test(from) || !DAY.test(to)) throw new ApiError(400, "from/to 需为 YYYY-MM-DD");
    if (from > to) throw new ApiError(400, "from 不能晚于 to");
    const spanDays = (Date.parse(to) - Date.parse(from)) / 86400_000;
    if (spanDays > 92) throw new ApiError(400, "统计区间最长 92 天");
    const slot = req.nextUrl.searchParams.get("slot");
    const campaign = req.nextUrl.searchParams.get("campaign");

    let query = db
      .from("ad_events")
      .select("placement_id,slot_code,user_id,kind,day,placement:ad_placements(campaign_id)")
      .gte("day", from).lte("day", to)
      .in("kind", ["impression", "click"])
      .limit(50000);
    if (slot && /^AD-[0-9]{2}$/.test(slot)) query = query.eq("slot_code", slot);
    const { data, error } = await query;
    dbError(error);
    let rows = (data || []) as unknown as (EventRow & { placement: { campaign_id: string } | { campaign_id: string }[] | null })[];
    if (campaign) {
      rows = rows.filter((r) => {
        const p = Array.isArray(r.placement) ? r.placement[0] : r.placement;
        return p?.campaign_id === campaign;
      });
    }

    // CPM 底价（按槽位取，eCPM = 收入/曝光*1000）
    const slotsRes = await db.from("ad_slots").select("code,base_cpm_cents");
    dbError(slotsRes.error);
    const cpmBySlot = new Map<string, number>();
    for (const s of (slotsRes.data || []) as { code: string; base_cpm_cents: number }[]) cpmBySlot.set(s.code, s.base_cpm_cents);

    const bySlot = new Map<string, SlotAgg>();
    const byDay = new Map<string, DayAgg>();
    for (const r of rows) {
      const uid = r.user_id || "anon";
      if (!bySlot.has(r.slot_code)) bySlot.set(r.slot_code, { slot: r.slot_code, impressions: 0, clicks: 0, uniques: new Set(), revenueCents: 0 });
      const sa = bySlot.get(r.slot_code)!;
      if (!byDay.has(r.day)) byDay.set(r.day, { day: r.day, impressions: 0, clicks: 0, uniques: new Set() });
      const da = byDay.get(r.day)!;
      sa.uniques.add(uid); da.uniques.add(uid);
      if (r.kind === "impression") { sa.impressions += 1; da.impressions += 1; }
      if (r.kind === "click") { sa.clicks += 1; da.clicks += 1; }
    }
    const slotStats = [...bySlot.values()].map((s) => {
      const cpm = cpmBySlot.get(s.slot) ?? null;
      const revenueCents = cpm !== null ? Math.round((s.impressions * cpm) / 1000) : null;
      return {
        slot: s.slot,
        impressions: s.impressions,
        clicks: s.clicks,
        ctr: s.impressions ? Number(((s.clicks / s.impressions) * 100).toFixed(2)) : null,
        uniques: s.uniques.size,
        ecpmCents: revenueCents !== null && s.impressions ? Math.round((revenueCents / s.impressions) * 1000) : null,
        fillRate: null as null,
      };
    }).sort((a, b) => a.slot.localeCompare(b.slot));
    const dayStats = [...byDay.values()].map((d) => ({
      day: d.day,
      impressions: d.impressions,
      clicks: d.clicks,
      ctr: d.impressions ? Number(((d.clicks / d.impressions) * 100).toFixed(2)) : null,
      uniques: d.uniques.size,
      fillRate: null as null,
    })).sort((a, b) => a.day.localeCompare(b.day));
    return { from, to, bySlot: slotStats, byDay: dayStats };
  });
}
