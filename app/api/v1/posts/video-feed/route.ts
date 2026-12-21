import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export type VideoFeedItem = {
  id: string;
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

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const limit = Math.max(1, Math.min(30, Number(req.nextUrl.searchParams.get("limit")) || 15));
    const startId = req.nextUrl.searchParams.get("startId") || "";
    const admin = adminClient();

    // 查询包含 mp4/webm 的已发布帖子媒体
    const { data: mediaRows } = await admin
      .from("post_media")
      .select("post_id,storage_path,thumbnail_path,sort_order")
      .or("storage_path.ilike.%.mp4,storage_path.ilike.%.webm")
      .order("sort_order", { ascending: true })
      .limit(200);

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

    const { data: posts } = await admin
      .from("posts")
      .select("id,author_id,title,body,category,image_url,like_count,comment_count,bookmark_count,created_at,profiles:author_id(nickname,avatar_url)")
      .in("id", postIds)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(limit);

    const validPosts = posts || [];
    const loadedIds = validPosts.map((p) => String(p.id));

    const [topicRes, linkRes] = await Promise.all([
      loadedIds.length
        ? admin.from("post_topics").select("post_id,topics(name)").in("post_id", loadedIds)
        : Promise.resolve({ data: [] }),
      loadedIds.length
        ? admin.from("app_post_links").select("post_id,apps(slug,name,icon_url)").in("post_id", loadedIds).limit(50)
        : Promise.resolve({ data: [] }),
    ]);

    const topicsMap = new Map<string, string[]>();
    for (const row of (topicRes.data || []) as Array<{ post_id: string; topics?: { name?: string } | { name?: string }[] }>) {
      const tObj = Array.isArray(row.topics) ? row.topics[0] : row.topics;
      if (!tObj?.name) continue;
      const list = topicsMap.get(row.post_id) || [];
      if (list.length < 4) list.push(tObj.name);
      topicsMap.set(row.post_id, list);
    }

    const appMap = new Map<string, { slug: string; name: string; iconUrl: string | null }>();
    for (const row of (linkRes.data || []) as Array<{ post_id: string; apps?: { slug?: string; name?: string; icon_url?: string | null } | { slug?: string; name?: string; icon_url?: string | null }[] }>) {
      if (appMap.has(row.post_id)) continue;
      const aObj = Array.isArray(row.apps) ? row.apps[0] : row.apps;
      if (aObj?.slug && aObj?.name) {
        appMap.set(row.post_id, { slug: aObj.slug, name: aObj.name, iconUrl: aObj.icon_url || null });
      }
    }

    let items: VideoFeedItem[] = validPosts.map((p) => {
      const pid = String(p.id);
      const vid = videoByPost.get(pid)!;
      const prof = (Array.isArray(p.profiles) ? p.profiles[0] : p.profiles) as { nickname?: string; avatar_url?: string | null } | null;
      return {
        id: pid,
        title: String(p.title || ""),
        body: String(p.body || ""),
        category: String(p.category || ""),
        videoUrl: `/api/v1/media?path=${encodeURIComponent(vid.path)}&redirect=1`,
        posterUrl: vid.poster || (typeof p.image_url === "string" && p.image_url ? p.image_url : null),
        isVideoOnly: !hasImages.has(pid),
        authorId: String(p.author_id || ""),
        authorName: prof?.nickname || "黑卡创作者",
        authorAvatar: prof?.avatar_url || null,
        likeCount: Number(p.like_count || 0),
        commentCount: Number(p.comment_count || 0),
        bookmarkCount: Number(p.bookmark_count || 0),
        topics: topicsMap.get(pid) || [],
        createdAt: String(p.created_at || ""),
        linkedApp: appMap.get(pid) || null,
      };
    });

    if (startId) {
      const idx = items.findIndex((i) => i.id === startId);
      if (idx > 0) {
        items = [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
      }
    }

    return { items, viewerId: user?.id || null };
  });
}
