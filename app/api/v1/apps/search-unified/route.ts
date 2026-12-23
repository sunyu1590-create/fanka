import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";

export const dynamic = "force-dynamic";

/**
 * 站内全文联合检索（#13）：一次请求同时命中应用、开发者主页、社区评测文章与商城权益。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "search");
    }
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    if (!q) {
      return { apps: [], developers: [], posts: [], products: [], guestCapped: false };
    }
    const safeQ = q.slice(0, 48).replace(/[%_,()]/g, "");
    const cacheKey = `unified_search:${safeQ.toLowerCase()}`;

    const full = await getCachedOrFetch(
      cacheKey,
      async () => {
        const admin = adminClient();
        const pattern = `%${safeQ}%`;

        const [revsRes, devsRes, postsRes, productsRes] = await Promise.all([
          admin
            .from("app_revisions")
            .select("app_id,name,tagline,apps!inner(id,slug,status)")
            .eq("status", "approved")
            .or(`name.ilike.${pattern},tagline.ilike.${pattern}`)
            .limit(6),
          admin
            .from("developers")
            .select("id,slug,display_name,bio,verified")
            .or(`display_name.ilike.${pattern},bio.ilike.${pattern}`)
            .limit(4),
          admin
            .from("posts")
            .select("id,client_id,title,summary")
            .eq("status", "published")
            .or(`title.ilike.${pattern},summary.ilike.${pattern}`)
            .order("created_at", { ascending: false })
            .limit(4),
          admin
            .from("store_products")
            .select("id,title,price_points,status")
            .eq("status", "on_sale")
            .ilike("title", pattern)
            .limit(4),
        ]);

        const seenApps = new Set<string>();
        const apps: { id: string; slug: string; name: string; tagline: string }[] = [];
        for (const r of (revsRes.data || []) as unknown as { app_id: string; name: string; tagline?: string; apps?: { id: string; slug: string; status: string } }[]) {
          const appObj = r.apps;
          if (!appObj || appObj.status !== "published" || seenApps.has(appObj.id)) continue;
          seenApps.add(appObj.id);
          apps.push({ id: appObj.id, slug: appObj.slug, name: r.name, tagline: r.tagline || "" });
        }

        const developers = (devsRes.data || []).map((d) => ({
          id: String(d.id),
          slug: String(d.slug),
          displayName: String(d.display_name),
          bio: String(d.bio || ""),
          verified: Boolean(d.verified),
        }));

        const posts = (postsRes.data || []).map((p) => ({
          id: String(p.id),
          clientId: p.client_id ? String(p.client_id) : null,
          title: String(p.title || "无标题文章"),
          summary: String(p.summary || ""),
        }));

        const products = (productsRes.data || []).map((p) => ({
          id: String(p.id),
          title: String(p.title),
          priceCoins: Number(p.price_points || 0),
        }));

        return { apps, developers, posts, products };
      },
      { ttlMs: 15_000, staleMs: 45_000 },
    );
    if (user) return { ...full, guestCapped: false };
    return {
      apps: full.apps.slice(0, 4),
      developers: full.developers.slice(0, 2),
      posts: full.posts.slice(0, 3),
      products: full.products.slice(0, 2),
      guestCapped: true,
    };
  });
}
