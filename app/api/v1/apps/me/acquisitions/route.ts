import { NextRequest } from "next/server";
import { context, dbError } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return appsRespond(async () => {
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const [{ data: events, error: evErr }, { data: entitlements, error: entErr }, { data: favorites, error: favErr }] =
      await Promise.all([
        db
          .from("app_acquisition_events")
          .select("id,app_id,version_id,channel_id,event_kind,created_at")
          .eq("user_id", user!.id)
          .order("created_at", { ascending: false })
          .limit(50),
        db
          .from("app_user_entitlements")
          .select("id,app_id,product_id,order_id,source,status,valid_from,valid_until,revoked_at,created_at")
          .eq("user_id", user!.id)
          .order("created_at", { ascending: false })
          .limit(50),
        db
          .from("app_favorites")
          .select("app_id,created_at")
          .eq("user_id", user!.id)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

    dbError(evErr);
    dbError(entErr);
    dbError(favErr);

    const appIds = [
      ...new Set([
        ...(events || []).map((e) => e.app_id),
        ...(entitlements || []).map((e) => e.app_id),
        ...(favorites || []).map((f) => f.app_id),
      ]),
    ];

    const { data: apps } = appIds.length
      ? await db.from("apps").select("id,slug,name,subtitle,icon_url,status,pricing_mode").in("id", appIds)
      : { data: [] };

    const appMap = Object.fromEntries((apps || []).map((a) => [a.id, a]));

    return {
      acquisitions: events || [],
      entitlements: entitlements || [],
      favorites: favorites || [],
      appsById: appMap,
    };
  });
}
