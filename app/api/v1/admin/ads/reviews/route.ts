import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET  /api/v1/admin/ads/reviews —— 审核记录列表
// POST /api/v1/admin/ads/reviews —— 提交审核结论 { creativeId, decision, reason? }
const DECISIONS = new Set(["approved", "rejected"]);

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_reviews")
      .select("id,creative_id,reviewer_id,decision,reason,created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    dbError(error);
    return { items: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const creativeId = uuid(body.creativeId, "素材");
    const decision = String(body.decision || "");
    if (!DECISIONS.has(decision)) throw new ApiError(400, "审核结论无效（approved/rejected）");
    const reason = body.reason ? String(body.reason).slice(0, 200) : null;
    if (decision === "rejected" && !reason) throw new ApiError(400, "驳回必须填写原因");

    const creative = await db.from("ad_creatives").select("id,review_status").eq("id", creativeId).maybeSingle();
    dbError(creative.error);
    if (!creative.data) throw new ApiError(404, "素材不存在");

    const { error: reviewError } = await db.from("ad_reviews").insert({
      creative_id: creativeId,
      reviewer_id: user.id,
      decision,
      reason,
    });
    dbError(reviewError);

    const { error: updateError } = await db
      .from("ad_creatives")
      .update({ review_status: decision, reject_reason: decision === "rejected" ? reason : null })
      .eq("id", creativeId);
    dbError(updateError);
    return { creativeId, decision };
  });
}
