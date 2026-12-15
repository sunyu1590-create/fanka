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
    const pendingAppIds = (apps || []).filter((a) => a.status === "pending_review" && !a.deleted_at && !a.public_revision_id).map((a) => a.id);
    const pendingRevMap = new Map<string, { name?: string; tagline?: string; icon_url?: string | null }>();
    if (pendingAppIds.length) {
      const { data: pendingRevs } = await admin
        .from("app_revisions")
        .select("app_id,name,tagline,icon_url,revision_number")
        .in("app_id", pendingAppIds)
        .order("revision_number", { ascending: false });
      for (const rev of pendingRevs || []) {
        if (!pendingRevMap.has(rev.app_id)) pendingRevMap.set(rev.app_id, rev);
      }
    }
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
          const pending = app && app.status === "pending_review" && !app.deleted_at ? pendingRevMap.get(app.id) : null;
          if (pending) {
            return {
              appId: l.app_id,
              available: false,
              status: "pending",
              name: pending.name || "应用审核中",
              tagline: pending.tagline || "应用正在审核，通过后将自动在此展示并可获取",
              slug: null,
              iconUrl: pending.icon_url ?? null,
              priceCoins: 0,
            };
          }
          return {
            appId: l.app_id,
            available: false,
            status: "unavailable",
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
          status: "published",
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
