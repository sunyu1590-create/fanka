import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { enforceGuestAllSearchQuota } from "@/lib/server/github-live";
import { queryAppsCatalog } from "@/lib/server/apps-search";
import { getUnifiedSearchSnapshot, queryUnifiedSuggestions } from "@/lib/server/unified-search";

export const dynamic = "force-dynamic";

/**
 * 站内统一联合检索（已接入 Orama 多域索引）：
 * 彻底告别每次请求现扫 1000 条 apps 表，直接复用内存搜索引擎实现毫秒级拼音/模糊/同义词召回。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "search");
    }
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    if (!q) {
      return {
        apps: [],
        developers: [],
        posts: [],
        products: [],
        completions: [],
        didYouMean: null,
        guestCapped: false,
      };
    }
    const safeQ = q.slice(0, 48).replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").trim();
    if (!safeQ) {
      return {
        apps: [],
        developers: [],
        posts: [],
        products: [],
        completions: [],
        didYouMean: null,
        guestCapped: false,
      };
    }
    if (!user) {
      await enforceGuestAllSearchQuota(req, safeQ);
    }
    const cacheKey = `unified_search_v3:${safeQ.toLowerCase()}`;

    const full = await getCachedOrFetch(
      cacheKey,
      async () => {
        const admin = adminClient();
        const pattern = `%${safeQ}%`;

        const [appsCatalog, suggestPayload, devsRes, productsRes, snap] = await Promise.all([
          queryAppsCatalog({ q: safeQ, sort: "relevance" }),
          queryUnifiedSuggestions(db, safeQ, "apps"),
          admin
            .from("developers")
            .select("id,slug,display_name,bio,avatar_url,verified")
            .eq("status", "active")
            .or(`display_name.ilike.${pattern},bio.ilike.${pattern}`)
            .limit(6),
          admin
            .from("store_products")
            .select("id,title,price_points,status")
            .eq("status", "on_sale")
            .ilike("title", pattern)
            .limit(6),
          getUnifiedSearchSnapshot(),
        ]);

        const apps = appsCatalog.items.slice(0, 20);
        const developers = (devsRes.data || []).map((d) => ({
          id: String(d.id),
          slug: String(d.slug),
          displayName: String(d.display_name),
          bio: String(d.bio || ""),
          avatarUrl: d.avatar_url ? String(d.avatar_url) : null,
          verified: Boolean(d.verified),
        }));

        const posts = suggestPayload.directHits
          .filter((h) => h.type === "post" || h.type === "video")
          .slice(0, 6)
          .map((h) => {
            const fullPost = snap.postsById.get(h.id);
            return {
              id: h.id,
              clientId: fullPost ? String(fullPost.clientId) : null,
              title: h.label,
              summary: fullPost?.excerpt || h.subtitle || "",
              isVideo: h.type === "video",
            };
          });

        const products = (productsRes.data || []).map((p) => ({
          id: String(p.id),
          title: String(p.title),
          priceCoins: Number(p.price_points || 0),
        }));

        return {
          apps,
          developers,
          posts,
          products,
          completions: suggestPayload.completions,
          didYouMean: suggestPayload.correction || appsCatalog.didYouMean,
        };
      },
      { ttlMs: 15_000, staleMs: 45_000 },
    );

    if (user) return { ...full, guestCapped: false };
    return {
      apps: full.apps.slice(0, 8),
      developers: full.developers.slice(0, 2),
      posts: full.posts.slice(0, 3),
      products: full.products.slice(0, 2),
      completions: full.completions.slice(0, 4),
      didYouMean: full.didYouMean,
      guestCapped: true,
    };
  });
}
