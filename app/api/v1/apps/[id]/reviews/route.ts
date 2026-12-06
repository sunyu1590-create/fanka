import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, textField, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const { data, error } = await db
      .from("app_reviews")
      .select("id,user_id,rating,title,body,created_at,updated_at")
      .eq("app_id", appId)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(40);
    dbError(error);
    return { reviews: data || [] };
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, "评分须为 1-5 的整数");
    const content = textField(body.body, "评价内容", 2, 4000);
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) || null : null;

    const db = appsAdminDb();
    const { data: app } = await db.from("apps").select("id,status,deleted_at").eq("id", appId).maybeSingle();
    if (!app || app.deleted_at || app.status !== "published") throw new ApiError(404, "应用不存在或未上架");

    const { data: review, error } = await db
      .from("app_reviews")
      .upsert(
        { app_id: appId, user_id: user!.id, rating, title, body: content, status: "published", updated_at: new Date().toISOString() },
        { onConflict: "app_id,user_id" },
      )
      .select("*")
      .single();
    dbError(error);
    return { review };
  });
}
