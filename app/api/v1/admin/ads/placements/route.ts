import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET   /api/v1/admin/ads/placements —— 绑定列表（含计划/槽位/素材关联）
// POST  /api/v1/admin/ads/placements —— 新建绑定（同 slot 排期重叠返回 409）
// PATCH /api/v1/admin/ads/placements —— 启用/停用
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_placements")
      .select("id,campaign_id,slot_id,creative_id,weight,priority,starts_at,ends_at,enabled,created_at,campaign:ad_campaigns(name,status),slot:ad_slots(code,name),creative:ad_creatives(title,review_status)")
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
    const campaignId = uuid(body.campaignId, "投放计划");
    const slotId = uuid(body.slotId, "广告位");
    const creativeId = uuid(body.creativeId, "素材");
    const startsAt = String(body.startsAt || "");
    const endsAt = String(body.endsAt || "");
    if (!Number.isFinite(Date.parse(startsAt)) || !Number.isFinite(Date.parse(endsAt))) throw new ApiError(400, "起止时间无效");
    if (Date.parse(startsAt) >= Date.parse(endsAt)) throw new ApiError(400, "开始时间必须早于结束时间");

    const creative = await db.from("ad_creatives").select("id,review_status").eq("id", creativeId).maybeSingle();
    dbError(creative.error);
    if (!creative.data) throw new ApiError(404, "素材不存在");
    if ((creative.data as { review_status: string }).review_status !== "approved") throw new ApiError(400, "素材未通过审核，不能绑定投放");

    const slot = await db.from("ad_slots").select("id").eq("id", slotId).maybeSingle();
    dbError(slot.error);
    if (!slot.data) throw new ApiError(404, "广告位不存在");

    // 同一 slot 的 placement 排期不重叠（启用中的绑定），重叠返回 409 并指出冲突 placement id
    const overlap = await db
      .from("ad_placements")
      .select("id")
      .eq("slot_id", slotId)
      .eq("enabled", true)
      .lte("starts_at", new Date(endsAt).toISOString())
      .gte("ends_at", new Date(startsAt).toISOString())
      .limit(1);
    dbError(overlap.error);
    if (overlap.data && overlap.data.length) {
      throw new ApiError(409, `同一广告位排期重叠，冲突 placement: ${(overlap.data[0] as { id: string }).id}`);
    }

    const { data, error } = await db
      .from("ad_placements")
      .insert({
        campaign_id: campaignId,
        slot_id: slotId,
        creative_id: creativeId,
        weight: Number.isInteger(Number(body.weight)) && Number(body.weight) > 0 ? Number(body.weight) : 100,
        priority: Number.isInteger(Number(body.priority)) ? Number(body.priority) : 100,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        enabled: true,
      })
      .select("id")
      .single();
    dbError(error);
    return { id: (data as { id: string }).id };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const body = await jsonBody(req);
    const id = uuid(body.id, "绑定");
    if (typeof body.enabled !== "boolean") throw new ApiError(400, "enabled 必须为布尔值");
    const cur = await db.from("ad_placements").select("id").eq("id", id).maybeSingle();
    dbError(cur.error);
    if (!cur.data) throw new ApiError(404, "绑定不存在");
    const { error } = await db.from("ad_placements").update({ enabled: body.enabled }).eq("id", id);
    dbError(error);
    return { id, enabled: body.enabled };
  });
}
