import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { publicAppDTO } from "@/lib/server/apps";

export const dynamic = "force-dynamic";

/** 开发者公开主页：仅暴露公开资料与已发布应用，禁止暴露邮箱、审核材料或收益数据。 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return respond(async () => {
    await context(req, false);
    const slug = decodeURIComponent((await params).slug || "").trim();
    if (!slug) throw new ApiError(400, "开发者标识无效");

    const admin = adminClient();
    const { data: dev, error } = await admin
      .from("developers")
      .select("id,slug,display_name,bio,avatar_url,website_url,verified,status,created_at")
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle();
    dbError(error);
    if (!dev) throw new ApiError(404, "开发者主页不存在");

    const { data: apps, error: appsErr } = await admin
      .from("apps")
      .select("*")
      .eq("developer_id", dev.id)
      .eq("status", "published")
      .not("public_revision_id", "is", null)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    dbError(appsErr);

    const revIds = (apps || []).map((a) => a.public_revision_id).filter(Boolean);
    const appIds = (apps || []).map((a) => a.id);
    const [{ data: revs }, { data: chs }, { data: prodLinks }] = await Promise.all([
      revIds.length ? admin.from("app_revisions").select("*").in("id", revIds) : Promise.resolve({ data: [] }),
      appIds.length ? admin.from("app_channels").select("*").in("app_id", appIds).eq("is_available", true).neq("safety_status", "blocked").order("priority") : Promise.resolve({ data: [] }),
      appIds.length ? admin.from("app_product_links").select("app_id,store_products(price_points,status)").in("app_id", appIds).eq("active", true) : Promise.resolve({ data: [] }),
    ]);
    const revMap = new Map((revs || []).map((r) => [r.id, r]));
    const chByApp = new Map<string, Record<string, unknown>[]>();
    for (const c of chs || []) chByApp.set(c.app_id, [...(chByApp.get(c.app_id) || []), c]);
    const minPriceByApp = new Map<string, number>();
    for (const link of prodLinks || []) {
      const prod = (link as Record<string, unknown>).store_products as { price_points?: number; status?: string } | null;
      if (prod && prod.status === "on_sale") {
        const p = Number(prod.price_points || 0);
        const prev = minPriceByApp.get(link.app_id);
        if (prev === undefined || p < prev) minPriceByApp.set(link.app_id, p);
      }
    }

    return {
      developer: {
        id: dev.id,
        slug: dev.slug,
        displayName: dev.display_name,
        bio: dev.bio || "",
        avatarUrl: dev.avatar_url ?? null,
        websiteUrl: dev.website_url ?? null,
        verified: Boolean(dev.verified),
        createdAt: dev.created_at,
      },
      apps: (apps || []).map((a) =>
        publicAppDTO(a, revMap.get(a.public_revision_id) || null, {
          developer: dev,
          channels: chByApp.get(a.id) || [],
          priceCoins: minPriceByApp.get(a.id) ?? 0,
        }),
      ),
    };
  });
}
