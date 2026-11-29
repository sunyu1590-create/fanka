import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET /api/v1/admin/ads/advertisers —— 广告主列表
// POST /api/v1/admin/ads/advertisers —— 新建广告主
const ENTITY_TYPES = new Set(["company", "individual"]);
const SETTLEMENT = new Set(["monthly", "prepaid"]);
const STATUS = new Set(["active", "paused", "blacklist"]);

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_advertisers")
      .select("id,name,entity_type,contact_name,contact_phone,contact_email,settlement_method,status,note,created_at")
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
    const name = textField(body.name, "广告主名称", 1, 100);
    const entityType = String(body.entityType || "");
    if (!ENTITY_TYPES.has(entityType)) throw new ApiError(400, "主体类型无效（company/individual）");
    const settlement = String(body.settlementMethod || "monthly");
    if (!SETTLEMENT.has(settlement)) throw new ApiError(400, "结算方式无效");
    const status = String(body.status || "active");
    if (!STATUS.has(status)) throw new ApiError(400, "状态无效");
    const opt = (v: unknown, label: string, max: number) =>
      v === undefined || v === null || v === "" ? null : textField(v, label, 1, max);
    const { data, error } = await db
      .from("ad_advertisers")
      .insert({
        name,
        entity_type: entityType,
        contact_name: opt(body.contactName, "联系人", 50),
        contact_phone: opt(body.contactPhone, "联系电话", 30),
        contact_email: opt(body.contactEmail, "联系邮箱", 100),
        settlement_method: settlement,
        status,
        note: opt(body.note, "备注", 500),
      })
      .select("id")
      .single();
    dbError(error);
    return { id: (data as { id: string }).id };
  });
}
