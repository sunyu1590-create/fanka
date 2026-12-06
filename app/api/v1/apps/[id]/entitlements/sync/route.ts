import { NextRequest } from "next/server";
import { context, dbError, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";

export const dynamic = "force-dynamic";

/**
 * 权益同步接口：
 * 用户从积分商城购买或订单退款后返回应用详情页时调用，
 * 以 store_orders 真实状态为准，若订单已退款/取消则同步撤销 app_user_entitlements。
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);

    const db = appsAdminDb();
    const { data: entitlements, error } = await db
      .from("app_user_entitlements")
      .select("id,order_id,status,valid_until")
      .eq("user_id", user!.id)
      .eq("app_id", appId)
      .eq("status", "active");
    dbError(error);

    for (const ent of entitlements || []) {
      if (!ent.order_id) continue;
      const { data: order } = await db
        .from("store_orders")
        .select("status")
        .eq("id", ent.order_id)
        .maybeSingle();
      if (order && ["refunded", "canceled"].includes(order.status)) {
        await db.rpc("apps_revoke_entitlement_by_order", {
          p_order_id: ent.order_id,
          p_reason: `商城订单状态变更：${order.status}`,
        });
      }
    }

    const { data: active } = await db
      .from("app_user_entitlements")
      .select("id,status,valid_until,source")
      .eq("user_id", user!.id)
      .eq("app_id", appId)
      .eq("status", "active")
      .maybeSingle();

    const hasEntitlement = Boolean(
      active && (!active.valid_until || Date.parse(active.valid_until) > Date.now()),
    );

    return { hasEntitlement, entitlement: active || null };
  });
}
