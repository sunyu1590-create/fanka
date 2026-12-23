import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { signPostMedia } from "@/lib/server/media";
import { buildHlsUrl } from "@/lib/server/hls-token";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { guestAccessLimits } from "@/lib/server/guest-flip-quota";

export const dynamic = "force-dynamic";

export type VideoLinkedApp = {
  slug: string;
  name: string;
  iconUrl: string | null;
  tagline?: string;
  pricingType?: string;
};

export type VideoFeedItem = {
  id: string;
  clientId?: number | null;
  title: string;
  body: string;
  category: string;
  videoUrl: string;
  hlsUrl?: string | null;
  posterUrl: string | null;
  isVideoOnly: boolean;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  liked?: boolean;
  saved?: boolean;
  followingAuthor?: boolean;
  topics: string[];
  createdAt: string;
  seriesId?: string | null;
  seriesTitle?: string | null;
  linkedApp?: VideoLinkedApp | null;
  linkedApps?: VideoLinkedApp[];
};

type PostRow = {
  id: string;
  client_id: number | null;
  author_id: string | null;
  title: string | null;
  body: string | null;
  image_url: string | null;
  series_id?: string | null;
  created_at: string;
  post_series?: { title?: string } | { title?: string }[] | null;
  interest_tags?: { name?: string } | { name?: string }[] | null;
  profiles?: { nickname?: string; avatar_url?: string | null } | { nickname?: string; avatar_url?: string | null }[] | null;
  post_like_stats?: { like_count?: number } | { like_count?: number }[] | null;
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "feed");
    }
    const requestedLimit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 15));
    const limit = user ? requestedLimit : Math.min(requestedLimit, guestAccessLimits.videoFeed);
    const startId = (req.nextUrl.searchParams.get("startId") || "").trim();
    const admin = adminClient();

    // 查询包含 mp4/webm 的已发布帖子媒体
    const { data: mediaRows, error: mediaErr } = await admin
      .from("post_media")
      .select("post_id,storage_path,thumbnail_path,sort_order,hls_manifest_path,hls_status")
      .or("storage_path.ilike.%.mp4,storage_path.ilike.%.webm")
      .order("sort_order", { ascending: true })
      .limit(200);

    if (mediaErr) {
      console.warn("[video-feed] media query failed:", mediaErr.message);
      return { items: [] as VideoFeedItem[], viewerId: user?.id || null };
    }

    const videoByPost = new Map<string, { path: string; posterPath: string | null; hlsManifestPath: string | null; hlsStatus: string }>();
    for (const m of mediaRows || []) {
      const pid = String(m.post_id || "");
      if (!pid || videoByPost.has(pid)) continue;
      videoByPost.set(pid, {
        path: String(m.storage_path),
        posterPath: m.thumbnail_path ? String(m.thumbnail_path) : null,
        hlsManifestPath: m.hls_manifest_path ? String(m.hls_manifest_path) : null,
        hlsStatus: String(m.hls_status || "none"),
      });
    }

    const postIds = Array.from(videoByPost.keys());
    if (!postIds.length) {
      return { items: [] as VideoFeedItem[], viewerId: user?.id || null };
    }

    // 检查这些帖子是否还有图片（区分「纯视频模式」与「图文混发」）
    const { data: imgRows } = await admin
      .from("post_media")
      .select("post_id,storage_path")
      .in("post_id", postIds)
      .not("storage_path", "ilike", "%.mp4")
      .not("storage_path", "ilike", "%.webm");
    const hasImages = new Set<string>((imgRows || []).map((r) => String(r.post_id)));

    const { data: posts, error: postsErr } = await admin
      .from("posts")
      .select(
        "id,client_id,author_id,title,body,image_url,series_id,created_at,post_series(title),interest_tags!posts_tag_id_fkey(name),profiles!posts_author_id_fkey(nickname,avatar_url),post_like_stats(like_count)",
      )
      .in("id", postIds)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (postsErr) {
      console.warn("[video-feed] posts query failed:", postsErr.message);
      return { items: [] as VideoFeedItem[], viewerId: user?.id || null };
    }

    const validPosts = (posts || []) as unknown as PostRow[];
    const loadedIds = validPosts.map((p) => String(p.id));
    const authorIds = [...new Set(validPosts.map((p) => String(p.author_id || "")).filter(Boolean))];
    const posterPaths = [...new Set(loadedIds.map((pid) => videoByPost.get(pid)?.posterPath).filter((p): p is string => Boolean(p)))];
    const videoPaths = [...new Set(loadedIds.map((pid) => videoByPost.get(pid)?.path).filter((p): p is string => Boolean(p)))];

    const [topicRes, linkRes, commentRes, bookmarkRes, mediaSignRes, myLikeRes, mySaveRes, myFollowRes] = await Promise.all([
      loadedIds.length
        ? admin.from("post_topics").select("post_id,interest_tags!post_topics_topic_id_fkey(name)").in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("post_app_links").select("post_id,sort_order,apps(id,slug,status,pricing_type,public_revision_id)").in("post_id", loadedIds).order("sort_order", { ascending: true }).limit(80)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("comments").select("post_id").in("post_id", loadedIds).eq("status", "visible").is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("bookmarks").select("post_id").in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      (posterPaths.length || videoPaths.length)
        ? signPostMedia(admin, [...posterPaths, ...videoPaths], 604800)
        : Promise.resolve({ data: [], error: null }),
      user && loadedIds.length
        ? admin.from("user_interactions").select("post_id").eq("user_id", user.id).eq("liked", true).in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      user && loadedIds.length
        ? admin.from("bookmarks").select("post_id").eq("user_id", user.id).in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      user && authorIds.length
        ? admin.from("creator_follows").select("creator_id").eq("follower_id", user.id).in("creator_id", authorIds)
        : Promise.resolve({ data: [] }),
    ]);

    const signedUrlMap = new Map<string, string>();
    for (const item of mediaSignRes.data || []) {
      if (item.path && item.signedUrl) signedUrlMap.set(item.path, item.signedUrl);
    }
    const likedSet = new Set<string>(((myLikeRes.data || []) as Array<{ post_id: string }>).map((r) => String(r.post_id)));
    const savedSet = new Set<string>(((mySaveRes.data || []) as Array<{ post_id: string }>).map((r) => String(r.post_id)));
    const followingSet = new Set<string>(((myFollowRes.data || []) as Array<{ creator_id: string }>).map((r) => String(r.creator_id)));

    const topicsMap = new Map<string, string[]>();
    for (const row of (topicRes.data || []) as Array<{ post_id: string; interest_tags?: { name?: string } | { name?: string }[] | null }>) {
      const tObj = Array.isArray(row.interest_tags) ? row.interest_tags[0] : row.interest_tags;
      if (!tObj?.name) continue;
      const list = topicsMap.get(row.post_id) || [];
      if (list.length < 4) list.push(tObj.name);
      topicsMap.set(row.post_id, list);
    }

    type LinkedAppRef = {
      id?: string;
      slug?: string;
      status?: string;
      pricing_type?: string;
      public_revision_id?: string | null;
    };
    type LinkedRow = {
      post_id: string;
      apps?: LinkedAppRef | LinkedAppRef[] | null;
    };
    const linkRows = (linkRes.data || []) as LinkedRow[];
    const revIds = [...new Set(linkRows.map((row) => {
      const a = Array.isArray(row.apps) ? row.apps[0] : row.apps;
      return a?.public_revision_id || null;
    }).filter((id): id is string => Boolean(id)))];
    const revMap = new Map<string, { name?: string; tagline?: string; icon_url?: string | null }>();
    if (revIds.length) {
      const { data: revs } = await admin.from("app_revisions").select("id,name,tagline,icon_url").in("id", revIds);
      for (const r of revs || []) revMap.set(String(r.id), r);
    }

    const appsMap = new Map<string, VideoLinkedApp[]>();
    for (const row of linkRows) {
      const aObj = Array.isArray(row.apps) ? row.apps[0] : row.apps;
      if (!aObj?.slug) continue;
      const rev = aObj.public_revision_id ? revMap.get(String(aObj.public_revision_id)) : null;
      const name = rev?.name || aObj.slug;
      const iconUrl = rev?.icon_url ?? null;
      const list = appsMap.get(row.post_id) || [];
      if (!list.some((item) => item.slug === aObj.slug)) {
        list.push({
          slug: aObj.slug,
          name,
          iconUrl,
          tagline: rev?.tagline || "",
          pricingType: aObj.pricing_type || undefined,
        });
      }
      appsMap.set(row.post_id, list);
    }

    const commentCounts = new Map<string, number>();
    for (const row of (commentRes.data || []) as Array<{ post_id: string }>) {
      commentCounts.set(row.post_id, (commentCounts.get(row.post_id) || 0) + 1);
    }

    const bookmarkCounts = new Map<string, number>();
    for (const row of (bookmarkRes.data || []) as Array<{ post_id: string }>) {
      bookmarkCounts.set(row.post_id, (bookmarkCounts.get(row.post_id) || 0) + 1);
    }

    let items: VideoFeedItem[] = validPosts.map((p) => {
      const pid = String(p.id);
      const vid = videoByPost.get(pid)!;
      const prof = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
      const tag = Array.isArray(p.interest_tags) ? p.interest_tags[0] : p.interest_tags;
      const stats = Array.isArray(p.post_like_stats) ? p.post_like_stats[0] : p.post_like_stats;
      const posterUrl = vid.posterPath
        ? (signedUrlMap.get(vid.posterPath) || `/api/v1/media?path=${encodeURIComponent(vid.posterPath)}&redirect=1`)
        : (typeof p.image_url === "string" && p.image_url ? p.image_url : null);
      const videoUrl = signedUrlMap.get(vid.path) || `/api/v1/media?path=${encodeURIComponent(vid.path)}&redirect=1`;
      const hlsUrl = vid.hlsStatus === "ready" && vid.hlsManifestPath ? buildHlsUrl(vid.hlsManifestPath) : null;
      const linkedApps = appsMap.get(pid) || [];
      const series = Array.isArray(p.post_series) ? p.post_series[0] : p.post_series;
      const authorId = String(p.author_id || "");
      return {
        id: pid,
        clientId: p.client_id ?? null,
        title: String(p.title || ""),
        body: String(p.body || ""),
        category: String(tag?.name || ""),
        videoUrl,
        hlsUrl,
        posterUrl,
        isVideoOnly: !hasImages.has(pid) && !p.image_url,
        authorId,
        authorName: prof?.nickname || "黑卡创作者",
        authorAvatar: prof?.avatar_url || null,
        likeCount: Number(stats?.like_count || 0),
        commentCount: commentCounts.get(pid) || 0,
        bookmarkCount: bookmarkCounts.get(pid) || 0,
        liked: likedSet.has(pid),
        saved: savedSet.has(pid),
        followingAuthor: Boolean(authorId && followingSet.has(authorId)),
        topics: topicsMap.get(pid) || [],
        createdAt: String(p.created_at || ""),
        seriesId: p.series_id || null,
        seriesTitle: series?.title || null,
        linkedApp: linkedApps[0] || null,
        linkedApps,
      };
    });

    if (startId) {
      const idx = items.findIndex((i) => i.id === startId || (i.clientId != null && String(i.clientId) === startId));
      if (idx > 0) {
        items = [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
      }
    }

    return {
      items: items.slice(0, limit),
      viewerId: user?.id || null,
      guestCapped: !user,
      guestLimit: user ? null : guestAccessLimits.videoFeed,
    };
  });
}
