import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { publicAppDTO } from "@/lib/server/apps";
import {
  buildHomeStories,
  getEditorialConfig,
  recordPushOpen,
  recordStoryEvent,
} from "@/lib/server/apps-editorial";

export const dynamic = "force-dynamic";

const IN_CHUNK_SIZE = 100;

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

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ key: string }> },
) {
  return respond(async () => {
    const { key } = await ctx.params;
    const cleanKey = decodeURIComponent(key || "").trim();
    if (!cleanKey) throw new ApiError(400, "缺少专题标识");

    const categorySlug = req.nextUrl.searchParams.get("category") || "";
    const admin = adminClient();
    const [config, catRes, appRes] = await Promise.all([
      getEditorialConfig(admin),
      admin.from("app_categories").select("id,slug,name").eq("active", true).order("sort_order"),
      admin
        .from("apps")
        .select("*")
        .eq("status", "published")
        .not("public_revision_id", "is", null)
        .is("deleted_at", null)
        .limit(500),
    ]);
    dbError(catRes.error);
    dbError(appRes.error);
    const categories = catRes.data || [];
    const rows = appRes.data || [];

    const revIds = rows.map((r) => r.public_revision_id).filter(Boolean);
    const devIds = [...new Set(rows.map((r) => r.developer_id))];
    const appIds = rows.map((r) => r.id);
    // PostgREST GET URL 受 16KB Header 限制，分批查询避免应用数增长后触发静默失败或 UND_ERR_HEADERS_OVERFLOW
    const [revRes, devRes, chRes, linkRes] = await Promise.all([
      queryInChunks(revIds, (chunk) => admin.from("app_revisions").select("*").in("id", chunk)),
      queryInChunks(devIds, (chunk) => admin.from("developers").select("id,slug,display_name,bio,avatar_url,website_url,verified,status").in("id", chunk).eq("status", "active")),
      queryInChunks(appIds, (chunk) => admin.from("app_channels").select("*").in("app_id", chunk).eq("is_available", true).neq("safety_status", "blocked").order("priority")),
      queryInChunks(appIds, (chunk) => admin.from("app_product_links").select("app_id,store_products(price_points,status)").in("app_id", chunk).eq("active", true)),
    ]);
    dbError(revRes.error as Parameters<typeof dbError>[0]);
    dbError(devRes.error as Parameters<typeof dbError>[0]);
    dbError(chRes.error as Parameters<typeof dbError>[0]);
    dbError(linkRes.error as Parameters<typeof dbError>[0]);

    const revMap = new Map((revRes.data || []).map((r) => [r.id, r]));
    const devMap = new Map((devRes.data || []).map((d) => [d.id, d]));
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const chByApp = new Map<string, Record<string, unknown>[]>();
    for (const ch of chRes.data || []) {
      chByApp.set(ch.app_id, [...(chByApp.get(ch.app_id) || []), ch]);
    }
    const minPriceByApp = new Map<string, number>();
    for (const link of linkRes.data || []) {
      const prod = (link as Record<string, unknown>).store_products as { price_points?: number; status?: string } | null;
      if (prod && prod.status === "on_sale") {
        const p = Number(prod.price_points || 0);
        const prev = minPriceByApp.get(link.app_id);
        if (prev === undefined || p < prev) minPriceByApp.set(link.app_id, p);
      }
    }

    const items = rows
      .filter((app) => devMap.has(app.developer_id))
      .map((app) =>
        publicAppDTO(app, revMap.get(app.public_revision_id) || null, {
          developer: devMap.get(app.developer_id) || null,
          category: catMap.get(app.category_id) || null,
          channels: chByApp.get(app.id) || [],
          priceCoins: minPriceByApp.get(app.id) || Number((app as { price_coins?: number }).price_coins || 0),
        }),
      );

    // Allow viewing the story even if temporarily unscheduled when accessed directly by link.
    const storyCfg = config.stories.find((s) => s.key === cleanKey);
    if (!storyCfg) throw new ApiError(404, "未找到该专题");
    const stories = buildHomeStories(
      items as never[],
      { ...config, stories: [{ ...storyCfg, enabled: true, startsAt: null, endsAt: null, maxItems: 20 }] },
      { categorySlug },
    );
    const story = stories[0];
    if (!story) {
      return {
        key: storyCfg.key,
        kicker: storyCfg.kicker,
        title: storyCfg.title,
        subtitle: storyCfg.subtitle,
        coverUrl: storyCfg.coverUrl || null,
        accent: storyCfg.accent,
        itemCount: 0,
        items: [],
      };
    }
    return story;
  });
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ key: string }> },
) {
  return respond(async () => {
    const { key } = await ctx.params;
    const body = await jsonBody(req);
    const event = String(body.event || "");
    const admin = adminClient();
    if (event === "push_open" && typeof body.pushId === "string" && body.pushId.trim()) {
      const ok = await recordPushOpen(admin, body.pushId.trim());
      return { tracked: ok };
    }
    if (event === "click" || event === "acquire") {
      await recordStoryEvent(admin, String(key || "").trim(), event);
      return { tracked: true };
    }
    return { tracked: false };
  });
}
