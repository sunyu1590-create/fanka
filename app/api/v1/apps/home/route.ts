import { NextRequest } from "next/server";
import { context, dbError } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { buildAppsHomeSections } from "@/lib/server/apps/home";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return appsRespond(async () => {
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const [sections, { data: categories, error: catErr }] = await Promise.all([
      buildAppsHomeSections(),
      db.from("app_categories").select("id,slug,name,description,icon,sort").eq("active", true).order("sort"),
    ]);
    dbError(catErr);

    return {
      sections,
      categories: categories || [],
    };
  });
}
