import { NextRequest, NextResponse } from "next/server";
import { context, dbError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

// GET /api/v1/ads/serve?slot=AD-03&surface=web
// 逻辑顺序不可颠倒：槽位启用 → 会员过滤 → 有效 placement → 频控 → 稳定排序 → 返回 1 条。
// 无填充返回空数组且 200（不 404、不报错）；全程不返回广告主姓名/联系方式等敏感字段。
type SlotRow = {
  id: string; code: string; surface: string; member_policy: string;
  freq_window_hours: number | null; freq_cap: number | null;
};
type PlacementRow = {
  id: string; weight: number; priority: number;
  creative: { id: string; kind: string; title: string; body: string | null; image_path: string | null; landing_url: string | null } | null;
  campaign: { id: string; status: string } | null;
};

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// AD-01 特殊回退：无商业填充时读 exploration_ad_settings(id=1) 的启用公告
async function announcement(db: Awaited<ReturnType<typeof context>>["db"]) {
  const { data } = await db.from("exploration_ad_settings").select("enabled,title,body,image_url,post_id").eq("id", 1).maybeSingle();
  if (!data?.enabled || !data.title) return [];
  return [{
    slot: "AD-01", fallback: true as const, kind: "text" as const,
    title: data.title as string, body: (data.body as string | null) || null,
    image: (data.image_url as string | null) || null,
    landingUrl: data.post_id ? `/p/${data.post_id}` : null,
  }];
}

export async function GET(req: NextRequest) {
  const noStore = { headers: { "Cache-Control": "no-store" } };
  const empty = (extraHeaders?: Record<string, string>) => NextResponse.json({ data: [] }, { headers: { "Cache-Control": "no-store", ...extraHeaders } });
  try {
    const slot = req.nextUrl.searchParams.get("slot") || "";
    const surface = req.nextUrl.searchParams.get("surface") || "web";
    if (!/^AD-[0-9]{2}$/.test(slot) || (surface !== "web" && surface !== "app")) return empty();
    const { db, user } = await context(req, false);
    // 广告配置表对 anon 不开放（RLS），读取统一走 service role；只 select 必要字段，不返回广告主敏感信息
    const svc = adminClient();

    // 1. 槽位检查（code 匹配且 enabled）
    const slotRes = await svc.from("ad_slots").select("id,code,surface,member_policy,freq_window_hours,freq_cap").eq("code", slot).eq("enabled", true).maybeSingle();
    if (slotRes.error) dbError(slotRes.error);
    const slotRow = slotRes.data as SlotRow | null;
    if (!slotRow) return empty();
    if (slotRow.surface !== "both" && slotRow.surface !== surface) return empty();

    // 2. 会员过滤
    let tier = "free";
    if (user) {
      const prof = await db.from("profiles").select("membership_tier").eq("id", user.id).maybeSingle();
      tier = (prof.data?.membership_tier as string) || "free";
    }
    const isPaid = tier === "plus" || tier === "pro";
    if (slotRow.member_policy === "none" && isPaid) return empty();
    if (slotRow.member_policy === "partial") {
      if (tier === "pro") return empty();
      if (tier === "plus" && user) {
        // 确定性哈希跳过约 60%：同一用户同一槽位结果稳定，不随机抖动
        if (stableHash(`${user.id}:${slot}:partial`) % 100 < 60) return empty();
      }
    }

    // 3. 有效 placement：启用 + 时间窗内 + 计划 running + 素材 approved
    const now = new Date().toISOString();
    const plRes = await svc.from("ad_placements")
      .select("id,weight,priority,creative:ad_creatives!inner(id,kind,title,body,image_path,landing_url,review_status),campaign:ad_campaigns!inner(id,status)")
      .eq("slot_id", slotRow.id).eq("enabled", true)
      .lte("starts_at", now).gte("ends_at", now)
      .eq("ad_creatives.review_status", "approved")
      .eq("ad_campaigns.status", "running");
    if (plRes.error) dbError(plRes.error);
    let placements = (plRes.data || []) as unknown as PlacementRow[];

    // 4. 频控：同一用户同槽位在时间窗内次数达上限 → 返回空
    if (user && slotRow.freq_window_hours && slotRow.freq_cap && placements.length) {
      const since = new Date(Date.now() - slotRow.freq_window_hours * 3600_000).toISOString();
      const cnt = await svc.from("ad_events").select("id", { count: "exact", head: true })
        .eq("user_id", user.id).eq("slot_code", slot).gte("occurred_at", since);
      if ((cnt.count || 0) >= slotRow.freq_cap) placements = [];
    }

    if (!placements.length) {
      if (slot === "AD-01") return NextResponse.json({ data: await announcement(svc) }, noStore);
      return empty();
    }

    // 5. 排序：priority 降序 → weight 加权随机（userId+slot+day 做种子，同日刷新不跳）
    const seed = stableHash(`${user?.id || "anon"}:${slot}:${today()}`);
    placements.sort((a, b) => b.priority - a.priority);
    const top = placements.filter((p) => p.priority === placements[0].priority);
    const total = top.reduce((s, p) => s + p.weight, 0);
    let roll = seed % total;
    let picked = top[0];
    for (const p of top) { roll -= p.weight; if (roll < 0) { picked = p; break; } }

    const c = picked.creative!;
    return NextResponse.json({
      data: [{
        slot, placementId: picked.id, creativeId: c.id, kind: c.kind,
        title: c.title, body: c.body, image: c.image_path, landingUrl: c.landing_url, isSponsored: true,
      }],
    }, noStore);
  } catch (error) {
    console.error("[ads/serve]", error);
    return empty();
  }
}
