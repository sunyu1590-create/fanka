import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { appsAdminDb } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { ensureCanViewApp, getUserStaffRole, requireAppEditorAccess } from "@/lib/server/apps/permissions";
import { recordAppAudit } from "@/lib/server/apps/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const { data: app, error: appErr } = await db.from("apps").select("*").eq("id", appId).maybeSingle();
    dbError(appErr);
    if (!app) throw new ApiError(404, "应用不存在");
    await ensureCanViewApp(app, user?.id ?? null);

    const [{ data: postLinks }, { data: productLinks }] = await Promise.all([
      db.from("app_post_links").select("id,app_id,post_id,link_kind,sort_order,created_at").eq("app_id", appId).order("sort_order"),
      db.from("app_product_links").select("id,app_id,product_id,entitlement_scope,valid_days,is_primary,status,created_at").eq("app_id", appId).eq("status", "active"),
    ]);

    return {
      postLinks: postLinks || [],
      productLinks: productLinks || [],
    };
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });
    await requireAppEditorAccess(user!.id, appId);

    const body = await jsonBody(req);
    const db = appsAdminDb();

    if (body.kind === "post") {
      const postId = uuid(body.postId, "postId");
      const linkKind =
        typeof body.linkKind === "string" && ["official", "review", "tutorial", "showcase", "mention"].includes(body.linkKind)
          ? body.linkKind
          : "mention";
      const { data: link, error } = await db
        .from("app_post_links")
        .upsert(
          { app_id: appId, post_id: postId, link_kind: linkKind, created_by: user!.id },
          { onConflict: "app_id,post_id" },
        )
        .select("*")
        .single();
      dbError(error);
      return { postLink: link };
    }

    if (body.kind === "product") {
      const productId = uuid(body.productId, "productId");
      const { data: product } = await db
        .from("store_products")
        .select("id,creator_id,status")
        .eq("id", productId)
        .maybeSingle();
      if (!product) throw new ApiError(404, "关联商品不存在");
      if (product.creator_id !== user!.id && staffRole !== "admin") {
        throw new ApiError(403, "只能关联自己名下且有权管理的商品");
      }

      const entitlementScope =
        typeof body.entitlementScope === "string" && ["full", "pro", "addon", "donation"].includes(body.entitlementScope)
          ? body.entitlementScope
          : "full";
      const { data: link, error } = await db
        .from("app_product_links")
        .upsert(
          {
            app_id: appId,
            product_id: productId,
            entitlement_scope: entitlementScope,
            valid_days: typeof body.validDays === "number" && body.validDays > 0 ? Math.floor(body.validDays) : null,
            is_primary: Boolean(body.isPrimary),
            status: "active",
          },
          { onConflict: "app_id,product_id" },
        )
        .select("*")
        .single();
      dbError(error);

      await recordAppAudit({
        actorId: user!.id,
        action: "app.product_link.upsert",
        targetType: "app_product_link",
        targetId: link?.id,
        afterState: { appId, productId, entitlementScope },
      });

      return { productLink: link };
    }

    throw new ApiError(400, "kind 须为 post 或 product");
  });
}
