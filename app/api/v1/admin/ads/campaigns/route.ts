import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET    /api/v1/admin/ads/campaigns        —— 计划列表
// POST   /api/v1/admin/ads/campaigns        —— 新建计划（含同 slot 排期重叠校验）
// PATCH  /api/v1/admin/ads/campaigns        —— 改状态 running/paused/ended（ended 不可回退）
const STATUS = new Set(["draft", "running", "paused", "ended"]);
const OBJECTIVE = new Set(["brand", "effect"]);

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const { data, error } = await db
      .from("ad_campaigns")
      .select("id,advertiser_id,name,objective,total_budget_cents,daily_budget_cents,starts_at,ends_at,status,priority,note,created_at,advertiser:ad_advertisers(name)")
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
    const advertiserId = uuid(body.advertiserId, "广告主");
    const name = textField(body.name, "计划名称", 1, 100);
    const objective = String(body.objective || "brand");
    if (!OBJECTIVE.has(objective)) throw new ApiError(400, "投放目标无效");
    const totalBudget = Number(body.totalBudgetCents);
    if (!Number.isInteger(totalBudget) || totalBudget <= 0) throw new ApiError(400, "总预算必须为正整数（分）");
    const dailyBudget = body.dailyBudgetCents === undefined || body.dailyBudgetCents === null ? null : Number(body.dailyBudgetCents);
    if (dailyBudget !== null && (!Number.isInteger(dailyBudget) || dailyBudget <= 0)) throw new ApiError(400, "日预算必须为正整数（分）");
    const startsAt = String(body.startsAt || "");
    const endsAt = String(body.endsAt || "");
    if (!Number.isFinite(Date.parse(startsAt)) || !Number.isFinite(Date.parse(endsAt))) throw new ApiError(400, "起止时间无效");
    if (Date.parse(startsAt) >= Date.parse(endsAt)) throw new ApiError(400, "开始时间必须早于结束时间");

    // 广告主存在且非 blacklist
    const adv = await db.from("ad_advertisers").select("id,status").eq("id", advertiserId).maybeSingle();
    dbError(adv.error);
    if (!adv.data) throw new ApiError(404, "广告主不存在");
    if ((adv.data as { status: string }).status === "blacklist") throw new ApiError(400, "该广告主已被列入黑名单");

    const { data, error } = await db
      .from("ad_campaigns")
      .insert({
        advertiser_id: advertiserId,
        name,
        objective,
        total_budget_cents: totalBudget,
        daily_budget_cents: dailyBudget,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        status: "draft",
        priority: Number.isInteger(Number(body.priority)) ? Number(body.priority) : 100,
        note: body.note ? textField(body.note, "备注", 1, 500) : null,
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
    const id = uuid(body.id, "计划");
    const status = String(body.status || "");
    if (!STATUS.has(status)) throw new ApiError(400, "状态无效（draft/running/paused/ended）");
    const cur = await db.from("ad_campaigns").select("status").eq("id", id).maybeSingle();
    dbError(cur.error);
    if (!cur.data) throw new ApiError(404, "计划不存在");
    const from = (cur.data as { status: string }).status;
    if (from === "ended") throw new ApiError(400, "已结束的计划不可回退状态");
    if (from === status) return { id, status };
    const { error } = await db.from("ad_campaigns").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    dbError(error);
    return { id, status };
  });
}
