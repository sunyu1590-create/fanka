import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { getAppPlatformSettings, publicAppDTO } from "@/lib/server/apps";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { guestAccessLimits, guestAppAcquireUsage } from "@/lib/server/guest-flip-quota";
import { enforceGuestAllSearchQuota } from "@/lib/server/github-live";
import { canonicalQueryKey, getCachedOrFetch } from "@/lib/server/ttl-cache";
import { formatCategorySpotlightTitle } from "@/lib/apps-editorial-config";
import {
  buildHomeStories,
  getEditorialConfig,
  recordStoryImpressionsBuffered,
  sortBySmartScore,
} from "@/lib/server/apps-editorial";

export const dynamic = "force-dynamic";

const IN_CHUNK_SIZE = 100;
const APP_PUBLIC_SELECT =
  "id,slug,status,source_type,original_author,original_url,repost_commitment_accepted_at,is_open_source,license,pricing_type,featured,view_count,acquisition_count,favorite_count,rating_sum,rating_count,updated_at,created_at,sort_order,public_revision_id,developer_id,category_id,price_coins";
const APP_REVISION_PUBLIC_SELECT =
  "id,name,tagline,description,icon_url,cover_url,screenshots,video_url,features,privacy_summary,permissions_summary";
const APP_CHANNEL_PUBLIC_SELECT =
  "id,app_id,channel_type,label,url,file_id,target_platforms,priority,requires_entitlement_key,is_available";
const APPS_QUERY_KEYS = ["view", "q", "category", "pricing", "openSource", "platform", "channel", "sort", "page", "limit"];

function chunkIds<T>(ids: T[], size = IN_CHUNK_SIZE): T[][] {
  if (ids.length <= size) return ids.length ? [ids] : [];
  const chunks: T[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

async function queryInChunks<T>(
  ids: string[],
  fetcher: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ data: T[]; error: unknown }> {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return { data: [], error: null };
  const results = await Promise.all(chunkIds(uniqueIds).map((chunk) => fetcher(chunk)));
  const rows: T[] = [];
  for (const res of results) {
    if (res.error) return { data: rows, error: res.error };
    if (res.data?.length) rows.push(...res.data);
  }
  return { data: rows, error: null };
}

export async function GET(req: NextRequest) {
  let isAuthed = false;
  const response = await respond(async () => {
    const { user } = await context(req, false);
    isAuthed = Boolean(user);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "apps");
      const rawQ = (req.nextUrl.searchParams.get("q") || "").trim();
      const rawPage = Number(req.nextUrl.searchParams.get("page")) || 1;
      if (rawQ && rawPage <= 1) {
        await enforceGuestAllSearchQuota(req, rawQ);
      }
    }
    const guestUsed = user ? 0 : await guestAppAcquireUsage(req);
    const cacheKey = `apps:${user ? "auth" : "guest"}:${canonicalQueryKey(req.nextUrl.searchParams, APPS_QUERY_KEYS)}`;
    const payload = await getCachedOrFetch(cacheKey, async () => {
    const settings = await getAppPlatformSettings();
    if (!settings.appsEnabled) {
      return { enabled: false, categories: [], sections: [], items: [], total: 0, page: 1, limit: 20 };
    }

    const admin = adminClient();
    const params = req.nextUrl.searchParams;
    const view = params.get("view") || "home";
    const q = (params.get("q") || "").trim().replace(/[%,_()."\\*]/g, "").slice(0, 60);
    const categorySlug = params.get("category") || "";
    const pricing = params.get("pricing") || "";
    const openSource = params.get("openSource") === "1";
    const platforms = (params.get("platform") || "").split(",").map((s) => s.trim()).filter((s) => s && s !== "all");
    const channels = (params.get("channel") || "").split(",").map((s) => s.trim()).filter((s) => s && s !== "all");
    const sort = params.get("sort") || "latest";
    const page = Math.max(1, Math.min(200, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(30, Number(params.get("limit")) || 16));
    const offset = (page - 1) * limit;

    const [catRes, secRes, editorialConfig] = await Promise.all([
      admin.from("app_categories").select("id,slug,name,description,sort_order").eq("active", true).order("sort_order"),
      admin.from("app_home_sections").select("section_key,title,subtitle,sort_order,max_items,starts_at,ends_at,config").eq("enabled", true).order("sort_order"),
      getEditorialConfig(admin),
    ]);
    dbError(catRes.error);
    dbError(secRes.error);
    const categories = catRes.data || [];

    const nowMs = Date.now();
    const activeSections = (secRes.data || []).filter((s) => {
      if (s.starts_at && Date.parse(s.starts_at) > nowMs) return false;
      if (s.ends_at && Date.parse(s.ends_at) <= nowMs) return false;
      return true;
    });

    let appQuery = admin
      .from("apps")
      .select(APP_PUBLIC_SELECT, { count: "exact" })
      .eq("status", "published")
      .not("public_revision_id", "is", null)
      .is("deleted_at", null);

    if (categorySlug && categorySlug !== "all") {
      const cat = categories.find((c) => c.slug === categorySlug);
      if (cat) appQuery = appQuery.eq("category_id", cat.id);
      else return { enabled: true, categories, sections: [], items: [], total: 0, page, limit };
    }
    if (pricing && ["free", "paid", "freemium"].includes(pricing)) {
      appQuery = appQuery.eq("pricing_type", pricing);
    }
    if (openSource) {
      appQuery = appQuery.eq("is_open_source", true);
    }

    // 稳定分页：始终以 id 作为最终 tie-breaker
    if (sort === "popular") appQuery = appQuery.order("acquisition_count", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false });
    else if (sort === "rating") appQuery = appQuery.order("rating_sum", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false });
    else if (sort === "featured") appQuery = appQuery.order("featured", { ascending: false }).order("sort_order").order("id", { ascending: false });
    else appQuery = appQuery.order("created_at", { ascending: false }).order("id", { ascending: false });

    const needsFullScan = view === "home" || sort === "rating" || Boolean(q) || platforms.length > 0 || channels.length > 0;
    const { data: appRows, error: appErr, count } = needsFullScan
      ? await appQuery.range(0, 999)
      : await appQuery.range(offset, offset + limit - 1);
    dbError(appErr);

    const rows = appRows || [];
    if (!rows.length) {
      return {
        enabled: true,
        categories,
        sections: view === "home" ? activeSections.map((s) => ({ ...s, items: [] })) : [],
        items: [],
        total: count || 0,
        page,
        limit,
      };
    }

    const revIds = rows.map((r) => r.public_revision_id).filter(Boolean);
    const devIds = [...new Set(rows.map((r) => r.developer_id))];
    const appIds = rows.map((r) => r.id);

    // PostgREST GET URL 受 16KB Header 限制，分批查询避免应用数增长后触发 UND_ERR_HEADERS_OVERFLOW
    const [revRes, devRes, chRes, prodLinksRes] = await Promise.all([
      queryInChunks(revIds, (chunk) => admin.from("app_revisions").select(APP_REVISION_PUBLIC_SELECT).in("id", chunk)),
      queryInChunks(devIds, (chunk) => admin.from("developers").select("id,slug,display_name,bio,avatar_url,website_url,verified,status").in("id", chunk).eq("status", "active")),
      queryInChunks(appIds, (chunk) => admin.from("app_channels").select(APP_CHANNEL_PUBLIC_SELECT).in("app_id", chunk).eq("is_available", true).neq("safety_status", "blocked").order("priority")),
      queryInChunks(appIds, (chunk) => admin.from("app_product_links").select("app_id,store_products(price_points,status)").in("app_id", chunk).eq("active", true)),
    ]);
    dbError(revRes.error as Parameters<typeof dbError>[0]);
    dbError(devRes.error as Parameters<typeof dbError>[0]);
    dbError(chRes.error as Parameters<typeof dbError>[0]);

    const revMap = new Map((revRes.data || []).map((r) => [r.id, r]));
    const devMap = new Map((devRes.data || []).map((d) => [d.id, d]));
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const chByApp = new Map<string, Record<string, unknown>[]>();
    for (const ch of chRes.data || []) {
      chByApp.set(ch.app_id, [...(chByApp.get(ch.app_id) || []), ch]);
    }
    const minPriceByApp = new Map<string, number>();
    for (const link of prodLinksRes.data || []) {
      const prod = (link as Record<string, unknown>).store_products as { price_points?: number; status?: string } | null;
      if (prod && prod.status === "on_sale") {
        const p = Number(prod.price_points || 0);
        const prev = minPriceByApp.get(link.app_id);
        if (prev === undefined || p < prev) minPriceByApp.set(link.app_id, p);
      }
    }

    let items = rows.filter((app) => devMap.has(app.developer_id)).map((app) =>
      publicAppDTO(app, revMap.get(app.public_revision_id) || null, {
        developer: devMap.get(app.developer_id) || null,
        category: catMap.get(app.category_id) || null,
        channels: chByApp.get(app.id) || [],
        priceCoins: minPriceByApp.get(app.id) || Number((app as { price_coins?: number }).price_coins || 0),
      }),
    );

    if (q) {
      const ql = q.toLowerCase();
      items = items.filter(
        (item) =>
          String(item.name).toLowerCase().includes(ql) ||
          String(item.tagline).toLowerCase().includes(ql) ||
          String(item.description).toLowerCase().includes(ql) ||
          String(item.developer?.displayName || "").toLowerCase().includes(ql),
      );
    }
    if (platforms.length) {
      items = items.filter((item) =>
        item.channels.some((ch) => ch.targetPlatforms.length > 0 && ch.targetPlatforms.some((tp) => platforms.includes(String(tp).toLowerCase()))),
      );
    }
    if (channels.length) {
      items = items.filter((item) => item.channels.some((ch) => channels.includes(String(ch.channelType))));
    }
    if (sort === "rating") {
      items = [...items].sort((a, b) => (b.ratingAverage - a.ratingAverage) || (b.ratingCount - a.ratingCount) || (b.acquisitionCount - a.acquisitionCount));
    }

    const suppressedSet = new Set(editorialConfig.algo.suppressedSlugs.map((s) => s.toLowerCase()));
    const homeItems = view === "home"
      ? items.filter((i) => !suppressedSet.has(String(i.slug || "").toLowerCase()))
      : items;
    const smartScored = view === "home"
      ? (sortBySmartScore(homeItems as never[], editorialConfig.algo) as typeof homeItems)
      : items;
    const activeCatObj = categorySlug && categorySlug !== "all"
      ? categories.find((c) => c.slug === categorySlug) || null
      : null;
    const categoryHeader = formatCategorySpotlightTitle(categorySlug || "all", activeCatObj?.name || null);

    const shownForStoryDedup = new Set<string>();
    const sections = view === "home"
      ? activeSections.map((sec) => {
          let secItems = smartScored;
          if (sec.section_key === "hero") {
            const editorPicks = smartScored.filter((i) => i.featured);
            const userCurated = smartScored.filter((i) => !i.featured).slice(0, sec.max_items || 8);
            secItems = [...editorPicks, ...userCurated];
          }
          else if (sec.section_key === "weekly_picks") secItems = smartScored;
          else if (sec.section_key === "indie_spotlight") secItems = smartScored.filter((i) => !i.featured);
          else if (sec.section_key === "open_source") secItems = smartScored.filter((i) => i.isOpenSource);
          else if (sec.section_key === "instant_web") secItems = smartScored.filter((i) => i.channels.some((c) => c.channelType === "web_app"));
          else if (sec.section_key === "trending") secItems = [...homeItems].sort((a, b) => (b.acquisitionCount - a.acquisitionCount) || (b.ratingAverage - a.ratingAverage));
          const cap = sec.section_key === "hero" ? (sec.max_items || 8) * 2 : (sec.max_items || 8);
          const sliced = secItems.slice(0, cap);
          if (sec.section_key === "hero") sliced.slice(0, 1).forEach((i) => shownForStoryDedup.add(String(i.id)));
          if (sec.section_key === "trending") sliced.slice(0, 5).forEach((i) => shownForStoryDedup.add(String(i.id)));
          return { ...sec, items: sliced };
        })
      : [];

    const stories = view === "home"
      ? buildHomeStories(homeItems as never[], editorialConfig, {
          categorySlug: categorySlug || "all",
          alreadyShownIds: shownForStoryDedup,
        })
      : [];
    if (view === "home" && stories.length > 0) {
      recordStoryImpressionsBuffered(stories.map((s) => s.key));
    }

    const droppedInactive = rows.length - items.length;
    const total = needsFullScan ? items.length : Math.max(items.length, (count || 0) - Math.max(0, droppedInactive));
    const rawPaged = view === "home" ? items.slice(0, limit) : needsFullScan ? items.slice(offset, offset + limit) : items;
    const guestListCap = guestAccessLimits.appList;
    const pagedItems = user ? rawPaged : rawPaged.slice(0, guestListCap);
    const cappedSections = user
      ? sections
      : sections.map((sec) => ({ ...sec, items: sec.items.slice(0, Math.min(sec.items.length, 6)) }));

    return {
      enabled: true,
      categories,
      categoryHeader,
      stories: user ? stories : stories.map((st) => ({ ...st, items: st.items.slice(0, 6) })),
      sections: cappedSections,
      items: pagedItems,
      total,
      page: user ? page : 1,
      limit: user ? limit : Math.min(limit, guestListCap),
      guestCapped: !user && total > guestListCap,
    };
    }, { ttlMs: 20_000, staleMs: 60_000 });

    return {
      ...payload,
      guestQuota: user
        ? null
        : {
            appAcquireUsed: guestUsed,
            appAcquireLimit: guestAccessLimits.appAcquires,
            appAcquireRemaining: Math.max(0, guestAccessLimits.appAcquires - guestUsed),
            listLimit: guestAccessLimits.appList,
            listCapped: Boolean(payload.guestCapped),
          },
    };
  });
  if (response.ok) {
    // 匿名响应也包含按访客计算的 guestQuota，禁止进入共享 CDN 缓存；内部目录查询已走 20s TTL 缓存。
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}
