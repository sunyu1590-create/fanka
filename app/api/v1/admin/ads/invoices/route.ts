import { NextRequest, NextResponse } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET   /api/v1/admin/ads/invoices                —— 结算单列表
// GET   /api/v1/admin/ads/invoices?export=<id>    —— 导出 CSV（列：广告主,广告位,周期,曝光,点击,CPM,金额）
// POST  /api/v1/admin/ads/invoices                —— 生成结算单 draft（聚合 ad_daily_stats）
// PATCH /api/v1/admin/ads/invoices                —— 锁定（status→locked，写 locked_at）
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const exportId = req.nextUrl.searchParams.get("export");
  if (exportId) return exportCsv(req, exportId);
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_invoices")
      .select("id,advertiser_id,period_start,period_end,impressions,clicks,amount_cents,status,locked_at,exported_at,created_at,advertiser:ad_advertisers(name)")
      .order("created_at", { ascending: false })
      .limit(200);
    dbError(error);
    return { items: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = await jsonBody(req);
    const advertiserId = uuid(body.advertiserId, "广告主");
    const periodStart = String(body.periodStart || "");
    const periodEnd = String(body.periodEnd || "");
    if (!DAY.test(periodStart) || !DAY.test(periodEnd)) throw new ApiError(400, "周期需为 YYYY-MM-DD");
    if (periodStart > periodEnd) throw new ApiError(400, "周期开始不能晚于结束");

    // 锁定检查：同广告主同周期已存在 locked/paid 结算单 → 该期不再接受变更
    const existing = await db.from("ad_invoices").select("id,status").eq("advertiser_id", advertiserId).eq("period_start", periodStart).eq("period_end", periodEnd).maybeSingle();
    dbError(existing.error);
    if (existing.data) {
      const st = (existing.data as { status: string }).status;
      if (st === "locked" || st === "paid") throw new ApiError(409, "该周期结算单已锁定，不再接受明细变更");
      throw new ApiError(409, `该周期结算单已存在（${(existing.data as { id: string }).id}），请先处理或锁定后再生成`);
    }

    // 聚合该广告主名下所有 placement 在周期内的日汇总
    const campaigns = await db.from("ad_campaigns").select("id").eq("advertiser_id", advertiserId);
    dbError(campaigns.error);
    const campaignIds = ((campaigns.data || []) as { id: string }[]).map((c) => c.id);
    if (!campaignIds.length) throw new ApiError(400, "该广告主暂无投放计划");
    const placements = await db.from("ad_placements").select("id,slot:ad_slots(base_cpm_cents)").in("campaign_id", campaignIds);
    dbError(placements.error);
    const placementRows = (placements.data || []) as unknown as { id: string; slot: { base_cpm_cents: number } | { base_cpm_cents: number }[] | null }[];
    const placementIds = placementRows.map((p) => p.id);
    if (!placementIds.length) throw new ApiError(400, "该广告主暂无广告位绑定");
    const cpmByPlacement = new Map<string, number>();
    for (const p of placementRows) {
      const s = Array.isArray(p.slot) ? p.slot[0] : p.slot;
      if (s) cpmByPlacement.set(p.id, s.base_cpm_cents);
    }
    const stats = await db.from("ad_daily_stats").select("placement_id,impressions,clicks").in("placement_id", placementIds).gte("day", periodStart).lte("day", periodEnd);
    dbError(stats.error);
    let impressions = 0;
    let clicks = 0;
    let amountCents = 0;
    for (const r of (stats.data || []) as { placement_id: string; impressions: number; clicks: number }[]) {
      impressions += r.impressions;
      clicks += r.clicks;
      const cpm = cpmByPlacement.get(r.placement_id) ?? 0;
      amountCents += Math.round((r.impressions * cpm) / 1000);
    }

    const { data, error } = await db
      .from("ad_invoices")
      .insert({
        advertiser_id: advertiserId,
        period_start: periodStart,
        period_end: periodEnd,
        impressions,
        clicks,
        amount_cents: amountCents,
        status: "draft",
      })
      .select("id,impressions,clicks,amount_cents")
      .single();
    dbError(error);
    return data;
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = await jsonBody(req);
    const id = uuid(body.id, "结算单");
    const cur = await db.from("ad_invoices").select("status").eq("id", id).maybeSingle();
    dbError(cur.error);
    if (!cur.data) throw new ApiError(404, "结算单不存在");
    const from = (cur.data as { status: string }).status;
    if (from !== "draft") throw new ApiError(400, "仅 draft 状态的结算单可锁定");
    const { error } = await db.from("ad_invoices").update({ status: "locked", locked_at: new Date().toISOString() }).eq("id", id);
    dbError(error);
    return { id, status: "locked" };
  });
}

async function exportCsv(req: NextRequest, id: string) {
  try {
    const { db } = await requireAdmin(req);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "结算单 id 无效");
    const inv = await db.from("ad_invoices")
      .select("id,advertiser_id,period_start,period_end,impressions,clicks,amount_cents,advertiser:ad_advertisers(name)")
      .eq("id", id).maybeSingle();
    dbError(inv.error);
    if (!inv.data) throw new ApiError(404, "结算单不存在");
    const row = inv.data as unknown as { period_start: string; period_end: string; impressions: number; clicks: number; amount_cents: number; advertiser: { name: string } | { name: string }[] | null };
    const advName = Array.isArray(row.advertiser) ? row.advertiser[0]?.name : row.advertiser?.name;

    // 按广告位拆分明细（基于该广告主周期内的日汇总）
    const campaigns = await db.from("ad_campaigns").select("id").eq("advertiser_id", (inv.data as { advertiser_id: string }).advertiser_id);
    const campaignIds = ((campaigns.data || []) as { id: string }[]).map((c) => c.id);
    const placements = await db.from("ad_placements").select("id,slot:ad_slots(code,base_cpm_cents)").in("campaign_id", campaignIds.length ? campaignIds : ["00000000-0000-0000-0000-000000000000"]);
    const placementRows = (placements.data || []) as unknown as { id: string; slot: { code: string; base_cpm_cents: number } | { code: string; base_cpm_cents: number }[] | null }[];
    const slotByPlacement = new Map<string, { code: string; cpm: number }>();
    for (const p of placementRows) {
      const s = Array.isArray(p.slot) ? p.slot[0] : p.slot;
      if (s) slotByPlacement.set(p.id, { code: s.code, cpm: s.base_cpm_cents });
    }
    const stats = await db.from("ad_daily_stats").select("placement_id,impressions,clicks").in("placement_id", placementRows.length ? placementRows.map((p) => p.id) : ["00000000-0000-0000-0000-000000000000"]).gte("day", row.period_start).lte("day", row.period_end);
    type Line = { slot: string; impressions: number; clicks: number; cpm: number; amount: number };
    const bySlot = new Map<string, Line>();
    for (const r of (stats.data || []) as { placement_id: string; impressions: number; clicks: number }[]) {
      const info = slotByPlacement.get(r.placement_id);
      if (!info) continue;
      if (!bySlot.has(info.code)) bySlot.set(info.code, { slot: info.code, impressions: 0, clicks: 0, cpm: info.cpm, amount: 0 });
      const l = bySlot.get(info.code)!;
      l.impressions += r.impressions;
      l.clicks += r.clicks;
      l.amount += Math.round((r.impressions * info.cpm) / 1000);
    }

    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const yuan = (cents: number) => (cents / 100).toFixed(2);
    const header = "广告主,广告位,周期,曝光,点击,CPM(元),金额(元)";
    const lines = [...bySlot.values()].map((l) =>
      [esc(advName || ""), l.slot, `${row.period_start}~${row.period_end}`, l.impressions, l.clicks, yuan(l.cpm), yuan(l.amount)].join(",")
    );
    lines.push([esc(advName || ""), "合计", `${row.period_start}~${row.period_end}`, row.impressions, row.clicks, "", yuan(row.amount_cents)].join(","));
    const csv = "\uFEFF" + [header, ...lines].join("\n");
    await db.from("ad_invoices").update({ exported_at: new Date().toISOString() }).eq("id", id);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="invoice-${row.period_start}-${row.period_end}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[ads/invoices export]", error);
    return NextResponse.json({ error: "服务器内部错误" }, { status: 500 });
  }
}
