import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, textField, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { recordAppAudit } from "@/lib/server/apps/audit";

export const dynamic = "force-dynamic";

/**
 * 积分商城联动购买：
 * - 服务端核验应用付费开关、商品关联与在售状态；
 * - 调用 Postgres 函数 apps_purchase_with_entitlement 在同一事务内完成扣款、建单与权益发放；
 * - 客户端不能传入价格、积分或直接伪造权益。
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("paid", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const productId = uuid(body.productId, "productId");
    const idempotencyKey = textField(body.idempotencyKey, "幂等键", 6, 120);

    const db = appsAdminDb();
    const [{ data: app }, { data: product }] = await Promise.all([
      db.from("apps").select("id,status,pricing_mode,deleted_at").eq("id", appId).maybeSingle(),
      db.from("store_products").select("id,status,price_points").eq("id", productId).maybeSingle(),
    ]);

    if (!app || app.deleted_at || app.status !== "published") {
      throw new ApiError(404, "应用不存在或未上架");
    }
    if (app.pricing_mode === "free") {
      throw new ApiError(400, "免费应用无需通过积分购买");
    }
    if (!product || product.status !== "on_sale") {
      throw new ApiError(409, "关联商品当前未在售");
    }

    const { data, error } = await db.rpc("apps_purchase_with_entitlement", {
      p_user: user!.id,
      p_app_id: appId,
      p_product_id: productId,
      p_idem: idempotencyKey,
    });
    dbError(error);

    await recordAppAudit({
      actorId: user!.id,
      action: "apps.purchase.entitlement_granted",
      targetType: "app",
      targetId: appId,
      afterState: { productId, result: data },
    });

    return { purchase: data };
  });
}
