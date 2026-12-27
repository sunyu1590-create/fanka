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
  itemKind?: "video" | "article";
  clientId?: number | null;
  title: string;
  body: string;
  category: string;
  videoUrl: string;
  hlsUrl?: string | null;
  hlsStatus?: string;
  posterUrl: string | null;
  images?: string[];
  bgmUrl?: string | null;
  bgmTitle?: string | null;
  bgmDurationSec?: number | null;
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
  bgm_path?: string | null;
  bgm_title?: string | null;
  bgm_duration_sec?: number | null;
  bgm_disabled?: boolean | null;
  created_at: string;
  post_series?: { title?: string } | { title?: string }[] | null;
  interest_tags?: { name?: string } | { name?: string }[] | null;
  profiles?: { nickname?: string; avatar_url?: string | null } | { nickname?: string; avatar_url?: string | null }[] | null;
  post_like_stats?: { like_count?: number } | { like_count?: number }[] | null;
};

function interleaveByRatio<T>(videos: T[], articles: T[], videoRatioPct: number, limit: number): T[] {
  const ratio = Math.max(0, Math.min(100, videoRatioPct));
  if (ratio >= 100 || !articles.length) return videos.slice(0, limit);
  if (ratio <= 0 || !videos.length) return articles.slice(0, limit);
  const out: T[] = [];
  let vi = 0;
  let ai = 0;
  while (out.length < limit && (vi < videos.length || ai < articles.length)) {
    const currentVideoShare = out.length === 0 ? 0 : (vi / Math.max(1, vi + ai)) * 100;
    if (vi < videos.length && (currentVideoShare <= ratio || ai >= articles.length)) {
      out.push(videos[vi++]);
    } else if (ai < articles.length) {
      out.push(articles[ai++]);
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "feed");
    }
    const requestedLimit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 18));
    const limit = user ? requestedLimit : Math.min(requestedLimit, guestAccessLimits.videoFeed);
    const startId = (req.nextUrl.searchParams.get("startId") || "").trim();
    const rawMode = (req.nextUrl.searchParams.get("mode") || "video").trim();
    const mode: "video" | "article" | "mixed" = rawMode === "article" ? "article" : rawMode === "mixed" ? "mixed" : "video";
    const videoRatioRaw = Number(req.nextUrl.searchParams.get("videoRatio"));
    const videoRatio = mode === "video" ? 100 : mode === "article" ? 0 : (Number.isFinite(videoRatioRaw) ? Math.max(0, Math.min(100, Math.round(videoRatioRaw))) : 60);

    const admin = adminClient();

    // 1. 拉取视频帖媒体（仅 video / mixed 模式需要）
    const VIDEO_MEDIA_OR = "storage_path.ilike.%.mp4,storage_path.ilike.%.webm,storage_path.ilike.%.mov,storage_path.ilike.%.m4v,hls_manifest_path.not.is.null";
    const { data: mediaRows } = mode === "article"
      ? { data: [] as Array<{ post_id: string; storage_path: string; thumbnail_path: string | null; hls_manifest_path: string | null; hls_status: string | null }> }
      : await admin
          .from("post_media")
          .select("post_id,storage_path,thumbnail_path,sort_order,hls_manifest_path,hls_status")
          .or(VIDEO_MEDIA_OR)
          .order("sort_order", { ascending: true })
          .limit(500);

    const videoByPost = new Map<string, { path: string; posterPath: string | null; hlsManifestPath: string | null; hlsStatus: string }>();
    for (const m of mediaRows || []) {
      const pid = String(m.post_id || "");
      if (!pid || videoByPost.has(pid)) continue;
      videoByPost.set(pid, {
        path: String(m.storage_path),
        posterPath: m.thumbnail_path ? String(m.thumbnail_path) : null,
        hlsManifestPath: m.hls_manifest_path ? String(m.hls_manifest_path).trim() || null : null,
        hlsStatus: String(m.hls_status || "none").trim().toLowerCase(),
      });
    }
    const videoPostIds = Array.from(videoByPost.keys());

    // 2. 并行拉取视频帖与纯图文候选帖（图文流按候选 ID 精准反查视频媒体，彻底杜绝漏网）
    const selectFields = "id,client_id,author_id,title,body,image_url,series_id,bgm_path,bgm_title,bgm_duration_sec,bgm_disabled,created_at,post_series(title),interest_tags!posts_tag_id_fkey(name),profiles!posts_author_id_fkey(nickname,avatar_url),post_like_stats(like_count)";
    const fetchPureArticlePosts = async (): Promise<PostRow[]> => {
      const collected: PostRow[] = [];
      const seen = new Set<string>();
      const batchSize = Math.max(limit * 3, 40);
      for (let page = 0; page < 6 && collected.length < limit; page++) {
        const from = page * batchSize;
        const { data: candidates } = await admin
          .from("posts")
          .select(selectFields)
          .eq("status", "published")
          .eq("visibility", "public")
          .order("created_at", { ascending: false })
          .range(from, from + batchSize - 1);
        const rows = (candidates || []) as unknown as PostRow[];
        if (!rows.length) break;
        const candidateIds = rows.map((p) => String(p.id));
        const { data: candidateVideoRows } = await admin
          .from("post_media")
          .select("post_id")
          .in("post_id", candidateIds)
          .or(VIDEO_MEDIA_OR);
        const candidateVideoSet = new Set<string>(
          ((candidateVideoRows || []) as Array<{ post_id: string }>).map((r) => String(r.post_id)),
        );
        for (const p of rows) {
          const pid = String(p.id);
          if (seen.has(pid) || candidateVideoSet.has(pid) || videoByPost.has(pid)) continue;
          seen.add(pid);
          collected.push(p);
          if (collected.length >= limit) break;
        }
        if (rows.length < batchSize) break;
      }
      return collected;
    };

    const [videoPostsRes, articlePosts, imgRowsRes] = await Promise.all([
      (mode !== "article" && videoPostIds.length)
        ? admin.from("posts").select(selectFields).in("id", videoPostIds).eq("status", "published").eq("visibility", "public").order("created_at", { ascending: false }).limit(limit)
        : Promise.resolve({ data: [], error: null }),
      mode !== "video" ? fetchPureArticlePosts() : Promise.resolve([] as PostRow[]),
      videoPostIds.length
        ? admin.from("post_media").select("post_id,storage_path").in("post_id", videoPostIds).not("storage_path", "ilike", "%.mp4").not("storage_path", "ilike", "%.webm").not("storage_path", "ilike", "%.mov").not("storage_path", "ilike", "%.m4v")
        : Promise.resolve({ data: [] }),
    ]);

    const videoPosts = ((videoPostsRes.data || []) as unknown as PostRow[]);
    const videoIdSet = new Set(videoPosts.map((p) => String(p.id)));
    const pureArticlePosts = articlePosts.filter((p) => !videoIdSet.has(String(p.id)) && !videoByPost.has(String(p.id)));

    const hasImages = new Set<string>(((imgRowsRes.data || []) as Array<{ post_id: string }>).map((r) => String(r.post_id)));
    const allPosts = [...videoPosts, ...pureArticlePosts];
    if (!allPosts.length) {
      return { items: [] as VideoFeedItem[], viewerId: user?.id || null, mode, videoRatio };
    }

    const loadedIds = allPosts.map((p) => String(p.id));
    const articleIds = pureArticlePosts.map((p) => String(p.id));
    const authorIds = [...new Set(allPosts.map((p) => String(p.author_id || "")).filter(Boolean))];
    const posterPaths = [...new Set(videoPosts.map((p) => videoByPost.get(String(p.id))?.posterPath).filter((p): p is string => Boolean(p)))];
    const videoPaths = [...new Set(videoPosts.map((p) => videoByPost.get(String(p.id))?.path).filter((p): p is string => Boolean(p)))];

    const [articleMediaRes, topicRes, linkRes, commentRes, bookmarkRes, mediaSignRes, myLikeRes, mySaveRes, myFollowRes] = await Promise.all([
      articleIds.length
        ? admin.from("post_media").select("post_id,storage_path,thumbnail_path,sort_order").in("post_id", articleIds).not("storage_path", "ilike", "%.mp4").not("storage_path", "ilike", "%.webm").order("sort_order", { ascending: true }).limit(200)
        : Promise.resolve({ data: [] }),
      admin.from("post_topics").select("post_id,interest_tags!post_topics_topic_id_fkey(name)").in("post_id", loadedIds),
      admin.from("post_app_links").select("post_id,sort_order,apps(id,slug,status,pricing_type,public_revision_id)").in("post_id", loadedIds).order("sort_order", { ascending: true }).limit(80),
      admin.from("comments").select("post_id").in("post_id", loadedIds).eq("status", "visible").is("deleted_at", null),
      admin.from("bookmarks").select("post_id").in("post_id", loadedIds),
      (posterPaths.length || videoPaths.length)
        ? signPostMedia(admin, [...posterPaths, ...videoPaths], 604800)
        : Promise.resolve({ data: [], error: null }),
      user
        ? admin.from("user_interactions").select("post_id").eq("user_id", user.id).eq("liked", true).in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      user
        ? admin.from("bookmarks").select("post_id").eq("user_id", user.id).in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      user && authorIds.length
        ? admin.from("creator_follows").select("creator_id").eq("follower_id", user.id).in("creator_id", authorIds)
        : Promise.resolve({ data: [] }),
    ]);

    const articleImgPaths = ((articleMediaRes.data || []) as Array<{ post_id: string; storage_path: string; thumbnail_path: string | null }>);
    const articleSignPaths = [...new Set(articleImgPaths.map((r) => r.storage_path).filter(Boolean))];
    const articleSignRes = articleSignPaths.length
      ? await signPostMedia(admin, articleSignPaths, 604800)
      : { data: [] };

    const signedUrlMap = new Map<string, string>();
    for (const item of [...(mediaSignRes.data || []), ...(articleSignRes.data || [])]) {
      if (item.path && item.signedUrl) signedUrlMap.set(item.path, item.signedUrl);
    }

    const articleImagesByPost = new Map<string, string[]>();
    for (const row of articleImgPaths) {
      const list = articleImagesByPost.get(row.post_id) || [];
      const u = signedUrlMap.get(row.storage_path) || `/api/v1/media?path=${encodeURIComponent(row.storage_path)}&redirect=1`;
      if (list.length < 9) list.push(u);
      articleImagesByPost.set(row.post_id, list);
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

    type LinkedAppRef = { id?: string; slug?: string; status?: string; pricing_type?: string; public_revision_id?: string | null };
    const linkRows = (linkRes.data || []) as Array<{ post_id: string; apps?: LinkedAppRef | LinkedAppRef[] | null }>;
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
      const list = appsMap.get(row.post_id) || [];
      if (!list.some((item) => item.slug === aObj.slug)) {
        list.push({ slug: aObj.slug, name: rev?.name || aObj.slug, iconUrl: rev?.icon_url ?? null, tagline: rev?.tagline || "", pricingType: aObj.pricing_type || undefined });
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

    const buildItem = (p: PostRow, itemKind: "video" | "article"): VideoFeedItem => {
      const pid = String(p.id);
      const vid = videoByPost.get(pid);
      const prof = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
      const tag = Array.isArray(p.interest_tags) ? p.interest_tags[0] : p.interest_tags;
      const stats = Array.isArray(p.post_like_stats) ? p.post_like_stats[0] : p.post_like_stats;
      const series = Array.isArray(p.post_series) ? p.post_series[0] : p.post_series;
      const authorId = String(p.author_id || "");
      const linkedApps = appsMap.get(pid) || [];
      const articleImgs = [
        ...(typeof p.image_url === "string" && p.image_url ? [p.image_url] : []),
        ...(articleImagesByPost.get(pid) || []),
      ];
      const posterUrl = itemKind === "video" && vid
        ? (vid.posterPath ? (signedUrlMap.get(vid.posterPath) || `/api/v1/media?path=${encodeURIComponent(vid.posterPath)}&redirect=1`) : (p.image_url || null))
        : (articleImgs[0] || null);
      const videoUrl = itemKind === "video" && vid
        ? (signedUrlMap.get(vid.path) || `/api/v1/media?path=${encodeURIComponent(vid.path)}&redirect=1`)
        : "";
      const hlsReady = itemKind === "video" && Boolean(vid && vid.hlsStatus === "ready" && vid.hlsManifestPath);
      const hlsUrl = hlsReady && vid
        ? buildHlsUrl(vid.hlsManifestPath)
        : null;
      const bgmUrl = p.bgm_path && !p.bgm_disabled
        ? `/api/v1/media?path=${encodeURIComponent(p.bgm_path)}&redirect=1`
        : null;
      return {
        id: pid,
        itemKind,
        clientId: p.client_id ?? null,
        title: String(p.title || ""),
        body: String(p.body || ""),
        category: String(tag?.name || ""),
        videoUrl,
        hlsUrl,
        hlsStatus: itemKind === "video" && vid ? vid.hlsStatus : undefined,
        posterUrl,
        images: itemKind === "article" ? articleImgs : undefined,
        bgmUrl,
        bgmTitle: bgmUrl ? (p.bgm_title || "背景音乐") : null,
        bgmDurationSec: bgmUrl ? (p.bgm_duration_sec ?? null) : null,
        isVideoOnly: itemKind === "video" && !hasImages.has(pid) && !p.image_url,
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
    };

    const videoItems = videoPosts.map((p) => buildItem(p, "video"));
    const articleItems = pureArticlePosts.map((p) => buildItem(p, "article"));

    let items = mode === "video"
      ? videoItems
      : mode === "article"
        ? articleItems
        : interleaveByRatio(videoItems, articleItems, videoRatio, limit);

    if (startId) {
      const idx = items.findIndex((i) => i.id === startId || (i.clientId != null && String(i.clientId) === startId));
      if (idx > 0) {
        items = [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
      }
    }

    return {
      items: items.slice(0, limit),
      viewerId: user?.id || null,
      mode,
      videoRatio,
      guestCapped: !user,
      guestLimit: user ? null : guestAccessLimits.videoFeed,
    };
  });
}
