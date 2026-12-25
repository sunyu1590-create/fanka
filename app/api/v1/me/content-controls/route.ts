import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  MAX_PINNED_ITEMS,
  normalizeListVisibility,
  normalizeVisibility,
} from "@/lib/server/content-visibility";

export const dynamic = "force-dynamic";

export type PinnedItemRef = { type: "post" | "series" | "app"; id: string };

function sanitizePinnedItems(raw: unknown): PinnedItemRef[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PinnedItemRef[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { type?: unknown; id?: unknown };
    const type = obj.type === "series" || obj.type === "app" ? obj.type : obj.type === "post" ? "post" : null;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    if (!type || !/^[0-9a-f-]{36}$/i.test(id)) continue;
    const key = `${type}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ type, id });
    if (out.length >= MAX_PINNED_ITEMS) break;
  }
  return out;
}

async function hydrateAppCards(appRows: Array<{
  id: string;
  slug: string;
  public_revision_id: string | null;
  status: string;
  pricing_type: string;
  price_coins: number | null;
  acquisition_count: number | null;
  rating_sum: number | null;
  rating_count: number | null;
  is_open_source: boolean;
}>) {
  if (!appRows.length) return [];
  const admin = adminClient();
  const revIds = [...new Set(appRows.map((a) => a.public_revision_id).filter((x): x is string => Boolean(x)))];
  let revMap = new Map<string, { name: string; tagline: string; icon_url: string | null; cover_url: string | null; version_name: string | null }>();
  if (revIds.length) {
    const { data: revs } = await admin
      .from("app_revisions")
      .select("id,name,tagline,icon_url,cover_url,version_name")
      .in("id", revIds);
    revMap = new Map(((revs || []) as Array<{ id: string; name: string; tagline: string; icon_url: string | null; cover_url: string | null; version_name: string | null }>).map((r) => [r.id, r]));
  }
  // 兜底：若草稿/待审应用暂无 public_revision_id，取最新修订
  const missingAppIds = appRows.filter((a) => !a.public_revision_id).map((a) => a.id);
  const latestByApp = new Map<string, { name: string; tagline: string; icon_url: string | null; cover_url: string | null; version_name: string | null }>();
  if (missingAppIds.length) {
    const { data: latestRevs } = await admin
      .from("app_revisions")
      .select("app_id,name,tagline,icon_url,cover_url,version_name,created_at")
      .in("app_id", missingAppIds)
      .order("created_at", { ascending: false });
    for (const r of (latestRevs || []) as Array<{ app_id: string; name: string; tagline: string; icon_url: string | null; cover_url: string | null; version_name: string | null }>) {
      if (!latestByApp.has(r.app_id)) latestByApp.set(r.app_id, r);
    }
  }
  return appRows.map((a) => {
    const rev = (a.public_revision_id ? revMap.get(a.public_revision_id) : undefined) || latestByApp.get(a.id);
    const rc = Number(a.rating_count || 0);
    return {
      id: a.id,
      slug: a.slug,
      name: rev?.name || a.slug,
      tagline: rev?.tagline || "",
      iconUrl: rev?.icon_url || null,
      coverUrl: rev?.cover_url || null,
      versionName: rev?.version_name || null,
      status: a.status,
      pricingType: a.pricing_type || "free",
      priceCoins: Number(a.price_coins || 0),
      isOpenSource: Boolean(a.is_open_source),
      acquisitionCount: Number(a.acquisition_count || 0),
      ratingAverage: rc > 0 ? Number((Number(a.rating_sum || 0) / rc).toFixed(1)) : 0,
      ratingCount: rc,
    };
  });
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const admin = adminClient();

    const [profileRes, pubAppsRes, favAppsRes, savedColRes] = await Promise.all([
      db.from("profiles").select("pinned_items,pinned_post_ids,show_bookmarks,bookmarks_visibility,likes_visibility").eq("id", user!.id).single(),
      admin.from("apps")
        .select("id,slug,public_revision_id,status,pricing_type,price_coins,acquisition_count,rating_sum,rating_count,is_open_source")
        .eq("owner_user_id", user!.id)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(60),
      admin.from("app_favorites")
        .select("app_id,created_at")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(60),
      db.from("collection_follows")
        .select("series_id,created_at")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(60),
    ]);
    dbError(profileRes.error);

    const favAppIds = ((favAppsRes.data || []) as { app_id: string }[]).map((r) => r.app_id);
    const favAppRowsRes = favAppIds.length
      ? await admin.from("apps")
          .select("id,slug,public_revision_id,status,pricing_type,price_coins,acquisition_count,rating_sum,rating_count,is_open_source")
          .in("id", favAppIds)
          .eq("status", "published")
          .is("deleted_at", null)
      : { data: [] };

    const savedColIds = ((savedColRes.data || []) as { series_id: string }[]).map((r) => r.series_id);
    const savedColRowsRes = savedColIds.length
      ? await db.from("post_series")
          .select("id,title,description,cover_url,kind,status,creator_id,updated_at")
          .in("id", savedColIds)
          .eq("review_status", "approved")
      : { data: [] };

    const savedColRows = (savedColRowsRes.data || []) as Array<{ id: string; title: string; description: string; cover_url: string | null; kind: string; status: string; creator_id: string; updated_at: string }>;
    const countMap = new Map<string, number>();
    if (savedColRows.length) {
      const { data: chapterRows } = await db.from("posts").select("series_id").in("series_id", savedColRows.map((c) => c.id)).eq("status", "published");
      for (const ch of (chapterRows || []) as { series_id: string }[]) {
        countMap.set(ch.series_id, (countMap.get(ch.series_id) || 0) + 1);
      }
    }

    const [publishedApps, favoriteAppsRaw] = await Promise.all([
      hydrateAppCards((pubAppsRes.data || []) as never[]),
      hydrateAppCards((favAppRowsRes.data || []) as never[]),
    ]);
    const favById = new Map(favoriteAppsRaw.map((a) => [a.id, a]));
    const favoriteApps = favAppIds.flatMap((id) => favById.has(id) ? [favById.get(id)!] : []);

    const pinnedItems = sanitizePinnedItems((profileRes.data as { pinned_items?: unknown })?.pinned_items);
    const pData = profileRes.data as { show_bookmarks?: boolean; bookmarks_visibility?: string; likes_visibility?: string };

    return {
      pinnedItems,
      maxPinned: MAX_PINNED_ITEMS,
      bookmarksVisibility: normalizeListVisibility(pData?.bookmarks_visibility || (pData?.show_bookmarks ? "public" : "private")),
      likesVisibility: normalizeListVisibility(pData?.likes_visibility || (pData?.show_bookmarks ? "public" : "private")),
      publishedApps,
      favoriteApps,
      savedCollections: savedColRows.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description || "",
        coverUrl: c.cover_url,
        kind: c.kind,
        status: c.status,
        creatorId: c.creator_id,
        publishedCount: countMap.get(c.id) || 0,
      })),
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const admin = adminClient();
    const body = await jsonBody(req);
    const action = String(body.action || "");

    if (action === "pin" || action === "unpin" || action === "reorder_pins") {
      const { data: prof, error: profErr } = await db
        .from("profiles")
        .select("pinned_items")
        .eq("id", user!.id)
        .single();
      dbError(profErr);
      let items = sanitizePinnedItems((prof as { pinned_items?: unknown })?.pinned_items);

      if (action === "reorder_pins") {
        items = sanitizePinnedItems(body.items);
      } else {
        const type = body.itemType === "series" || body.itemType === "app" ? body.itemType : body.itemType === "post" ? "post" : null;
        if (!type) throw new ApiError(400, "置顶类型无效");
        const itemId = uuid(body.itemId, "内容编号");

        if (action === "unpin") {
          items = items.filter((item) => !(item.type === type && item.id === itemId));
        } else {
          // 归属权校验
          if (type === "post") {
            const { data: row } = await admin.from("posts").select("id").eq("id", itemId).eq("author_id", user!.id).maybeSingle();
            if (!row) throw new ApiError(403, "只能置顶自己的作品");
          } else if (type === "series") {
            const { data: row } = await admin.from("post_series").select("id").eq("id", itemId).eq("creator_id", user!.id).maybeSingle();
            if (!row) throw new ApiError(403, "只能置顶自己的合集");
          } else {
            const { data: row } = await admin.from("apps").select("id").eq("id", itemId).eq("owner_user_id", user!.id).is("deleted_at", null).maybeSingle();
            if (!row) throw new ApiError(403, "只能置顶自己发布的应用");
          }
          const exists = items.some((i) => i.type === type && i.id === itemId);
          if (!exists) {
            if (items.length >= MAX_PINNED_ITEMS) {
              throw new ApiError(400, `最多只能置顶 ${MAX_PINNED_ITEMS} 项内容，请先取消一项`);
            }
            items = [{ type, id: itemId }, ...items];
          }
        }
      }

      const pinnedPostIds = items.filter((i) => i.type === "post").map((i) => i.id);
      const { error: updErr } = await admin
        .from("profiles")
        .update({ pinned_items: items, pinned_post_ids: pinnedPostIds })
        .eq("id", user!.id);
      dbError(updErr);
      return { pinnedItems: items, maxPinned: MAX_PINNED_ITEMS };
    }

    if (action === "visibility") {
      const targetType = body.itemType === "series" ? "series" : body.itemType === "post" ? "post" : null;
      if (!targetType) throw new ApiError(400, "内容类型无效");
      const itemId = uuid(body.itemId, "内容编号");
      const visibility = normalizeVisibility(body.visibility);
      const rawUsers = Array.isArray(body.visibleToUserIds) ? body.visibleToUserIds : [];
      const visibleToUserIds = visibility === "custom"
        ? [...new Set(rawUsers.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100)
        : [];
      if (visibility === "custom" && visibleToUserIds.length === 0) {
        throw new ApiError(400, "选择「指定部分人可见」时请至少勾选 1 位好友");
      }

      const table = targetType === "series" ? "post_series" : "posts";
      const ownerCol = targetType === "series" ? "creator_id" : "author_id";
      const { data: updated, error: updErr } = await admin
        .from(table)
        .update({ visibility, visible_to_user_ids: visibleToUserIds })
        .eq("id", itemId)
        .eq(ownerCol, user!.id)
        .select("id,visibility,visible_to_user_ids")
        .maybeSingle();
      dbError(updErr);
      if (!updated) throw new ApiError(404, "内容不存在或无权修改");
      return {
        itemType: targetType,
        itemId,
        visibility: updated.visibility,
        visibleToUserIds: updated.visible_to_user_ids || [],
      };
    }

    if (action === "profile_privacy") {
      const patch: Record<string, unknown> = {};
      if (body.bookmarksVisibility !== undefined) {
        patch.bookmarks_visibility = normalizeListVisibility(body.bookmarksVisibility);
        patch.show_bookmarks = patch.bookmarks_visibility !== "private";
      }
      if (body.likesVisibility !== undefined) {
        patch.likes_visibility = normalizeListVisibility(body.likesVisibility);
      }
      if (!Object.keys(patch).length) throw new ApiError(400, "没有可更新的隐私设置");
      const { error } = await db.from("profiles").update(patch).eq("id", user!.id);
      dbError(error);
      return { saved: true, ...patch };
    }

    throw new ApiError(400, "不支持的操作");
  });
}
