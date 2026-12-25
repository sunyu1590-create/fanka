import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";
import { scoreFlipAppHeat, type FlipAppHeatOptions } from "@/lib/daily";
import { cardRarityTier } from "@/lib/progression";

type AppRow = {
  id: string;
  slug: string;
  flip_card_id: number | null;
  category_id: number | null;
  public_revision_id: string | null;
  owner_user_id: string | null;
  is_open_source: boolean;
  pricing_type: string;
  price_coins: number | null;
  featured: boolean;
  view_count: number | null;
  acquisition_count: number | null;
  favorite_count: number | null;
  rating_sum: number | null;
  rating_count: number | null;
  created_at: string;
  updated_at: string;
};

type RevisionRow = {
  id: string;
  name: string;
  tagline: string;
  description: string | null;
  icon_url: string | null;
  cover_url: string | null;
  version_name: string | null;
};

export async function loadRankedFlipAppIds(
  userId: string | null,
  opts: FlipAppHeatOptions = {},
): Promise<number[]> {
  try {
    const admin = adminClient();
    const [{ data: apps }, acquiredRes, recentFlipRes] = await Promise.all([
      admin
        .from("apps")
        .select("id,slug,flip_card_id,category_id,public_revision_id,owner_user_id,is_open_source,pricing_type,price_coins,featured,view_count,acquisition_count,favorite_count,rating_sum,rating_count,created_at,updated_at")
        .eq("status", "published")
        .is("deleted_at", null)
        .not("flip_card_id", "is", null)
        .not("public_revision_id", "is", null)
        .limit(200),
      userId
        ? admin.from("app_acquisitions").select("app_id").eq("user_id", userId).limit(500)
        : Promise.resolve({ data: [] as { app_id: string }[] }),
      userId
        ? admin.from("app_flip_opens").select("app_id").eq("user_id", userId).gte("opened_at", new Date(Date.now() - 14 * 86_400_000).toISOString()).limit(500)
        : Promise.resolve({ data: [] as { app_id: string }[] }),
    ]);

    const rows = (apps || []) as unknown as AppRow[];
    if (!rows.length) return [];

    const acquiredSet = new Set(((acquiredRes.data || []) as { app_id: string }[]).map((r) => String(r.app_id)));
    const recentSet = new Set(((recentFlipRes.data || []) as { app_id: string }[]).map((r) => String(r.app_id)));

    const now = Date.now();
    const scored = rows
      .filter((r) => Number.isSafeInteger(Number(r.flip_card_id)) && Number(r.flip_card_id) >= 900_000_000)
      .map((r) => {
        const base = scoreFlipAppHeat({
          id: r.id,
          flipCardId: Number(r.flip_card_id),
          acquisitionCount: Number(r.acquisition_count || 0),
          favoriteCount: Number(r.favorite_count || 0),
          viewCount: Number(r.view_count || 0),
          ratingSum: Number(r.rating_sum || 0),
          ratingCount: Number(r.rating_count || 0),
          featured: Boolean(r.featured),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }, now, opts);
        const penalty = (acquiredSet.has(r.id) ? 0.3 : 1) * (recentSet.has(r.id) ? 0.25 : 1);
        return { flipCardId: Number(r.flip_card_id), score: base * penalty };
      })
      .sort((a, b) => b.score - a.score);

    return scored.map((item) => item.flipCardId);
  } catch (err) {
    console.warn("[flip-apps] loadRankedFlipAppIds skipped:", err instanceof Error ? err.message : err);
    return [];
  }
}

export async function presentFlipAppsByCardIds(
  _db: SupabaseClient,
  flipCardIds: number[],
): Promise<Array<Record<string, unknown>>> {
  if (!flipCardIds.length) return [];
  const admin = adminClient();
  const { data: apps, error } = await admin
    .from("apps")
    .select("id,slug,flip_card_id,category_id,public_revision_id,owner_user_id,is_open_source,pricing_type,price_coins,featured,view_count,acquisition_count,favorite_count,rating_sum,rating_count,created_at,updated_at")
    .eq("status", "published")
    .is("deleted_at", null)
    .in("flip_card_id", flipCardIds);
  if (error || !apps?.length) return [];

  const rows = apps as unknown as AppRow[];
  const revIds = [...new Set(rows.map((r) => r.public_revision_id).filter((id): id is string => Boolean(id)))];
  const catIds = [...new Set(rows.map((r) => r.category_id).filter((id): id is number => typeof id === "number"))];

  const [revRes, catRes] = await Promise.all([
    revIds.length
      ? admin.from("app_revisions").select("id,name,tagline,description,icon_url,cover_url,version_name").in("id", revIds)
      : Promise.resolve({ data: [] as RevisionRow[] }),
    catIds.length
      ? admin.from("app_categories").select("id,name").in("id", catIds)
      : Promise.resolve({ data: [] as { id: number; name: string }[] }),
  ]);

  const revMap = new Map(((revRes.data || []) as RevisionRow[]).map((r) => [String(r.id), r]));
  const catMap = new Map(((catRes.data || []) as { id: number; name: string }[]).map((c) => [Number(c.id), c.name]));

  return rows.map((row) => {
    const rev = row.public_revision_id ? revMap.get(String(row.public_revision_id)) : undefined;
    const categoryName = typeof row.category_id === "number" ? (catMap.get(row.category_id) || "应用") : "应用";
    const ratingCount = Number(row.rating_count || 0);
    const ratingSum = Number(row.rating_sum || 0);
    const ratingAverage = ratingCount > 0 ? ratingSum / ratingCount : 0;
    const coverImage = rev?.cover_url || rev?.icon_url || undefined;
    const name = rev?.name || row.slug;
    return {
      id: Number(row.flip_card_id),
      cloudId: row.id,
      cardKind: "app" as const,
      appSlug: row.slug,
      appIcon: rev?.icon_url || null,
      appTagline: rev?.tagline || "",
      appAcquisitionCount: Number(row.acquisition_count || 0),
      appIsOpenSource: Boolean(row.is_open_source),
      pricingType: row.pricing_type || "free",
      priceCoins: Number(row.price_coins || 0),
      tag: categoryName,
      topics: [],
      title: name,
      body: rev?.tagline || rev?.description || "",
      cover: name.slice(0, 12),
      image: coverImage,
      images: coverImage ? [coverImage] : undefined,
      author: "黑卡应用中心",
      authorId: row.owner_user_id || undefined,
      date: String(row.created_at || "").slice(0, 10),
      channel: "community" as const,
      contentType: "community_post" as const,
      status: "published" as const,
      viewCount: Number(row.view_count || 0),
      likeCount: Number(row.favorite_count || 0),
      ratingAverage,
      ratingCount,
      rarityTier: cardRarityTier(ratingAverage, ratingCount),
    };
  });
}
