import { NextRequest, NextResponse } from "next/server";
import { context } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

// POST /api/v1/ads/report  { creativeId, placementId?, slot, reason, note?, context? }
// 广告举报：记录广告 ID、广告位、原因与必要上下文，管理员在商业运营中心查看处理。
// 允许匿名举报（会话级匿名键），失败静默。
const REASONS = new Set([
  "虚假宣传",
  "诱导点击",
  "低俗内容",
  "违法违禁",
  "冒充官方",
  "恶意跳转",
  "重复骚扰",
  "其他",
]);

const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function POST(req: NextRequest) {
  const fail = (msg: string, status = 200) =>
    NextResponse.json({ data: { ok: false, message: msg } }, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const body = (await req.json().catch(() => null)) as {
      creativeId?: unknown; placementId?: unknown; slot?: unknown;
      reason?: unknown; note?: unknown; context?: unknown;
    } | null;

    const creativeId = typeof body?.creativeId === "string" && UUID_RE.test(body.creativeId) ? body.creativeId : null;
    const placementId = typeof body?.placementId === "string" && UUID_RE.test(body.placementId) ? body.placementId : null;
    const slot = typeof body?.slot === "string" ? body.slot.slice(0, 64) : "";
    const reasonRaw = typeof body?.reason === "string" ? body.reason.trim().slice(0, 40) : "";
    const reason = REASONS.has(reasonRaw) ? reasonRaw : "其他";
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : null;
    const reportContext = typeof body?.context === "object" && body.context ? body.context : {};

    if (!slot) return fail("缺少广告位信息");
    if (!creativeId && !placementId) return fail("缺少广告标识");

    const { user } = await context(req, false);
    const anonKey = (req.headers.get("x-ad-anon") || "").slice(0, 64);

    const svc = adminClient();
    const { error } = await svc.from("ad_reports").insert({
      user_id: user?.id || null,
      anon_key: user ? null : anonKey || null,
      creative_id: creativeId,
      placement_id: placementId,
      slot_code: slot,
      reason,
      note,
      context: reportContext as Record<string, unknown>,
    });
    if (error) {
      console.error("[ads/report]", error.message);
      return fail("举报提交失败，请稍后再试");
    }
    return NextResponse.json({ data: { ok: true } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[ads/report]", error);
    return fail("举报提交失败");
  }
}
