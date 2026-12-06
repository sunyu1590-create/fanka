import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, textField } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { validateExternalChannelUrl } from "@/lib/server/apps/security";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return appsRespond(async () => {
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    const config = await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const { data: developer } = await db
      .from("app_developers")
      .select("*")
      .eq("user_id", user!.id)
      .maybeSingle();

    const { data: apps } = developer
      ? await db
          .from("apps")
          .select("id,slug,name,subtitle,status,review_status,pricing_mode,draft_step,pending_revision_id,updated_at,published_at")
          .eq("developer_id", developer.id)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
      : { data: [] };

    const appIds = (apps || []).map((a) => a.id);
    const [acqRes, favRes] = appIds.length
      ? await Promise.all([
          db.from("app_acquisition_events").select("app_id,event_kind").in("app_id", appIds).limit(2000),
          db.from("app_favorites").select("app_id").in("app_id", appIds).limit(2000),
        ])
      : [{ data: [] }, { data: [] }];

    const stats = {
      downloadAuthorized: (acqRes.data || []).filter((e) => e.event_kind === "download_authorized").length,
      externalClicks: (acqRes.data || []).filter((e) => e.event_kind === "external_click").length,
      favorites: (favRes.data || []).length,
    };

    return {
      developer: developer || null,
      apps: apps || [],
      stats,
      limits: {
        maxFileBytes: config.maxFileBytes,
        allowedFileExtensions: config.allowedFileExtensions,
      },
    };
  });
}

export async function POST(req: NextRequest) {
  return appsRespond(async () => {
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const displayName = textField(body.displayName, "开发者名称", 1, 80);
    const kind = body.kind === "team" ? "team" : "individual";
    const bio = typeof body.bio === "string" ? body.bio.trim().slice(0, 1000) || null : null;
    const websiteUrl = body.websiteUrl ? validateExternalChannelUrl(body.websiteUrl, "web_app") : null;
    const authStatement = typeof body.authStatement === "string" ? body.authStatement.trim().slice(0, 2000) || null : null;
    const slug = `dev-${user!.id.slice(0, 8)}`;

    const db = appsAdminDb();
    const { data: existing } = await db.from("app_developers").select("id,verification_status").eq("user_id", user!.id).maybeSingle();
    const nextVerify = body.applyVerification && existing?.verification_status !== "verified" ? "pending" : existing?.verification_status || "unverified";

    const { data: dev, error } = await db
      .from("app_developers")
      .upsert(
        {
          user_id: user!.id,
          kind,
          display_name: displayName,
          slug,
          bio,
          website_url: websiteUrl,
          auth_statement: authStatement,
          verification_status: nextVerify,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      )
      .select("*")
      .single();
    dbError(error);

    if (dev) {
      await db.from("app_developer_members").upsert(
        { developer_id: dev.id, user_id: user!.id, role: "owner", status: "active" },
        { onConflict: "developer_id,user_id" },
      );
    }

    return { developer: dev };
  });
}
