import { NextRequest } from "next/server";
import { dbError, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET /api/v1/admin/ads/overview?days=7
// 商业运营总览：曝光/点击/点击率、投放状态分布、广告位启用数、按天趋势。
// 全部来自真实表统计，不使用静态模拟数据。

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const daysParam = Number(req.nextUrl.searchParams.get("days") || 7);
    const days = Number.isFinite(daysParam) ? Math.max(1, Math.min(90, Math.round(daysParam))) : 7;

    const today = new Date();
    const todayKey = today.toISOString().slice(0, 10);
    const yesterdayKey = new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10);
    const sinceKey = new Date(today.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);

    const [eventsRes, campaignsRes, slotsRes, reportsRes, settingsRes] = await Promise.all([
      db.from("ad_events").select("day,kind,slot_code").gte("day", sinceKey),
      db.from("ad_campaigns").select("id,status,starts_at,ends_at"),
      db.from("ad_slots").select("code,enabled"),
      db.from("ad_reports").select("id,status"),
      db.from("ad_settings").select("master_enabled,config_version").eq("id", 1).maybeSingle(),
    ]);
    dbError(eventsRes.error);
    dbError(campaignsRes.error);
    dbError(slotsRes.error);

    const events = (eventsRes.data || []) as { day: string; kind: string; slot_code: string }[];
    const nowIso = new Date().toISOString();

    let todayImp = 0, todayClick = 0, ydayImp = 0, ydayClick = 0, totalImp = 0, totalClick = 0;
    const trend: Record<string, { impressions: number; clicks: number }> = {};
    const bySlot: Record<string, { impressions: number; clicks: number }> = {};

    for (const row of events) {
      const isImp = row.kind === "impression";
      const isClick = row.kind === "click";
      if (!isImp && !isClick) continue;

      if (row.day === todayKey) isImp ? todayImp++ : todayClick++;
      else if (row.day === yesterdayKey) isImp ? ydayImp++ : ydayClick++;

      const bucket = (trend[row.day] ||= { impressions: 0, clicks: 0 });
      isImp ? bucket.impressions++ : bucket.clicks++;

      const slotBucket = (bySlot[row.slot_code] ||= { impressions: 0, clicks: 0 });
      isImp ? slotBucket.impressions++ : slotBucket.clicks++;

      // 累计口径：ad_events 里只有近 N 天，用 total 表示统计窗口内累计
      isImp ? totalImp++ : totalClick++;
    }

    const statusCount = { running: 0, paused: 0, pending: 0, ended: 0 };
    for (const c of (campaignsRes.data || []) as { status: string; starts_at: string | null; ends_at: string | null }[]) {
      if (c.status === "running") statusCount.running++;
      else if (c.status === "paused") statusCount.paused++;
      else if (c.status === "ended" || (c.ends_at && c.ends_at < nowIso)) statusCount.ended++;
      else statusCount.pending++;
    }

    const slots = (slotsRes.data || []) as { code: string; enabled: boolean }[];
    const reports = (reportsRes.data || []) as { id: string; status: string }[];

    const ctr = (clicks: number, impressions: number) =>
      impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;

    const trendSeries = Array.from({ length: days }, (_, i) => {
      const key = new Date(today.getTime() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
      const bucket = trend[key] || { impressions: 0, clicks: 0 };
      return { day: key, impressions: bucket.impressions, clicks: bucket.clicks, ctr: ctr(bucket.clicks, bucket.impressions) };
    });

    const slotSeries = Object.entries(bySlot)
      .map(([code, v]) => ({ code, impressions: v.impressions, clicks: v.clicks, ctr: ctr(v.clicks, v.impressions) }))
      .sort((a, b) => b.impressions - a.impressions);

    return {
      range: { days, since: sinceKey, today: todayKey },
      master_enabled: Boolean(settingsRes.data?.master_enabled),
      config_version: (settingsRes.data?.config_version as number) || 0,
      today: { impressions: todayImp, clicks: todayClick, ctr: ctr(todayClick, todayImp) },
      yesterday: { impressions: ydayImp, clicks: ydayClick, ctr: ctr(ydayClick, ydayImp) },
      window_total: { impressions: totalImp, clicks: totalClick, ctr: ctr(totalClick, totalImp) },
      campaigns: statusCount,
      slots: { total: slots.length, enabled: slots.filter((s) => s.enabled).length },
      reports: { total: reports.length, pending: reports.filter((r) => r.status === "pending").length },
      trend: trendSeries,
      by_slot: slotSeries,
    };
  });
}
