import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { appsAdminDb } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { ensureCanViewApp, getUserStaffRole, requireAppEditorAccess } from "@/lib/server/apps/permissions";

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

    const { data: versions, error } = await db
      .from("app_versions")
      .select("id,version_code,version_name,changelog,status,review_status,published_at,recalled_at,created_at")
      .eq("app_id", appId)
      .order("version_code", { ascending: false });
    dbError(error);

    return { versions: versions || [] };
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
    const versionName = textField(body.versionName, "版本号", 1, 60);
    const versionCode = Number(body.versionCode);
    if (!Number.isInteger(versionCode) || versionCode < 1) {
      throw new ApiError(400, "versionCode 须为正整数");
    }
    const changelog = typeof body.changelog === "string" ? body.changelog.trim().slice(0, 8000) || null : null;

    const db = appsAdminDb();
    const { data: version, error } = await db
      .from("app_versions")
      .insert({
        app_id: appId,
        version_code: versionCode,
        version_name: versionName,
        changelog,
        status: body.submitForReview ? "pending_review" : "draft",
        review_status: body.submitForReview ? "pending" : "none",
      })
      .select("*")
      .single();
    dbError(error);

    return { version };
  });
}
