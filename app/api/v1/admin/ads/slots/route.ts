import { NextRequest } from "next/server";
import { dbError, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET   /api/v1/admin/ads/slots —— 广告位字典（含场景分组、格式、设备、会员策略与今日数据）
// PATCH /api/v1/admin/ads/slots —— 单条或批量开关广告位、调整频率与会员策略

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_slots")
      .select("id,code,name,surface,format,ratio,per_page_limit,freq_window_hours,freq_cap,member_policy,base_cpm_cents,enabled,sort_order,scene_group,ad_category,allowed_formats,devices")
      .order("sort_order", { ascending: true });
    dbError(error);

    const today = new Date().toISOString().slice(0, 10);
    const statsRes = await db
      .from("ad_events")
      .select("slot_code,kind")
      .eq("day", today)
      .in("kind", ["impression", "click"]);
    const today_stats: Record<string, { impressions: number; clicks: number }> = {};
    for (const row of (statsRes.data || []) as { slot_code: string; kind: string }[]) {
      const bucket = (today_stats[row.slot_code] ||= { impressions: 0, clicks: 0 });
      if (row.kind === "impression") bucket.impressions += 1;
      else bucket.clicks += 1;
    }

    return { items: data || [], today_stats };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as {
      codes?: unknown; enabled?: unknown; patch?: Record<string, unknown>;
    } | null;

    const codes = Array.isArray(body?.codes)
      ? (body!.codes as unknown[]).filter((c): c is string => typeof c === "string").slice(0, 100)
      : [];
    const patchIn = body?.patch && typeof body.patch === "object" ? body.patch : {};

    const patch: Record<string, unknown> = {};
    if (typeof body?.enabled === "boolean") patch.enabled = body.enabled;
    if (typeof patchIn.enabled === "boolean") patch.enabled = patchIn.enabled;
    // 翻卡页硬性禁投保护
    const safeCodes = codes.filter((c) => c !== "home.banner" && !c.startsWith("flip."));
    if (patch.enabled === true && safeCodes.length === 0 && codes.length > 0) {
      return { updated: 0, blocked: "翻卡页硬性禁投，不可开启" };
    }
    if (typeof patchIn.freq_window_hours === "number") patch.freq_window_hours = Math.max(1, Math.min(720, Math.round(patchIn.freq_window_hours)));
    if (typeof patchIn.freq_cap === "number") patch.freq_cap = Math.max(0, Math.min(100, Math.round(patchIn.freq_cap)));
    if (typeof patchIn.per_page_limit === "number") patch.per_page_limit = Math.max(1, Math.min(5, Math.round(patchIn.per_page_limit)));
    if (typeof patchIn.sort_order === "number") patch.sort_order = Math.round(patchIn.sort_order);
    if (typeof patchIn.member_policy === "string" && ["all", "partial", "none"].includes(patchIn.member_policy)) {
      patch.member_policy = patchIn.member_policy;
    }
    if (Array.isArray(patchIn.devices)) {
      const devices = (patchIn.devices as unknown[]).filter((d): d is string => d === "desktop" || d === "mobile");
      if (devices.length) patch.devices = devices;
    }

    if (!safeCodes.length || !Object.keys(patch).length) return { updated: 0 };

    const { data, error } = await db.from("ad_slots").update(patch).in("code", safeCodes).select("id,code,enabled");
    dbError(error);

    // 配置变更即失效服务端缓存（config_version 自增）
    const current = await db.from("ad_settings").select("config_version").eq("id", 1).maybeSingle();
    await db.from("ad_settings")
      .update({ config_version: ((current.data?.config_version as number) || 0) + 1, updated_at: new Date().toISOString() })
      .eq("id", 1);

    return { updated: (data || []).length, items: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return { created: false };
    const code = String(body.code || "").trim().toLowerCase();
    const name = String(body.name || "").trim().slice(0, 48);
    if (!/^[a-z][a-z0-9_]*\.[a-z0-9_.]+$/.test(code)) {
      throw new Error("广告位编号格式如 custom.banner");
    }
    if (code === "home.banner" || code.startsWith("flip.") || body.sceneGroup === "flip") {
      throw new Error("翻卡页硬性禁投，禁止新增翻卡广告位");
    }
    if (!name) throw new Error("请填写广告位名称");
    const format = ["banner", "native-card", "badge", "line", "sidebar", "native-comment", "product-card", "sponsored", "video", "app-card", "stream-card"].includes(String(body.format))
      ? String(body.format)
      : "native-card";
    const sceneGroup = String(body.sceneGroup || code.split(".")[0] || "discover").slice(0, 24);
    const adCategory = String(body.adCategory || "feed").slice(0, 24);
    const surface = body.surface === "web" || body.surface === "app" ? body.surface : "both";
    const { data, error } = await db
      .from("ad_slots")
      .insert({
        code,
        name,
        surface,
        format,
        scene_group: sceneGroup,
        ad_category: adCategory,
        per_page_limit: Math.max(1, Math.min(5, Number(body.perPageLimit) || 1)),
        freq_window_hours: Math.max(1, Math.min(720, Number(body.freqWindowHours) || 24)),
        freq_cap: Math.max(0, Math.min(100, Number(body.freqCap) || 5)),
        member_policy: "all",
        base_cpm_cents: Math.max(0, Number(body.baseCpmCents) || 800),
        enabled: false,
        sort_order: 80,
      })
      .select("id,code,name,format,enabled")
      .single();
    dbError(error);
    return { created: true, slot: data };
  });
}
