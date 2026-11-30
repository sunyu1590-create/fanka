import { NextRequest, NextResponse } from "next/server";
import { context } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

// POST /api/v1/ads/feedback  { creativeId, slot, action: 'not_interested' | 'hide' }
// 用户隐藏广告：写入 ad_feedback，投放引擎据此过滤，隐藏后不再补位。
// 失败静默（不阻塞交互），始终返回 200。
const ACTIONS = new Set(["not_interested", "hide"]);

export async function POST(req: NextRequest) {
  const done = () => NextResponse.json({ data: { ok: true } }, { headers: { "Cache-Control": "no-store" } });
  try {
    const body = (await req.json().catch(() => null)) as { creativeId?: unknown; slot?: unknown; action?: unknown } | null;
    const creativeId = typeof body?.creativeId === "string" ? body.creativeId : "";
    const slot = typeof body?.slot === "string" ? body.slot.slice(0, 64) : "";
    const action = typeof body?.action === "string" && ACTIONS.has(body.action) ? body.action : "hide";
    if (!/^[0-9a-f-]{36}$/i.test(creativeId) || !slot) return done();

    const { user } = await context(req, false);
    const anonKey = (req.headers.get("x-ad-anon") || "").slice(0, 64);
    if (!user && !anonKey) return done();

    const svc = adminClient();
    await svc.from("ad_feedback").insert({
      user_id: user?.id || null,
      anon_key: user ? null : anonKey || null,
      creative_id: creativeId,
      slot_code: slot,
      action,
    });
    return done();
  } catch (error) {
    console.error("[ads/feedback]", error);
    return done();
  }
}
