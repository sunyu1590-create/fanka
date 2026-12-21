import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export type VideoFeedItem = {
  id: string;
  clientId?: number | null;
  title: string;
  body: string;
  category: string;
  videoUrl: string;
  posterUrl: string | null;
  isVideoOnly: boolean;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  topics: string[];
  createdAt: string;
  linkedApp?: { slug: string; name: string; iconUrl: string | null } | null;
};

type PostRow = {
  id: string;
  client_id: number | null;
  author_id: string | null;
  title: string | null;
  body: string | null;
  image_url: string | null;
  created_at: string;
  interest_tags?: { name?: string } | { name?: string }[] | null;
  profiles?: { nickname?: string; avatar_url?: string | null } | { nickname?: string; avatar_url?: string | null }[] | null;
  post_like_stats?: { like_count?: number } | { like_count?: number }[] | null;
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const limit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 15));
    const startId = (req.nextUrl.searchParams.get("startId") || "").trim();
    const admin = adminClient();

    // 查询包含 mp4/webm 的已发布帖子媒体
    const { data: mediaRows, error: mediaErr } = await admin
      .from("post_media")
      .select("post_id,storage_path,thumbnail_path,sort_order")
      .or("storage_path.ilike.%.mp4,storage_path.ilike.%.webm")
      .order("sort_order", { ascending: true })
      .limit(200);

    if (mediaErr) {
      console.warn("[video-feed] media query failed:", mediaErr.message);
      return { items: [] as VideoFeedItem[], viewerId: user?.id || null };
    }

    const videoByPost = new Map<string, { path: string; poster: string | null }>();
    for (const m of mediaRows || []) {
      const pid = String(m.post_id || "");
      if (!pid || videoByPost.has(pid)) continue;
      videoByPost.set(pid, {
        path: String(m.storage_path),
        poster: m.thumbnail_path ? `/api/v1/media?path=${encodeURIComponent(String(m.thumbnail_path))}&redirect=1` : null,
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
        "id,client_id,author_id,title,body,image_url,created_at,interest_tags!posts_tag_id_fkey(name),profiles!posts_author_id_fkey(nickname,avatar_url),post_like_stats(like_count)",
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

    const [topicRes, linkRes, commentRes, bookmarkRes] = await Promise.all([
      loadedIds.length
        ? admin.from("post_topics").select("post_id,interest_tags!post_topics_topic_id_fkey(name)").in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("post_app_links").select("post_id,apps(slug,name,icon_url)").in("post_id", loadedIds).limit(50)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("comments").select("post_id").in("post_id", loadedIds).eq("status", "visible").is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("bookmarks").select("post_id").in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
    ]);

    const topicsMap = new Map<string, string[]>();
    for (const row of (topicRes.data || []) as Array<{ post_id: string; interest_tags?: { name?: string } | { name?: string }[] | null }>) {
      const tObj = Array.isArray(row.interest_tags) ? row.interest_tags[0] : row.interest_tags;
      if (!tObj?.name) continue;
      const list = topicsMap.get(row.post_id) || [];
      if (list.length < 4) list.push(tObj.name);
      topicsMap.set(row.post_id, list);
    }

    const appMap = new Map<string, { slug: string; name: string; iconUrl: string | null }>();
    for (const row of (linkRes.data || []) as Array<{ post_id: string; apps?: { slug?: string; name?: string; icon_url?: string | null } | { slug?: string; name?: string; icon_url?: string | null }[] | null }>) {
      if (appMap.has(row.post_id)) continue;
      const aObj = Array.isArray(row.apps) ? row.apps[0] : row.apps;
      if (aObj?.slug && aObj?.name) {
        appMap.set(row.post_id, { slug: aObj.slug, name: aObj.name, iconUrl: aObj.icon_url || null });
      }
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
      return {
        id: pid,
        clientId: p.client_id ?? null,
        title: String(p.title || ""),
        body: String(p.body || ""),
        category: String(tag?.name || ""),
        videoUrl: `/api/v1/media?path=${encodeURIComponent(vid.path)}&redirect=1`,
        posterUrl: vid.poster || (typeof p.image_url === "string" && p.image_url ? p.image_url : null),
        isVideoOnly: !hasImages.has(pid) && !p.image_url,
        authorId: String(p.author_id || ""),
        authorName: prof?.nickname || "黑卡创作者",
        authorAvatar: prof?.avatar_url || null,
        likeCount: Number(stats?.like_count || 0),
        commentCount: commentCounts.get(pid) || 0,
        bookmarkCount: bookmarkCounts.get(pid) || 0,
        topics: topicsMap.get(pid) || [],
        createdAt: String(p.created_at || ""),
        linkedApp: appMap.get(pid) || null,
      };
    });

    if (startId) {
      const idx = items.findIndex((i) => i.id === startId || (i.clientId != null && String(i.clientId) === startId));
      if (idx > 0) {
        items = [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
      }
    }

    return { items, viewerId: user?.id || null };
  });
}
