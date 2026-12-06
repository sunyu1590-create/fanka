import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { listPlatforms } from "@/lib/platform/registry";
import { getAppCenterConfig } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const [config, staffRole] = await Promise.all([
      getAppCenterConfig(),
      user ? getUserStaffRole(user.id) : Promise.resolve(null),
    ]);
    const isAdmin = staffRole === "admin";

    return {
      platforms: listPlatforms().map((p) => ({
        id: p.id,
        rootRoute: p.rootRoute,
        subdomain: config.appsSubdomainEnabled ? p.subdomain : null,
        brand: p.brand,
        nav: p.nav,
        access: p.access,
      })),
      flags: {
        apps_enabled: isAdmin ? true : config.appsEnabled,
        apps_paid_enabled: config.appsPaidEnabled,
        apps_developer_enabled: isAdmin ? true : config.appsDeveloperEnabled,
        apps_subdomain_enabled: config.appsSubdomainEnabled,
      },
      limits: {
        maxFileBytes: config.maxFileBytes,
        uploadConcurrency: config.uploadConcurrency,
      },
    };
  });
}
