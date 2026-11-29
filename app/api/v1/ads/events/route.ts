import { NextRequest, NextResponse } from "next/server";
import { context } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { createHash } from "node:crypto";

// POST /api/v1/ads/events  { events: [{ placementId, creativeId, slot, kind, surface }] }
// 最多 20 条；slot_code 以 placement 反查（不接受客户端自定义）；失败静默，绝不 500 阻塞前端。
const KINDS = new Set(["impression", "click", "close"]);
const SURFACES = new Set(["web", "app"]);

type Incoming = { placementId?: unknown; creativeId?: unknown; slot?: unknown; kind?: unknown; surface?: unknown };

export async function POST(req: NextRequest) {
  const done = (recorded: number) => NextResponse.json({ data: { recorded } }, { headers: { "Cache-Control": "no-store" } });
  try {
    const body = (await req.json().catch(() => null)) as { events?: Incoming[] } | null;
    const list = Array.isArray(body?.events) ? body!.events.slice(0, 20) : [];
    if (!list.length) return done(0);

    const { db, user } = await context(req, false);
    const svc = adminClient();

    // 会员标记（用于统计口径）
    let isMember = false;
    if (user) {
      const prof = await db.from("profiles").select("membership_tier").eq("id", user.id).maybeSingle();
      const tier = (prof.data?.membership_tier as string) || "free";
      isMember = tier === "plus" || tier === "pro";
    }
    // 未登录用户：IP+UA 的 sha256 前 16 位，前缀 anon-
    const anonKey = user
      ? null
      : `anon-${createHash("sha256")
          .update(`${req.headers.get("x-forwarded-for") || ""}|${req.headers.get("user-agent") || ""}`)
          .digest("hex")
          .slice(0, 16)}`;

    // 以 placement 反查 slot_code 与 creative_id，不信任客户端上报
    const placementIds = [...new Set(list.map((e) => String(e.placementId || "")).filter((s) => /^[0-9a-f-]{36}$/i.test(s)))];
    if (!placementIds.length) return done(0);
    const plRes = await svc.from("ad_placements").select("id,slot:ad_slots!inner(code),creative_id").in("id", placementIds);
    const slotByPlacement = new Map<string, string>();
    const creativeByPlacement = new Map<string, string>();
    for (const row of (plRes.data || []) as unknown as { id: string; creative_id: string; slot: { code: string } | { code: string }[] }[]) {
      const s = Array.isArray(row.slot) ? row.slot[0] : row.slot;
      if (s?.code) slotByPlacement.set(row.id, s.code);
      creativeByPlacement.set(row.id, row.creative_id);
    }

    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    let recorded = 0;

    for (const e of list) {
      const placementId = String(e.placementId || "");
      const kind = String(e.kind || "");
      const surface = String(e.surface || "");
      const slotCode = slotByPlacement.get(placementId);
      const creativeId = creativeByPlacement.get(placementId);
      if (!slotCode || !creativeId || !KINDS.has(kind) || !SURFACES.has(surface)) continue;

      // 去重：同 (placement, 用户, impression, day) 同一 creative 每 30 分钟最多 1 条
      if (kind === "impression") {
        const since = new Date(now.getTime() - 30 * 60_000).toISOString();
        const dup = svc.from("ad_events").select("id", { count: "exact", head: true })
          .eq("placement_id", placementId).eq("creative_id", creativeId).eq("kind", "impression")
          .gte("occurred_at", since);
        const dupRes = await (user ? dup.eq("user_id", user.id) : dup.is("user_id", null).eq("slot_code", slotCode));
        // 未登录无法按 user 维度去重（无 user_id 列可用），仅按 placement+creative+时间窗粗过滤
        if ((dupRes.count || 0) > 0 && user) continue;
        if (!user && (dupRes.count || 0) >= 50) continue; // anon 宽松上限防刷
      }

      const ins = await svc.from("ad_events").insert({
        placement_id: placementId,
        creative_id: creativeId,
        slot_code: slotCode,
        user_id: user?.id || null,
        kind,
        surface,
        is_member: isMember,
        occurred_at: now.toISOString(),
        day,
      });
      if (ins.error) continue;
      recorded += 1;

      // upsert 日汇总（impressions/clicks 自增）
      const col = kind === "click" ? "clicks" : kind === "impression" ? "impressions" : null;
      if (col) {
        const cur = await svc.from("ad_daily_stats").select("impressions,clicks").eq("placement_id", placementId).eq("day", day).maybeSingle();
        const impressions = (cur.data?.impressions || 0) + (col === "impressions" ? 1 : 0);
        const clicks = (cur.data?.clicks || 0) + (col === "clicks" ? 1 : 0);
        await svc.from("ad_daily_stats").upsert(
          { placement_id: placementId, day, impressions, clicks },
          { onConflict: "placement_id,day" }
        );
      }
    }
    return done(recorded);
  } catch (error) {
    console.error("[ads/events]", error);
    return done(0);
  }
}
