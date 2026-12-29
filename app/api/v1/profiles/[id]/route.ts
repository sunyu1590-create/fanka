import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { attachAuthorBadges, libraryFields, presentMany, type LibraryRow } from "@/lib/server/library";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { guestAccessLimits } from "@/lib/server/guest-flip-quota";
import {
  canViewerAccessContent,
  canViewerAccessProfileList,
  isMutualFollow,
  normalizeListVisibility,
} from "@/lib/server/content-visibility";

type Params = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, { params }: Params) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const admin = adminClient();
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "detail");
    }
    const id = (await params).id;
    if (!UUID.test(id)) throw new ApiError(400, "用户编号无效");

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id,nickname,bio,avatar_url,cover_url,cover_meta,show_bookmarks,bookmarks_visibility,likes_visibility,pinned_post_ids,pinned_items")
      .eq("id", id)
      .maybeSingle();
    dbError(profileError);
    if (!profile) throw new ApiError(404, "用户不存在");

    let isAdmin = false;
    if (user?.id) {
      const { data: viewerProf } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
      isAdmin = viewerProf?.role === "admin";
    }
    const isMutual = user?.id ? await isMutualFollow(db, user.id, id) : false;

    const pRow = profile as {
      id: string;
      nickname: string | null;
      bio: string | null;
      avatar_url: string | null;
      cover_url: string | null;
      cover_meta: unknown;
      show_bookmarks: boolean;
      bookmarks_visibility?: string;
      likes_visibility?: string;
      pinned_post_ids?: unknown;
      pinned_items?: unknown;
    };

    const bookmarksVisibility = normalizeListVisibility(pRow.bookmarks_visibility || (pRow.show_bookmarks ? "public" : "private"));
    const likesVisibility = normalizeListVisibility(pRow.likes_visibility || (pRow.show_bookmarks ? "public" : "private"));

    const canSeeBookmarks = canViewerAccessProfileList({ visibility: bookmarksVisibility, ownerId: id, viewerId: user?.id, isAdmin, isMutual });
    const canSeeLikes = canViewerAccessProfileList({ visibility: likesVisibility, ownerId: id, viewerId: user?.id, isAdmin, isMutual });

    const pinnedItems: Array<{ type: "post" | "series" | "app"; id: string }> = Array.isArray(pRow.pinned_items)
      ? (pRow.pinned_items as Array<{ type?: string; id?: string }>)
          .filter((item): item is { type: "post" | "series" | "app"; id: string } =>
            Boolean(item && (item.type === "post" || item.type === "series" || item.type === "app") && typeof item.id === "string"))
          .slice(0, 3)
      : [];
    const pinnedPostIds: string[] = pinnedItems.length
      ? pinnedItems.filter((i) => i.type === "post").map((i) => i.id)
      : (Array.isArray(pRow.pinned_post_ids) ? (pRow.pinned_post_ids as unknown[]).map(String).filter(Boolean).slice(0, 3) : []);
    const pinnedAppIds = new Set(pinnedItems.filter((i) => i.type === "app").map((i) => i.id));
    const pinnedSeriesIds = new Set(pinnedItems.filter((i) => i.type === "series").map((i) => i.id));

    const [details, posts, bookmarks, likes, badges, pubAppsRes, favAppsRes, savedColRes, followerCountRes, followingCountRes] = await Promise.all([
      db.from("profile_attributes").select("attribute,value,is_public").eq("user_id", id).eq("is_public", true),
      admin.from("posts")
        .select(`${libraryFields},visibility,visible_to_user_ids`)
        .eq("author_id", id)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(40),
      canSeeBookmarks
        ? admin.from("bookmarks").select("post_id,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(30)
        : Promise.resolve({ data: [], error: null }),
      canSeeLikes
        ? admin.from("user_interactions").select("post_id,liked_at").eq("user_id", id).eq("liked", true).order("liked_at", { ascending: false, nullsFirst: false }).limit(30)
        : Promise.resolve({ data: [], error: null }),
      db.from("user_badge_awards").select("granted_at,profile_badge_types!inner(id,label,description,color)").eq("user_id", id).is("revoked_at", null).eq("profile_badge_types.active", true).order("granted_at", { ascending: false }),
      admin.from("apps")
        .select("id,slug,public_revision_id,pricing_type,price_coins,acquisition_count,rating_sum,rating_count,is_open_source")
        .eq("owner_user_id", id)
        .eq("status", "published")
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(30),
      canSeeBookmarks
        ? admin.from("app_favorites").select("app_id,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(30)
        : Promise.resolve({ data: [], error: null }),
      canSeeBookmarks
        ? admin.from("collection_follows").select("series_id,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(30)
        : Promise.resolve({ data: [], error: null }),
      admin.from("creator_follows").select("follower_id", { count: "exact", head: true }).eq("creator_id", id),
      admin.from("creator_follows").select("creator_id", { count: "exact", head: true }).eq("follower_id", id),
    ]);
    dbError(details.error); dbError(posts.error); dbError(bookmarks.error); dbError(badges.error); dbError(likes.error); dbError(followerCountRes.error); dbError(followingCountRes.error);

    const visiblePublished = ((posts.data || []) as unknown as Array<LibraryRow & { visibility?: string; visible_to_user_ids?: string[] }>)
      .filter((row) => canViewerAccessContent({
        visibility: row.visibility,
        visibleToUserIds: row.visible_to_user_ids,
        authorId: id,
        viewerId: user?.id,
        isAdmin,
        isMutual,
      }));

    // 补全未落入最新 40 篇的已固定且当前访客有权查看的作品
    const publishedIdSet = new Set(visiblePublished.map((row) => String(row.id)));
    const missingPinnedIds = pinnedPostIds.filter((pid) => !publishedIdSet.has(pid));
    if (missingPinnedIds.length) {
      const { data: extraPinned } = await admin
        .from("posts")
        .select(`${libraryFields},visibility,visible_to_user_ids`)
        .eq("author_id", id)
        .eq("status", "published")
        .in("id", missingPinnedIds);
      for (const row of ((extraPinned || []) as unknown as Array<LibraryRow & { visibility?: string; visible_to_user_ids?: string[] }>)) {
        if (canViewerAccessContent({ visibility: row.visibility, visibleToUserIds: row.visible_to_user_ids, authorId: id, viewerId: user?.id, isAdmin, isMutual })) {
          visiblePublished.push(row);
        }
      }
    }

    const bookmarkIds = (bookmarks.data || []).map((row) => row.post_id);
    const likeIds = (likes.data || []).map((row) => row.post_id);
    const favAppIds = ((favAppsRes.data || []) as { app_id: string }[]).map((r) => r.app_id);
    const savedColIds = ((savedColRes.data || []) as { series_id: string }[]).map((r) => r.series_id);

    const [savedPosts, likedPosts, favAppRowsRes, savedColRowsRes] = await Promise.all([
      bookmarkIds.length
        ? admin.from("posts").select(libraryFields).in("id", bookmarkIds).eq("status", "published").eq("visibility", "public")
        : Promise.resolve({ data: [], error: null }),
      likeIds.length
        ? admin.from("posts").select(libraryFields).in("id", likeIds).eq("status", "published").eq("visibility", "public")
        : Promise.resolve({ data: [], error: null }),
      favAppIds.length
        ? admin.from("apps").select("id,slug,public_revision_id,pricing_type,price_coins,acquisition_count,rating_sum,rating_count,is_open_source").in("id", favAppIds).eq("status", "published").is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      savedColIds.length
        ? admin.from("post_series").select("id,title,description,cover_url,kind,status").in("id", savedColIds).eq("review_status", "approved").eq("visibility", "public")
        : Promise.resolve({ data: [] }),
    ]);
    dbError(savedPosts.error); dbError(likedPosts.error);

    const saved = (savedPosts.data || []) as unknown as LibraryRow[];
    const liked = (likedPosts.data || []) as unknown as LibraryRow[];
    const [publishedItemsRaw, savedItems, likedItems] = await Promise.all([
      attachAuthorBadges(db, await presentMany(db, visiblePublished)),
      attachAuthorBadges(db, await presentMany(db, saved)),
      attachAuthorBadges(db, await presentMany(db, liked)),
    ]);

    const pinnedRank = new Map(pinnedPostIds.map((pid, idx) => [pid, idx]));
    const publishedItems = [...publishedItemsRaw]
      .map((item) => ({ ...item, pinned: pinnedRank.has(String(item.cloudId || item.id)) }))
      .sort((a, b) => {
        const ra = pinnedRank.get(String(a.cloudId || a.id));
        const rb = pinnedRank.get(String(b.cloudId || b.id));
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return 0;
      });

    // Hydrate app revisions for publishedApps & favoriteApps
    type SimpleAppRow = {
      id: string; slug: string; public_revision_id: string | null; pricing_type: string;
      price_coins: number | null; acquisition_count: number | null; rating_sum: number | null;
      rating_count: number | null; is_open_source: boolean;
    };
    const pubAppRows = (pubAppsRes.data || []) as unknown as SimpleAppRow[];
    const favAppRows = (favAppRowsRes.data || []) as unknown as SimpleAppRow[];
    const allRevIds = [...new Set([...pubAppRows, ...favAppRows].map((a) => a.public_revision_id).filter((x): x is string => Boolean(x)))];
    const revMap = new Map<string, { name: string; tagline: string; icon_url: string | null; cover_url: string | null }>();
    if (allRevIds.length) {
      const { data: revs } = await admin.from("app_revisions").select("id,name,tagline,icon_url,cover_url").in("id", allRevIds);
      for (const r of (revs || []) as Array<{ id: string; name: string; tagline: string; icon_url: string | null; cover_url: string | null }>) {
        revMap.set(r.id, r);
      }
    }
    const formatApp = (a: SimpleAppRow) => {
      const rev = a.public_revision_id ? revMap.get(a.public_revision_id) : undefined;
      const rc = Number(a.rating_count || 0);
      return {
        id: a.id,
        slug: a.slug,
        name: rev?.name || a.slug,
        tagline: rev?.tagline || "",
        iconUrl: rev?.icon_url || null,
        coverUrl: rev?.cover_url || null,
        pricingType: a.pricing_type || "free",
        priceCoins: Number(a.price_coins || 0),
        acquisitionCount: Number(a.acquisition_count || 0),
        ratingAverage: rc > 0 ? Number((Number(a.rating_sum || 0) / rc).toFixed(1)) : 0,
        isOpenSource: Boolean(a.is_open_source),
        pinned: pinnedAppIds.has(a.id),
      };
    };
    const publishedApps = pubAppRows.map(formatApp).sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const favMap = new Map(favAppRows.map((a) => [a.id, formatApp(a)]));
    const favoriteApps = favAppIds.flatMap((aid) => favMap.has(aid) ? [favMap.get(aid)!] : []);

    const byId = new Map(savedItems.map((item) => [item.cloudId, item]));
    const orderedBookmarks = bookmarkIds.flatMap((postId) => byId.has(postId) ? [byId.get(postId)!] : []);
    const likedById = new Map(likedItems.map((item) => [item.cloudId, item]));
    const likedAt = new Map((likes.data || []).map((row) => [row.post_id, row.liked_at || null]));
    const orderedLikes = likeIds.flatMap((postId) => likedById.has(postId)
      ? [{ ...likedById.get(postId)!, likedAt: likedAt.get(postId) || null }]
      : []);

    const savedCollections = ((savedColRowsRes.data || []) as Array<{ id: string; title: string; description: string; cover_url: string | null; kind: string; status: string }>)
      .map((c) => ({ id: c.id, title: c.title, description: c.description || "", coverUrl: c.cover_url, kind: c.kind, status: c.status }));

    const guestPostCap = guestAccessLimits.profilePosts;
    return {
      profile: {
        ...pRow,
        bookmarks_visibility: bookmarksVisibility,
        likes_visibility: likesVisibility,
      },
      pinnedPostIds,
      pinnedItems,
      pinnedSeriesIds: [...pinnedSeriesIds],
      bookmarksVisibility,
      likesVisibility,
      canSeeBookmarks,
      canSeeLikes,
      badges: (badges.data || []).map((row) => ({ ...row.profile_badge_types, awardedAt: row.granted_at })),
      followerCount: Number(followerCountRes.count || 0),
      followingCount: Number(followingCountRes.count || 0),
      details: details.data || [],
      posts: user ? publishedItems : publishedItems.slice(0, guestPostCap),
      postsTotal: publishedItems.length,
      guestCapped: !user && publishedItems.length > guestPostCap,
      bookmarks: canSeeBookmarks ? orderedBookmarks : [],
      likes: canSeeLikes ? orderedLikes : [],
      publishedApps: user ? publishedApps : publishedApps.slice(0, 6),
      favoriteApps: canSeeBookmarks ? favoriteApps : [],
      savedCollections: canSeeBookmarks ? savedCollections : [],
    };
  });
}
