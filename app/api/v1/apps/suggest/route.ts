import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { getAppPlatformSettings } from "@/lib/server/apps";
import { getAppSearchSuggestions } from "@/lib/server/apps-search";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "search");
    }
    const q = (req.nextUrl.searchParams.get("q") || "").trim().replace(/[%,_()."\\*]/g, "").slice(0, 60);
    const cacheKey = `apps:suggest:${q.toLowerCase()}`;
    return getCachedOrFetch(
      cacheKey,
      async () => {
        const settings = await getAppPlatformSettings();
        if (!settings.appsEnabled) {
          return { hotKeywords: [], hotCategories: [], directApps: [], keywords: [] };
        }
        return getAppSearchSuggestions(q);
      },
      { ttlMs: 15_000, staleMs: 45_000 },
    );
  });
}
