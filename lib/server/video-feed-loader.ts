import { adminClient } from "@/lib/server/admin-client";
import { signPostMedia } from "@/lib/server/media";
import { buildHlsUrl } from "@/lib/server/hls-token";
import { guestAccessLimits } from "@/lib/server/guest-flip-quota";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";

export type VideoLinkedApp = {
  slug: string;
  name: string;
  iconUrl: string | null;
  tagline?: string;
  pricingType?: string;
};

export type VideoFeedMediaItem = {
  kind: "image" | "live_photo" | "video";
  url: string;
  motionUrl?: string | null;
  motionDurationMs?: number | null;
  motionHasAudio?: boolean;
  width?: number | null;
  height?: number | null;
  sortOrder?: number;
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
  mediaItems?: VideoFeedMediaItem[];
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

export type LoadVideoFeedOptions = {
  viewerId?: string | null;
  limit?: number;
  startId?: string;
  mode?: "video" | "article" | "mixed";
  videoRatio?: number;
};

export type LoadVideoFeedResult = {
  items: VideoFeedItem[];
  viewerId: string | null;
  mode: "video" | "article" | "mixed";
  videoRatio: number;
  guestCapped: boolean;
  guestLimit: number | null;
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

type VideoMediaInfo = {
  path: string;
  posterPath: string | null;
  hlsManifestPath: string | null;
  hlsStatus: string;
};

const VIDEO_MEDIA_OR = "storage_path.ilike.%.mp4,storage_path.ilike.%.webm,storage_path.ilike.%.mov,storage_path.ilike.%.m4v,hls_manifest_path.not.is.null";
const POST_SELECT_FIELDS = "id,client_id,author_id,title,body,image_url,series_id,bgm_path,bgm_title,bgm_duration_sec,bgm_disabled,created_at,post_series(title),interest_tags!posts_tag_id_fkey(name),profiles!posts_author_id_fkey(nickname,avatar_url),post_like_stats(like_count)";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_ID_RE = /^\d+$/;
const IN_CHUNK_SIZE = 100;

function chunkIds<T>(ids: readonly T[], size = IN_CHUNK_SIZE): T[][] {
  if (ids.length <= size) return ids.length ? [Array.from(ids)] : [];
  const chunks: T[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined, colName: string): boolean {
  if (!error) return false;
  return error.code === "42703" || (typeof error.message === "string" && error.message.includes(colName));
}

function interleaveByRatio<T>(videos: T[], articles: T[], videoRatioPct: number, limit: number): T[] {
  const ratio = Math.max(0, Math.min(100, videoRatioPct));
  if (ratio >= 100 || !articles.length) return videos.slice(0, limit);
  if (ratio <= 0 || !videos.length) return articles.slice(0, limit);
  const out: T[] = [];
  const targetV = ratio / 100;
  let vi = 0;
  let ai = 0;
  while (out.length < limit && (vi < videos.length || ai < articles.length)) {
    const nextTotal = out.length + 1;
    const vDeficit = targetV * nextTotal - vi;
    const aDeficit = (1 - targetV) * nextTotal - ai;
    if (vi < videos.length && (ai >= articles.length || vDeficit >= aDeficit)) {
      out.push(videos[vi++]);
    } else if (ai < articles.length) {
      out.push(articles[ai++]);
    }
  }
  return out;
}

type ArticleMediaRow = {
  post_id: string;
  storage_path: string;
  thumbnail_path: string | null;
  media_kind?: string | null;
  motion_video_path?: string | null;
  motion_duration_ms?: number | null;
  motion_has_audio?: boolean | null;
  width?: number | null;
  height?: number | null;
  sort_order?: number;
};

const ARTICLE_MEDIA_EXTENDED_FIELDS = "post_id,storage_path,thumbnail_path,media_kind,motion_video_path,motion_duration_ms,motion_has_audio,width,height,sort_order";
const ARTICLE_MEDIA_BASE_FIELDS = "post_id,storage_path,thumbnail_path,sort_order";
const ARTICLE_MEDIA_OPTIONAL_COLS = ["media_kind", "motion_video_path", "motion_duration_ms", "motion_has_audio", "width", "height"] as const;

function isVideoMediaPath(path: string): boolean {
  return /\.(?:mp4|webm|mov|m4v|m3u8)(?:\?.*)?$/i.test(path);
}

async function queryArticleMediaChunk(
  admin: ReturnType<typeof adminClient>,
  chunk: readonly string[],
): Promise<ArticleMediaRow[]> {
  const primary = await admin
    .from("post_media")
    .select(ARTICLE_MEDIA_EXTENDED_FIELDS)
    .in("post_id", chunk)
    .not("storage_path", "ilike", "%.mp4")
    .not("storage_path", "ilike", "%.webm")
    .not("storage_path", "ilike", "%.mov")
    .not("storage_path", "ilike", "%.m4v")
    .order("sort_order", { ascending: true })
    .limit(200);

  if (!primary.error) {
    return (primary.data || []) as ArticleMediaRow[];
  }
  if (!ARTICLE_MEDIA_OPTIONAL_COLS.some((col) => isMissingColumnError(primary.error, col))) {
    return [];
  }
  const fallback = await admin
    .from("post_media")
    .select(ARTICLE_MEDIA_BASE_FIELDS)
    .in("post_id", chunk)
    .not("storage_path", "ilike", "%.mp4")
    .not("storage_path", "ilike", "%.webm")
    .not("storage_path", "ilike", "%.mov")
    .not("storage_path", "ilike", "%.m4v")
    .order("sort_order", { ascending: true })
    .limit(200);
  return (fallback.data || []) as ArticleMediaRow[];
}

async function queryVideoMediaRows(
  admin: ReturnType<typeof adminClient>,
  maxRows: number,
): Promise<{
  rows: Array<{ post_id: string; storage_path: string; thumbnail_path: string | null; hls_manifest_path: string | null; hls_status: string | null }>;
  hasIsVideoColumn: boolean;
}> {
  const primary = await admin
    .from("post_media")
    .select("post_id,storage_path,thumbnail_path,sort_order,hls_manifest_path,hls_status")
    .eq("is_video", true)
    .order("sort_order", { ascending: true })
    .limit(maxRows);

  if (!primary.error) {
    return { rows: primary.data || [], hasIsVideoColumn: true };
  }
  if (!isMissingColumnError(primary.error, "is_video")) {
    return { rows: [], hasIsVideoColumn: false };
  }
  const fallback = await admin
    .from("post_media")
    .select("post_id,storage_path,thumbnail_path,sort_order,hls_manifest_path,hls_status")
    .or(VIDEO_MEDIA_OR)
    .order("sort_order", { ascending: true })
    .limit(maxRows);
  return { rows: fallback.data || [], hasIsVideoColumn: false };
}

async function fetchVideoPostIdSet(
  admin: ReturnType<typeof adminClient>,
  postIds: readonly string[],
  hasIsVideoColumn: boolean,
): Promise<Set<string>> {
  const videoSet = new Set<string>();
  const chunks = chunkIds(postIds);
  if (!chunks.length) return videoSet;
  const results = await Promise.all(
    chunks.map((chunk) =>
      hasIsVideoColumn
        ? admin.from("post_media").select("post_id").in("post_id", chunk).eq("is_video", true)
        : admin.from("post_media").select("post_id").in("post_id", chunk).or(VIDEO_MEDIA_OR),
    ),
  );
  for (const res of results) {
    if (res.error && hasIsVideoColumn && isMissingColumnError(res.error, "is_video")) {
      return fetchVideoPostIdSet(admin, postIds, false);
    }
    for (const row of (res.data || []) as Array<{ post_id: string }>) {
      if (row.post_id) videoSet.add(String(row.post_id));
    }
  }
  return videoSet;
}

async function fetchPostStats(
  admin: ReturnType<typeof adminClient>,
  loadedIds: readonly string[],
): Promise<{ commentCounts: Map<string, number>; bookmarkCounts: Map<string, number> }> {
  const commentCounts = new Map<string, number>();
  const bookmarkCounts = new Map<string, number>();
  if (!loadedIds.length) return { commentCounts, bookmarkCounts };

  const rpcChunks = chunkIds(loadedIds);
  const rpcResults = await Promise.all(
    rpcChunks.map((chunk) => admin.rpc("count_post_feed_stats", { p_post_ids: chunk })),
  );
  const rpcFailed = rpcResults.some((res) => Boolean(res.error));
  if (!rpcFailed) {
    for (const res of rpcResults) {
      for (const row of (res.data || []) as Array<{ post_id: string; comment_count: number | string; bookmark_count: number | string }>) {
        const pid = String(row.post_id || "");
        if (!pid) continue;
        commentCounts.set(pid, Number(row.comment_count || 0));
        bookmarkCounts.set(pid, Number(row.bookmark_count || 0));
      }
    }
    return { commentCounts, bookmarkCounts };
  }

  // Fallback when migration RPC has not yet been applied
  const [commentResults, bookmarkResults] = await Promise.all([
    Promise.all(
      rpcChunks.map((chunk) =>
        admin.from("comments").select("post_id").in("post_id", chunk).eq("status", "visible").is("deleted_at", null),
      ),
    ),
    Promise.all(
      rpcChunks.map((chunk) =>
        admin.from("bookmarks").select("post_id").in("post_id", chunk),
      ),
    ),
  ]);
  for (const res of commentResults) {
    for (const row of (res.data || []) as Array<{ post_id: string }>) {
      commentCounts.set(row.post_id, (commentCounts.get(row.post_id) || 0) + 1);
    }
  }
  for (const res of bookmarkResults) {
    for (const row of (res.data || []) as Array<{ post_id: string }>) {
      bookmarkCounts.set(row.post_id, (bookmarkCounts.get(row.post_id) || 0) + 1);
    }
  }
  return { commentCounts, bookmarkCounts };
}

async function fetchVideoFeedUncached(params: {
  viewerId: string | null;
  limit: number;
  startId: string;
  mode: "video" | "article" | "mixed";
  videoRatio: number;
}): Promise<LoadVideoFeedResult> {
  const { viewerId, limit, startId, mode, videoRatio } = params;
  const admin = adminClient();

  // 1. 拉取视频帖媒体（紧限数量，优先走 is_video 部分索引，缺失列自动回退）
  const mediaLimit = Math.min(120, Math.max(limit * 4, 24));
  const mediaQuery = mode === "article"
    ? { rows: [] as Array<{ post_id: string; storage_path: string; thumbnail_path: string | null; hls_manifest_path: string | null; hls_status: string | null }>, hasIsVideoColumn: true }
    : await queryVideoMediaRows(admin, mediaLimit);

  const hasIsVideoColumn = mediaQuery.hasIsVideoColumn;
  const videoByPost = new Map<string, VideoMediaInfo>();
  for (const m of mediaQuery.rows) {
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

  // 2. 并行拉取视频帖、纯图文候选批次（单次大批次取代 6 轮串行分页）与视频帖图片存在标记
  const fetchVideoPosts = async (): Promise<PostRow[]> => {
    if (mode === "article" || !videoPostIds.length) return [];
    const chunks = chunkIds(videoPostIds);
    const results = await Promise.all(
      chunks.map((chunk) =>
        admin
          .from("posts")
          .select(POST_SELECT_FIELDS)
          .in("id", chunk)
          .eq("status", "published")
          .eq("visibility", "public")
          .order("created_at", { ascending: false })
          .limit(limit),
      ),
    );
    const rows: PostRow[] = [];
    const seen = new Set<string>();
    for (const res of results) {
      for (const row of ((res.data || []) as unknown as PostRow[])) {
        const pid = String(row.id);
        if (!seen.has(pid)) {
          seen.add(pid);
          rows.push(row);
        }
      }
    }
    rows.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
    return rows.slice(0, limit);
  };

  const fetchPureArticlePosts = async (): Promise<PostRow[]> => {
    if (mode === "video") return [];
    const candidateLimit = Math.min(200, Math.max(limit * 5, 60));
    const { data: candidates } = await admin
      .from("posts")
      .select(POST_SELECT_FIELDS)
      .eq("status", "published")
      .eq("visibility", "public")
      .order("created_at", { ascending: false })
      .limit(candidateLimit);
    const rows = (candidates || []) as unknown as PostRow[];
    if (!rows.length) return [];
    const candidateIds = rows.map((p) => String(p.id));
    const candidateVideoSet = await fetchVideoPostIdSet(admin, candidateIds, mode === "article" ? true : hasIsVideoColumn);
    const collected: PostRow[] = [];
    const seen = new Set<string>();
    for (const p of rows) {
      const pid = String(p.id);
      if (seen.has(pid) || candidateVideoSet.has(pid) || videoByPost.has(pid)) continue;
      seen.add(pid);
      collected.push(p);
      if (collected.length >= limit) break;
    }
    return collected;
  };

  const fetchVideoPostImagesFlag = async (): Promise<Set<string>> => {
    if (!videoPostIds.length) return new Set<string>();
    const chunks = chunkIds(videoPostIds);
    const results = await Promise.all(
      chunks.map((chunk) =>
        hasIsVideoColumn
          ? admin.from("post_media").select("post_id").in("post_id", chunk).eq("is_video", false)
          : admin
              .from("post_media")
              .select("post_id")
              .in("post_id", chunk)
              .not("storage_path", "ilike", "%.mp4")
              .not("storage_path", "ilike", "%.webm")
              .not("storage_path", "ilike", "%.mov")
              .not("storage_path", "ilike", "%.m4v"),
      ),
    );
    const out = new Set<string>();
    for (const res of results) {
      for (const r of (res.data || []) as Array<{ post_id: string }>) {
        if (r.post_id) out.add(String(r.post_id));
      }
    }
    return out;
  };

  const [fetchedVideoPosts, articlePosts, hasImages] = await Promise.all([
    fetchVideoPosts(),
    fetchPureArticlePosts(),
    fetchVideoPostImagesFlag(),
  ]);

  let videoPosts = fetchedVideoPosts;
  const videoIdSet = new Set(videoPosts.map((p) => String(p.id)));
  let pureArticlePosts = articlePosts.filter((p) => !videoIdSet.has(String(p.id)) && !videoByPost.has(String(p.id)));

  // 深链兜底：startId 未命中顶部 limit 时单独补查，保证深链始终落在 #0
  if (startId) {
    const matchesStart = (p: PostRow) => String(p.id) === startId || (p.client_id != null && String(p.client_id) === startId);
    const alreadyLoaded = videoPosts.some(matchesStart) || pureArticlePosts.some(matchesStart);
    if (!alreadyLoaded && (UUID_RE.test(startId) || NUMERIC_ID_RE.test(startId))) {
      const startQuery = admin
        .from("posts")
        .select(POST_SELECT_FIELDS)
        .eq("status", "published")
        .eq("visibility", "public");
      const { data: startPostData } = UUID_RE.test(startId)
        ? await startQuery.eq("id", startId).maybeSingle()
        : await startQuery.eq("client_id", Number(startId)).maybeSingle();
      const startPost = startPostData as unknown as PostRow | null;
      if (startPost?.id) {
        const spid = String(startPost.id);
        const { data: startMediaRows } = await admin
          .from("post_media")
          .select("storage_path,thumbnail_path,sort_order,hls_manifest_path,hls_status")
          .eq("post_id", spid)
          .order("sort_order", { ascending: true });
        const startMedia = (startMediaRows || []) as Array<{ storage_path: string; thumbnail_path: string | null; hls_manifest_path: string | null; hls_status: string | null }>;
        const startVideo = startMedia.find((m) => /\.(?:mp4|webm|mov|m4v)$/i.test(String(m.storage_path || "")) || Boolean(m.hls_manifest_path));
        if (startVideo) {
          videoByPost.set(spid, {
            path: String(startVideo.storage_path),
            posterPath: startVideo.thumbnail_path ? String(startVideo.thumbnail_path) : null,
            hlsManifestPath: startVideo.hls_manifest_path ? String(startVideo.hls_manifest_path).trim() || null : null,
            hlsStatus: String(startVideo.hls_status || "none").trim().toLowerCase(),
          });
          if (startMedia.some((m) => m !== startVideo && !/\.(?:mp4|webm|mov|m4v)$/i.test(String(m.storage_path || "")))) {
            hasImages.add(spid);
          }
          if (mode !== "article") {
            videoPosts = [startPost, ...videoPosts.filter((p) => String(p.id) !== spid)];
          }
        } else if (mode !== "video") {
          pureArticlePosts = [startPost, ...pureArticlePosts.filter((p) => String(p.id) !== spid)];
        }
      }
    }
  }

  const allPosts = [...videoPosts, ...pureArticlePosts];
  if (!allPosts.length) {
    return {
      items: [],
      viewerId,
      mode,
      videoRatio,
      guestCapped: !viewerId,
      guestLimit: viewerId ? null : guestAccessLimits.videoFeed,
    };
  }

  const loadedIds = allPosts.map((p) => String(p.id));
  const articleIds = pureArticlePosts.map((p) => String(p.id));
  const authorIds = [...new Set(allPosts.map((p) => String(p.author_id || "")).filter(Boolean))];
  const posterPaths = [...new Set(videoPosts.map((p) => videoByPost.get(String(p.id))?.posterPath).filter((p): p is string => Boolean(p)))];
  const videoPaths = [...new Set(videoPosts.map((p) => videoByPost.get(String(p.id))?.path).filter((p): p is string => Boolean(p)))];

  const loadedChunks = chunkIds(loadedIds);
  const articleChunks = chunkIds(articleIds);
  const authorChunks = chunkIds(authorIds);

  // 3a. 聚合关联信息（全量分块 <= 100，评论/收藏走 RPC 单次聚合计数）
  const [articleMediaResults, topicResults, linkResults, stats, myLikeResults, mySaveResults, myFollowResults, earlySignRes] = await Promise.all([
    articleChunks.length
      ? Promise.all(articleChunks.map((chunk) => queryArticleMediaChunk(admin, chunk)))
      : Promise.resolve([]),
    Promise.all(
      loadedChunks.map((chunk) =>
        admin.from("post_topics").select("post_id,interest_tags!post_topics_topic_id_fkey(name)").in("post_id", chunk),
      ),
    ),
    Promise.all(
      loadedChunks.map((chunk) =>
        admin.from("post_app_links").select("post_id,sort_order,apps(id,slug,status,pricing_type,public_revision_id)").in("post_id", chunk).order("sort_order", { ascending: true }).limit(80),
      ),
    ),
    fetchPostStats(admin, loadedIds),
    viewerId
      ? Promise.all(loadedChunks.map((chunk) => admin.from("user_interactions").select("post_id").eq("user_id", viewerId).eq("liked", true).in("post_id", chunk)))
      : Promise.resolve([]),
    viewerId
      ? Promise.all(loadedChunks.map((chunk) => admin.from("bookmarks").select("post_id").eq("user_id", viewerId).in("post_id", chunk)))
      : Promise.resolve([]),
    viewerId && authorChunks.length
      ? Promise.all(authorChunks.map((chunk) => admin.from("creator_follows").select("creator_id").eq("follower_id", viewerId).in("creator_id", chunk)))
      : Promise.resolve([]),
    // 纯视频模式没有文章图路径，直接在此轮完成单次合并签名
    !articleChunks.length && (posterPaths.length || videoPaths.length)
      ? signPostMedia(admin, [...posterPaths, ...videoPaths], 604800)
      : Promise.resolve(null),
  ]);

  const articleImgRows = articleMediaResults
    .flat()
    .filter((row) => row.storage_path && !isVideoMediaPath(row.storage_path) && row.media_kind !== "video")
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
  const getValidMotionPath = (row: ArticleMediaRow): string | null => {
    if (isVideoMediaPath(row.storage_path) || row.media_kind === "video") return null;
    const isLive = row.media_kind === "live_photo";
    if (!isLive || typeof row.motion_video_path !== "string") return null;
    const trimmed = row.motion_video_path.trim();
    if (!trimmed || trimmed === row.storage_path) return null;
    return trimmed;
  };
  const articleSignPaths = [
    ...new Set(
      articleImgRows.flatMap((r) => {
        const motionPath = getValidMotionPath(r);
        return motionPath ? [r.storage_path, motionPath] : [r.storage_path];
      }),
    ),
  ];

  type LinkedAppRef = { id?: string; slug?: string; status?: string; pricing_type?: string; public_revision_id?: string | null };
  const linkRows = linkResults
    .flatMap((res) => (res.data || []) as Array<{ post_id: string; sort_order?: number; apps?: LinkedAppRef | LinkedAppRef[] | null }>)
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
  const revIds = [...new Set(linkRows.map((row) => {
    const a = Array.isArray(row.apps) ? row.apps[0] : row.apps;
    return a?.public_revision_id || null;
  }).filter((id): id is string => Boolean(id)))];

  // 3b. 单轮并行拉取 app_revisions 与合并后的所有 Storage 签名（视频封面 + 视频 + 图文配图）
  const revChunks = chunkIds(revIds);
  const combinedSignPaths = articleChunks.length
    ? [...new Set([...posterPaths, ...videoPaths, ...articleSignPaths])]
    : [];
  const [mergedSignRes, revResults] = await Promise.all([
    earlySignRes
      ? Promise.resolve(earlySignRes)
      : combinedSignPaths.length
        ? signPostMedia(admin, combinedSignPaths, 604800)
        : Promise.resolve({ data: [], error: null }),
    revChunks.length
      ? Promise.all(revChunks.map((chunk) => admin.from("app_revisions").select("id,name,tagline,icon_url").in("id", chunk)))
      : Promise.resolve([]),
  ]);

  const signedUrlMap = new Map<string, string>();
  for (const item of mergedSignRes.data || []) {
    if (item.path && item.signedUrl) signedUrlMap.set(item.path, item.signedUrl);
  }

  const articleImagesByPost = new Map<string, string[]>();
  const articleMediaItemsByPost = new Map<string, VideoFeedMediaItem[]>();
  for (const row of articleImgRows) {
    const list = articleImagesByPost.get(row.post_id) || [];
    const mediaList = articleMediaItemsByPost.get(row.post_id) || [];
    const u = signedUrlMap.get(row.storage_path) || `/api/v1/media?path=${encodeURIComponent(row.storage_path)}&redirect=1`;
    if (list.length < 9) list.push(u);
    if (mediaList.length < 9) {
      const motionPath = getValidMotionPath(row);
      if (motionPath) {
        mediaList.push({
          kind: "live_photo",
          url: u,
          motionUrl: signedUrlMap.get(motionPath) || `/api/v1/media?path=${encodeURIComponent(motionPath)}&redirect=1`,
          motionDurationMs: typeof row.motion_duration_ms === "number" ? Number(row.motion_duration_ms) : null,
          motionHasAudio: Boolean(row.motion_has_audio),
          width: row.width ? Number(row.width) : null,
          height: row.height ? Number(row.height) : null,
          sortOrder: typeof row.sort_order === "number" ? row.sort_order : undefined,
        });
      } else {
        mediaList.push({
          kind: "image",
          url: u,
          motionUrl: null,
          motionDurationMs: null,
          motionHasAudio: false,
          width: row.width ? Number(row.width) : null,
          height: row.height ? Number(row.height) : null,
          sortOrder: typeof row.sort_order === "number" ? row.sort_order : undefined,
        });
      }
    }
    articleImagesByPost.set(row.post_id, list);
    articleMediaItemsByPost.set(row.post_id, mediaList);
  }

  const likedSet = new Set<string>(
    myLikeResults.flatMap((res) => (res.data || []) as Array<{ post_id: string }>).map((r) => String(r.post_id)),
  );
  const savedSet = new Set<string>(
    mySaveResults.flatMap((res) => (res.data || []) as Array<{ post_id: string }>).map((r) => String(r.post_id)),
  );
  const followingSet = new Set<string>(
    myFollowResults.flatMap((res) => (res.data || []) as Array<{ creator_id: string }>).map((r) => String(r.creator_id)),
  );

  const topicsMap = new Map<string, string[]>();
  for (const res of topicResults) {
    for (const row of (res.data || []) as Array<{ post_id: string; interest_tags?: { name?: string } | { name?: string }[] | null }>) {
      const tObj = Array.isArray(row.interest_tags) ? row.interest_tags[0] : row.interest_tags;
      if (!tObj?.name) continue;
      const list = topicsMap.get(row.post_id) || [];
      if (list.length < 4) list.push(tObj.name);
      topicsMap.set(row.post_id, list);
    }
  }

  const revMap = new Map<string, { name?: string; tagline?: string; icon_url?: string | null }>();
  for (const res of revResults) {
    for (const r of (res.data || []) as Array<{ id: string; name?: string; tagline?: string; icon_url?: string | null }>) {
      revMap.set(String(r.id), r);
    }
  }

  const appsMap = new Map<string, VideoLinkedApp[]>();
  for (const row of linkRows) {
    const aObj = Array.isArray(row.apps) ? row.apps[0] : row.apps;
    if (!aObj?.slug) continue;
    const rev = aObj.public_revision_id ? revMap.get(String(aObj.public_revision_id)) : null;
    const list = appsMap.get(row.post_id) || [];
    if (!list.some((item) => item.slug === aObj.slug)) {
      list.push({
        slug: aObj.slug,
        name: rev?.name || aObj.slug,
        iconUrl: rev?.icon_url ?? null,
        tagline: rev?.tagline || "",
        pricingType: aObj.pricing_type || undefined,
      });
    }
    appsMap.set(row.post_id, list);
  }

  const buildItem = (p: PostRow, itemKind: "video" | "article"): VideoFeedItem => {
    const pid = String(p.id);
    const vid = videoByPost.get(pid);
    const prof = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
    const tag = Array.isArray(p.interest_tags) ? p.interest_tags[0] : p.interest_tags;
    const likeStats = Array.isArray(p.post_like_stats) ? p.post_like_stats[0] : p.post_like_stats;
    const series = Array.isArray(p.post_series) ? p.post_series[0] : p.post_series;
    const authorId = String(p.author_id || "");
    const linkedApps = appsMap.get(pid) || [];
    const articleImgs = [
      ...(typeof p.image_url === "string" && p.image_url ? [p.image_url] : []),
      ...(articleImagesByPost.get(pid) || []),
    ];
    const articleMediaItems: VideoFeedMediaItem[] = [
      ...(typeof p.image_url === "string" && p.image_url
        ? [{
            kind: "image" as const,
            url: p.image_url,
            motionUrl: null,
            motionDurationMs: null,
            motionHasAudio: false,
            width: null,
            height: null,
          }]
        : []),
      ...(articleMediaItemsByPost.get(pid) || []),
    ];
    const posterUrl = itemKind === "video" && vid
      ? (vid.posterPath ? (signedUrlMap.get(vid.posterPath) || `/api/v1/media?path=${encodeURIComponent(vid.posterPath)}&redirect=1`) : (p.image_url || null))
      : (articleImgs[0] || null);
    const videoUrl = itemKind === "video" && vid
      ? (signedUrlMap.get(vid.path) || `/api/v1/media?path=${encodeURIComponent(vid.path)}&redirect=1`)
      : "";
    const videoMediaItems: VideoFeedMediaItem[] | undefined = itemKind === "video" && videoUrl
      ? [{
          kind: "video",
          url: videoUrl,
          motionUrl: null,
          motionDurationMs: null,
          motionHasAudio: false,
          sortOrder: 0,
        }]
      : undefined;
    const hlsReady = itemKind === "video" && Boolean(vid && vid.hlsStatus === "ready" && vid.hlsManifestPath);
    const hlsUrl = hlsReady && vid ? buildHlsUrl(vid.hlsManifestPath) : null;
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
      mediaItems: itemKind === "article" ? articleMediaItems : videoMediaItems,
      bgmUrl,
      bgmTitle: bgmUrl ? (p.bgm_title || "背景音乐") : null,
      bgmDurationSec: bgmUrl ? (p.bgm_duration_sec ?? null) : null,
      isVideoOnly: itemKind === "video" && !hasImages.has(pid) && !p.image_url,
      authorId,
      authorName: prof?.nickname || "黑卡创作者",
      authorAvatar: prof?.avatar_url || null,
      likeCount: Number(likeStats?.like_count || 0),
      commentCount: stats.commentCounts.get(pid) || 0,
      bookmarkCount: stats.bookmarkCounts.get(pid) || 0,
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
    } else if (idx === -1) {
      const startItem = [...videoItems, ...articleItems].find((i) => i.id === startId || (i.clientId != null && String(i.clientId) === startId));
      if (startItem) {
        items = [startItem, ...items];
      }
    }
  }

  return {
    items: items.slice(0, limit),
    viewerId,
    mode,
    videoRatio,
    guestCapped: !viewerId,
    guestLimit: viewerId ? null : guestAccessLimits.videoFeed,
  };
}

export async function loadVideoFeed(opts: LoadVideoFeedOptions): Promise<LoadVideoFeedResult> {
  const viewerId = opts.viewerId ? String(opts.viewerId) : null;
  const rawMode = opts.mode || "video";
  const mode: "video" | "article" | "mixed" = rawMode === "article" ? "article" : rawMode === "mixed" ? "mixed" : "video";
  const requestedLimit = Math.max(1, Math.min(30, Number(opts.limit) || 18));
  const limit = viewerId ? requestedLimit : Math.min(requestedLimit, guestAccessLimits.videoFeed);
  const startId = (opts.startId || "").trim();
  const videoRatio = mode === "video"
    ? 100
    : mode === "article"
      ? 0
      : (typeof opts.videoRatio === "number" && Number.isFinite(opts.videoRatio)
          ? Math.max(0, Math.min(100, Math.round(opts.videoRatio)))
          : 60);

  if (!viewerId) {
    const cacheKey = `video-feed:${mode}:${videoRatio}:${limit}:${startId}`;
    return getCachedOrFetch(
      cacheKey,
      () => fetchVideoFeedUncached({ viewerId: null, limit, startId, mode, videoRatio }),
      { ttlMs: 15_000, staleMs: 60_000 },
    );
  }

  return fetchVideoFeedUncached({ viewerId, limit, startId, mode, videoRatio });
}
