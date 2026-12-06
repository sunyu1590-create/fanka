import { NextRequest } from "next/server";
import { ApiError, context, dbError, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const { data: app } = await db.from("apps").select("id,status,deleted_at").eq("id", appId).maybeSingle();
    if (!app || app.deleted_at || app.status !== "published") throw new ApiError(404, "应用不存在或未上架");

    const { error } = await db
      .from("app_favorites")
      .upsert({ user_id: user!.id, app_id: appId }, { onConflict: "user_id,app_id" });
    dbError(error);
    return { favorited: true };
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const db = appsAdminDb();
    const { error } = await db
      .from("app_favorites")
      .delete()
      .eq("user_id", user!.id)
      .eq("app_id", appId);
    dbError(error);
    return { favorited: false };
  });
}
