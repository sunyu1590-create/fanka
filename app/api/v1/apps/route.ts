import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { getAppPlatformSettings } from "@/lib/server/apps";
import { queryAppsCatalog } from "@/lib/server/apps-search";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { guestAccessLimits, guestAppAcquireUsage } from "@/lib/server/guest-flip-quota";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "apps");
    }
    const guestUsed = user ? 0 : await guestAppAcquireUsage(req);
    const cacheKey = `apps:${user ? "auth" : "guest"}:${req.nextUrl.search}`;
    const payload = await getCachedOrFetch(
      cacheKey,
      async () => {
        const settings = await getAppPlatformSettings();
        if (!settings.appsEnabled) {
          return {
            enabled: false,
            categories: [],
            sections: [],
            items: [],
            total: 0,
            unfilteredQueryTotal: 0,
            facets: { category: {}, pricing: {}, platform: {}, channel: {}, openSource: 0 },
            didYouMean: null,
            page: 1,
            limit: 20,
          };
        }

        const params = req.nextUrl.searchParams;
        const view = params.get("view") || "home";
        const q = (params.get("q") || "").trim().replace(/[%,_()."\\*]/g, "").slice(0, 60);
        const categorySlug = params.get("category") || "";
        const pricing = params.get("pricing") || "";
        const openSource = params.get("openSource") === "1";
        const platforms = (params.get("platform") || "")
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s && s !== "all");
        const channels = (params.get("channel") || "")
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s && s !== "all");
        const rawSort = params.get("sort") || "";
        const sort = rawSort || (q ? "relevance" : "latest");
        const page = Math.max(1, Math.min(200, Number(params.get("page")) || 1));
        const limit = Math.max(1, Math.min(30, Number(params.get("limit")) || 16));
        const offset = (page - 1) * limit;

        const { snapshot, items, facets, unfilteredQueryTotal, didYouMean } = await queryAppsCatalog({
          q,
          categorySlug,
          pricing,
          openSource,
          platforms,
          channels,
          sort,
        });

        const categories = snapshot.categories;
        const nowMs = Date.now();
        const activeSections = snapshot.sections.filter((s) => {
          if (s.starts_at && Date.parse(s.starts_at) > nowMs) return false;
          if (s.ends_at && Date.parse(s.ends_at) <= nowMs) return false;
          return true;
        });

        const sections =
          view === "home"
            ? activeSections.map((sec) => {
                let secItems = items;
                if (sec.section_key === "hero") {
                  const editorPicks = items.filter((i) => i.featured);
                  const userCurated = items
                    .filter((i) => !i.featured)
                    .sort((a, b) => b.ratingAverage * Math.max(1, b.ratingCount) - a.ratingAverage * Math.max(1, a.ratingCount))
                    .slice(0, sec.max_items || 8);
                  secItems = [...editorPicks, ...userCurated];
                } else if (sec.section_key === "weekly_picks") {
                  secItems = [...items].sort(
                    (a, b) => b.ratingAverage * Math.max(1, b.ratingCount) - a.ratingAverage * Math.max(1, a.ratingCount),
                  );
                } else if (sec.section_key === "indie_spotlight") {
                  secItems = items.filter((i) => !i.featured);
                } else if (sec.section_key === "open_source") {
                  secItems = items.filter((i) => i.isOpenSource);
                } else if (sec.section_key === "instant_web") {
                  secItems = items.filter((i) => i.channels.some((c) => c.channelType === "web_app"));
                } else if (sec.section_key === "trending") {
                  secItems = [...items].sort((a, b) => b.acquisitionCount - a.acquisitionCount);
                }
                const cap = sec.section_key === "hero" ? (sec.max_items || 8) * 2 : sec.max_items || 8;
                return { ...sec, items: secItems.slice(0, cap) };
              })
            : [];

        const total = items.length;
        const rawPaged = view === "home" ? items.slice(0, limit) : items.slice(offset, offset + limit);
        const guestListCap = guestAccessLimits.appList;
        const pagedItems = user ? rawPaged : rawPaged.slice(0, guestListCap);
        const cappedSections = user
          ? sections
          : sections.map((sec) => ({ ...sec, items: sec.items.slice(0, Math.min(sec.items.length, 6)) }));

        return {
          enabled: true,
          categories,
          sections: cappedSections,
          items: pagedItems,
          total,
          unfilteredQueryTotal,
          facets,
          didYouMean,
          page: user ? page : 1,
          limit: user ? limit : Math.min(limit, guestListCap),
          guestCapped: !user && total > guestListCap,
        };
      },
      { ttlMs: 20_000, staleMs: 60_000 },
    );

    return {
      ...payload,
      guestQuota: user
        ? null
        : {
            appAcquireUsed: guestUsed,
            appAcquireLimit: guestAccessLimits.appAcquires,
            appAcquireRemaining: Math.max(0, guestAccessLimits.appAcquires - guestUsed),
            listCapped: Boolean(payload.guestCapped),
          },
    };
  });
}
