import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET  /api/v1/admin/ads/creatives —— 素材列表（可按 reviewStatus 过滤）
// POST /api/v1/admin/ads/creatives —— 新建素材并进入待审核
const KINDS = new Set(["text", "image", "native"]);
const REVIEW = new Set(["pending", "approved", "rejected"]);

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const reviewStatus = req.nextUrl.searchParams.get("reviewStatus");
    let query = db
      .from("ad_creatives")
      .select("id,campaign_id,kind,title,body,image_path,landing_url,extra_meta,width,height,review_status,reject_reason,created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (reviewStatus && REVIEW.has(reviewStatus)) query = query.eq("review_status", reviewStatus);
    const { data, error } = await query;
    dbError(error);
    return { items: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = await jsonBody(req);
    const campaignId = uuid(body.campaignId, "投放计划");
    const kind = String(body.kind || "");
    if (!KINDS.has(kind)) throw new ApiError(400, "素材类型无效（text/image/native）");
    const title = textField(body.title, "素材标题", 1, 60);
    const bodyText = body.body === undefined || body.body === null || body.body === "" ? null : textField(body.body, "素材正文", 1, 200);
    if (kind === "image" && !body.imagePath) throw new ApiError(400, "图片素材必须提供图片");
    const landingUrl = body.landingUrl === undefined || body.landingUrl === null || body.landingUrl === "" ? null : String(body.landingUrl).trim();
    if (landingUrl) {
      if (/[\u0000-\u001f\u007f\s\\]/.test(landingUrl) || landingUrl.startsWith("//")) {
        throw new ApiError(400, "落地页链接格式无效");
      }
      if (!landingUrl.startsWith("/")) {
        let u: URL;
        try { u = new URL(landingUrl); } catch { throw new ApiError(400, "落地页链接无效"); }
        if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) {
          throw new ApiError(400, "落地页仅支持 http/https 或站内路径");
        }
      }
    }
    const campaign = await db.from("ad_campaigns").select("id").eq("id", campaignId).maybeSingle();
    dbError(campaign.error);
    if (!campaign.data) throw new ApiError(404, "投放计划不存在");
    const toInt = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
    const extraMetaRaw = body.extraMeta && typeof body.extraMeta === "object" ? (body.extraMeta as Record<string, unknown>) : {};
    const extraMeta: Record<string, string> = {};
    for (const k of ["iconUrl", "tagline", "categoryName", "ctaLabel", "ratingDisplay", "downloadsDisplay", "targetAppSlug"]) {
      const val = extraMetaRaw[k];
      if (typeof val === "string" && val.trim()) extraMeta[k] = val.trim().slice(0, 240);
    }
    const reviewStatus = body.autoApprove === true ? "approved" : "pending";
    const { data, error } = await db
      .from("ad_creatives")
      .insert({
        campaign_id: campaignId,
        kind,
        title,
        body: bodyText,
        image_path: body.imagePath ? String(body.imagePath) : null,
        landing_url: landingUrl,
        extra_meta: extraMeta,
        width: toInt(body.width),
        height: toInt(body.height),
        review_status: reviewStatus,
      })
      .select("id,review_status")
      .single();
    dbError(error);
    return { id: (data as { id: string }).id, reviewStatus };
  });
}
