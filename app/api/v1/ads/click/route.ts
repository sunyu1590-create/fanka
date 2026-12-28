import { NextRequest, NextResponse } from "next/server";
import { context } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

// GET /api/v1/ads/click?p=<placementId>
// 商业广告落地页必须经此中转：记录点击 → 302 跳转。非 http/https 落地域拒绝跳转。
export async function GET(req: NextRequest) {
  const placementId = req.nextUrl.searchParams.get("p") || "";
  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const safe = (msg: string) =>
    new NextResponse(
      `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>即将离开黑卡</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:system-ui;background:#0B0C0F;color:#F2F3F5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0"><p>${escapeHtml(msg)}</p></body></html>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
    );
  if (!/^[0-9a-f-]{36}$/i.test(placementId)) return safe("链接无效");
  try {
    const svc = adminClient();
    const pl = await svc.from("ad_placements")
      .select("id,creative:ad_creatives!inner(id,landing_url)")
      .eq("id", placementId).eq("enabled", true).maybeSingle();
    const creative = Array.isArray(pl.data?.creative) ? pl.data?.creative[0] : pl.data?.creative;
    const landingUrl = creative?.landing_url as string | null | undefined;
    if (!pl.data || !creative || !landingUrl) return safe("广告已下线或链接不存在");
    let target: URL;
    try {
      target = new URL(landingUrl);
    } catch {
      return safe("链接无效");
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") return safe("链接无效");

    // 记一条 click 事件（失败静默，不阻塞跳转）
    try {
      const { db, user } = await context(req, false);
      let isMember = false;
      if (user) {
        const prof = await db.from("profiles").select("membership_tier").eq("id", user.id).maybeSingle();
        const tier = (prof.data?.membership_tier as string) || "free";
        isMember = tier === "plus" || tier === "pro";
      }
      const slotRes = await svc.from("ad_placements").select("slot:ad_slots!inner(code)").eq("id", placementId).maybeSingle();
      const slotRow = Array.isArray(slotRes.data?.slot) ? slotRes.data?.slot[0] : slotRes.data?.slot;
      const now = new Date();
      await svc.from("ad_events").insert({
        placement_id: placementId,
        creative_id: creative.id,
        slot_code: (slotRow as { code?: string } | null)?.code || "AD-00",
        user_id: user?.id || null,
        kind: "click",
        surface: req.nextUrl.searchParams.get("s") === "app" ? "app" : "web",
        is_member: isMember,
        occurred_at: now.toISOString(),
        day: now.toISOString().slice(0, 10),
      });
      const day = now.toISOString().slice(0, 10);
      const cur = await svc.from("ad_daily_stats").select("clicks").eq("placement_id", placementId).eq("day", day).maybeSingle();
      await svc.from("ad_daily_stats").upsert(
        { placement_id: placementId, day, clicks: (cur.data?.clicks || 0) + 1 },
        { onConflict: "placement_id,day" }
      );
    } catch (e) {
      console.error("[ads/click record]", e);
    }

    return NextResponse.redirect(target.toString(), 302);
  } catch (error) {
    console.error("[ads/click]", error);
    return safe("链接暂时不可用");
  }
}
