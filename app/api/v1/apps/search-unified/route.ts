import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { publicAppDTO } from "@/lib/server/apps";

export const dynamic = "force-dynamic";

async function queryInChunks<T>(
  ids: string[],
  fetcher: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueIds.length; i += 100) chunks.push(uniqueIds.slice(i, i + 100));
  const results = await Promise.all(chunks.map((c) => fetcher(c)));
  const rows: T[] = [];
  for (const r of results) {
    if (r.data?.length) rows.push(...r.data);
  }
  return rows;
}

/**
 * 站内全文联合检索（#13）：一次请求同时命中应用（完整公开 DTO，含图标与分类）、开发者主页、社区评测文章与商城权益。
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
    const cacheKey = `unified_search_v2:${safeQ.toLowerCase()}`;

    const full = await getCachedOrFetch(
      cacheKey,
      async () => {
        const admin = adminClient();
        const pattern = `%${safeQ}%`;
        const ql = safeQ.toLowerCase();

        const [appsRes, catsRes, devsRes, postsRes, productsRes] = await Promise.all([
          admin
            .from("apps")
            .select("*")
            .eq("status", "published")
            .not("public_revision_id", "is", null)
            .is("deleted_at", null)
            .range(0, 999),
          admin.from("app_categories").select("id,slug,name,description,sort_order").eq("active", true),
          admin
            .from("developers")
            .select("id,slug,display_name,bio,avatar_url,verified")
            .eq("status", "active")
            .or(`display_name.ilike.${pattern},bio.ilike.${pattern}`)
            .limit(6),
          admin
            .from("posts")
            .select("id,client_id,title,summary")
            .eq("status", "published")
            .or(`title.ilike.${pattern},summary.ilike.${pattern}`)
            .order("created_at", { ascending: false })
            .limit(6),
          admin
            .from("store_products")
            .select("id,title,price_points,status")
            .eq("status", "on_sale")
            .ilike("title", pattern)
            .limit(6),
        ]);

        const appRows = (appsRes.data || []) as Record<string, unknown>[];
        const revIds = appRows.map((a) => String(a.public_revision_id || "")).filter(Boolean);
        const devIds = [...new Set(appRows.map((a) => String(a.developer_id || "")).filter(Boolean))];
        const appIds = appRows.map((a) => String(a.id || "")).filter(Boolean);

        const [revRows, allDevRows, chRows] = await Promise.all([
          queryInChunks<Record<string, unknown>>(revIds, (chunk) => admin.from("app_revisions").select("*").in("id", chunk)),
          queryInChunks<Record<string, unknown>>(devIds, (chunk) =>
            admin.from("developers").select("id,slug,display_name,bio,avatar_url,website_url,verified,status").in("id", chunk).eq("status", "active"),
          ),
          queryInChunks<Record<string, unknown>>(appIds, (chunk) =>
            admin.from("app_channels").select("*").in("app_id", chunk).eq("is_available", true).neq("safety_status", "blocked").order("priority"),
          ),
        ]);

        const revMap = new Map(revRows.map((r) => [String(r.id), r]));
        const devMap = new Map(allDevRows.map((d) => [String(d.id), d]));
        const catMap = new Map((catsRes.data || []).map((c) => [String(c.id), c]));
        const chByApp = new Map<string, Record<string, unknown>[]>();
        for (const ch of chRows) {
          const aid = String(ch.app_id || "");
          if (!aid) continue;
          chByApp.set(aid, [...(chByApp.get(aid) || []), ch]);
        }

        const scoredApps: Array<{ score: number; dto: ReturnType<typeof publicAppDTO> }> = [];
        for (const app of appRows) {
          const devId = String(app.developer_id || "");
          if (!devMap.has(devId)) continue;
          const dto = publicAppDTO(app, revMap.get(String(app.public_revision_id || "")) || null, {
            developer: devMap.get(devId) || null,
            category: catMap.get(String(app.category_id || "")) || null,
            channels: chByApp.get(String(app.id || "")) || [],
            priceCoins: Number((app as { price_coins?: number }).price_coins || 0),
          });
          const nameL = String(dto.name || "").toLowerCase();
          const slugL = String(dto.slug || "").toLowerCase();
          const tagL = String(dto.tagline || "").toLowerCase();
          const descL = String(dto.description || "").toLowerCase();
          const devL = String(dto.developer?.displayName || "").toLowerCase();
          const catL = String(dto.category?.name || "").toLowerCase();
          const featL = Array.isArray(dto.features) ? dto.features.join(" ").toLowerCase() : "";

          let score = 0;
          if (nameL === ql || slugL === ql) score = 100;
          else if (nameL.startsWith(ql) || slugL.startsWith(ql)) score = 80;
          else if (nameL.includes(ql) || slugL.includes(ql)) score = 65;
          else if (tagL.includes(ql)) score = 45;
          else if (devL.includes(ql) || catL.includes(ql)) score = 35;
          else if (featL.includes(ql) || descL.includes(ql)) score = 20;

          if (score > 0) {
            scoredApps.push({ score, dto });
          }
        }

        scoredApps.sort(
          (a, b) =>
            b.score - a.score ||
            (b.dto.featured ? 1 : 0) - (a.dto.featured ? 1 : 0) ||
            Number(b.dto.acquisitionCount || 0) - Number(a.dto.acquisitionCount || 0),
        );
        const apps = scoredApps.slice(0, 20).map((s) => s.dto);

        const developers = (devsRes.data || []).map((d) => ({
          id: String(d.id),
          slug: String(d.slug),
          displayName: String(d.display_name),
          bio: String(d.bio || ""),
          avatarUrl: d.avatar_url ? String(d.avatar_url) : null,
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
      apps: full.apps.slice(0, 8),
      developers: full.developers.slice(0, 2),
      posts: full.posts.slice(0, 3),
      products: full.products.slice(0, 2),
      guestCapped: true,
    };
  });
}
