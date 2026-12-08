import { NextRequest } from "next/server";
import { context, dbError, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

/** 查询某篇精选/帖子关联的应用卡片列表；应用下架时保留关联并返回 unavailable 占位。 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    await context(req, false);
    const postId = uuid(req.nextUrl.searchParams.get("postId"), "内容 ID");
    const admin = adminClient();

    const { data: links, error } = await admin
      .from("post_app_links")
      .select("app_id,sort_order")
      .eq("post_id", postId)
      .order("sort_order", { ascending: true });
    dbError(error);
    if (!links?.length) return { items: [] };

    const appIds = links.map((l) => l.app_id);
    const [{ data: apps }, { data: prodLinks }] = await Promise.all([
      admin.from("apps").select("id,slug,status,pricing_type,public_revision_id,deleted_at").in("id", appIds),
      admin.from("app_product_links").select("app_id,store_products(price_points,status)").in("app_id", appIds).eq("active", true),
    ]);

    const revIds = (apps || []).map((a) => a.public_revision_id).filter(Boolean);
    const { data: revs } = revIds.length
      ? await admin.from("app_revisions").select("id,name,tagline,icon_url").in("id", revIds)
      : { data: [] };

    const appMap = new Map((apps || []).map((a) => [a.id, a]));
    const revMap = new Map((revs || []).map((r) => [r.id, r]));
    const priceMap = new Map<string, number>();
    for (const pl of prodLinks || []) {
      const prod = (pl as Record<string, unknown>).store_products as { price_points?: number; status?: string } | null;
      if (prod && prod.status === "on_sale") {
        const p = Number(prod.price_points || 0);
        const prev = priceMap.get(pl.app_id);
        if (prev === undefined || p < prev) priceMap.set(pl.app_id, p);
      }
    }

    return {
      items: links.map((l) => {
        const app = appMap.get(l.app_id);
        const available = Boolean(app && app.status === "published" && !app.deleted_at && app.public_revision_id);
        const rev = available && app?.public_revision_id ? revMap.get(app.public_revision_id) : null;
        if (!available || !app) {
          return {
            appId: l.app_id,
            available: false,
            name: "该应用已下架或暂不可获取",
            tagline: "原精选内容保留阅读，关联应用当前不可用",
            slug: null,
            iconUrl: null,
            priceCoins: 0,
          };
        }
        return {
          appId: app.id,
          available: true,
          slug: app.slug,
          name: rev?.name || app.slug,
          tagline: rev?.tagline || "",
          iconUrl: rev?.icon_url ?? null,
          pricingType: app.pricing_type,
          priceCoins: priceMap.get(app.id) ?? 0,
        };
      }),
    };
  });
}
