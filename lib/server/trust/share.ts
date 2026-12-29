/**
 * 结构化分享卡片
 *
 * - 快照由服务端生成，客户端不能伪造标题、封面或作者；
 * - 读取时按查看者身份重新校验资源可见性；
 * - 资源删除/封禁/私密/下架时返回不可访问占位，且不泄露标题、摘要、封面与媒体地址。
 */

import { adminClient } from "@/lib/server/admin-client";
import { canonicalAppLink, canonicalDeveloperLink, canonicalPostLink, canonicalProductLink, canonicalProfileLink, canonicalSeriesLink, canonicalTopicLink, canonicalVideoCommentLink } from "./links";

export const SHARE_PROTOCOL_VERSION = 2;

export type ShareResourceType = "post" | "video" | "comment" | "series" | "ai_resource" | "profile" | "product" | "app" | "developer" | "topic";

export type ShareSnapshot = {
  title: string;
  summary: string | null;
  cover: string | null;
  author: string | null;
  authorId: string | null;
  badge: string | null;
  meta: string | null;
  durationSec: number | null;
  count: number | null;
  verified: boolean;
};

export type ShareCard = {
  protocolVersion: number;
  resourceType: ShareResourceType;
  resourceId: string;
  url: string;
  snapshot: ShareSnapshot;
};

export type SharePayload =
  | { ok: true; card: ShareCard }
  | { ok: false; reason: "not_found" | "forbidden" | "unsupported" | "invalid" };

/** 开启「加强隐私保护」时，分享卡片不携带非必要的正文摘要。 */
export function hideShareSummary(card: ShareCard): ShareCard {
  if (!card || !card.snapshot) return card;
  return { ...card, snapshot: { ...card.snapshot, summary: null } };
}


/** 快照文本清洗：把 null/undefined/"null" 等脏值统一收敛为 null，避免客户端渲染出字符串 null。 */
const cleanText = (value: unknown, max = 200): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || /^(null|undefined|nan|\[object object\])$/i.test(text)) return null;
  return text.slice(0, max);
};

function cleanCard(card: ShareCard): ShareCard {
  const snapshot = card.snapshot;
  return {
    ...card,
    resourceId: card.resourceId || "",
    url: card.url || "",
    snapshot: {
      title: cleanText(snapshot.title, 120) || "未命名内容",
      summary: cleanText(snapshot.summary, 160),
      cover: cleanText(snapshot.cover, 1200),
      author: cleanText(snapshot.author, 40),
      authorId: snapshot.authorId || null,
      badge: cleanText(snapshot.badge, 20),
      meta: cleanText(snapshot.meta, 40),
      durationSec: typeof snapshot.durationSec === "number" && snapshot.durationSec > 0 ? snapshot.durationSec : null,
      count: typeof snapshot.count === "number" && snapshot.count >= 0 ? snapshot.count : null,
      verified: Boolean(snapshot.verified),
    },
  };
}

const first = <T,>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? value[0] ?? null : value ?? null;

async function signCover(db: ReturnType<typeof adminClient>, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  // 视频文件本身无法作为封面图片渲染，仅签名静态图片/海报路径。
  if (/\.(?:mp4|webm)$/i.test(path)) return null;
  const { data } = await db.storage.from("post-covers").createSignedUrl(path.replace(/^\/+/, ""), 604800);
  return data?.signedUrl ?? null;
}

async function resolvePost(db: ReturnType<typeof adminClient>, id: string, viewerId: string | null): Promise<SharePayload> {
  const { data: post } = await db
    .from("posts")
    .select("id,client_id,title,body_excerpt,body,image_url,channel,content_type,status,author_id,created_at,featured_at,profiles!posts_author_id_fkey(nickname,avatar_url,role),post_media(storage_path,thumbnail_path,retina_thumbnail_path,media_kind,sort_order)")
    .eq("id", id)
    .maybeSingle();

  if (!post) return { ok: false, reason: "not_found" };
  const row = post as unknown as {
    id: string; client_id: number | null; title: string; body_excerpt: string | null; body: string;
    image_url: string | null; channel: string; content_type: string; status: string;
    author_id: string; profiles: { nickname: string; avatar_url: string | null; role: string } | Array<{ nickname: string; avatar_url: string | null; role: string }> | null;
    post_media: Array<{ storage_path: string; thumbnail_path?: string | null; retina_thumbnail_path?: string | null; media_kind?: string | null; sort_order: number }> | null;
  };

  // 访问权限：未公开内容只有作者本人可分享；管理员分享也必须走同一判定。
  if (row.status !== "published" && row.author_id !== viewerId) return { ok: false, reason: "forbidden" };

  const author = first(row.profiles);
  const isAi = row.channel === "ai";
  const sortedMedia = (row.post_media ?? []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const isFormalVideoItem = (m: { storage_path: string; media_kind?: string | null }) =>
    m.media_kind !== "live_photo" && (m.media_kind === "video" || /\.(?:mp4|webm|mov|m4v)$/i.test(m.storage_path));
  const isVideoMedia = sortedMedia.some(isFormalVideoItem);
  const isVideo = /video/i.test(row.content_type || "") || (isVideoMedia && !sortedMedia.some((m) => !isFormalVideoItem(m)));
  const firstImage = sortedMedia.find((m) => !isFormalVideoItem(m));
  const firstVideo = sortedMedia.find(isFormalVideoItem);
  const livePhotoCount = sortedMedia.filter((m) => m.media_kind === "live_photo").length;
  const coverPath = firstImage?.thumbnail_path || firstImage?.retina_thumbnail_path || firstImage?.storage_path || firstVideo?.thumbnail_path || firstVideo?.retina_thumbnail_path || null;
  const body = (row.body || "").replace(/\s+/g, " ").trim();
  const cover = row.image_url || (await signCover(db, coverPath));

  const card: ShareCard = {
    protocolVersion: SHARE_PROTOCOL_VERSION,
    resourceType: isAi ? "ai_resource" : isVideo ? "video" : "post",
    resourceId: row.id,
    url: canonicalPostLink(row.client_id ?? row.id),
    snapshot: {
      title: row.title,
      summary: body.slice(0, 120) || null,
      cover,
      author: author?.nickname ?? null,
      authorId: row.author_id,
      badge: isAi ? "AI 资源" : livePhotoCount > 0 ? "实况" : null,
      meta: isAi ? row.content_type || null : isVideo ? "视频" : livePhotoCount > 0 ? `${livePhotoCount} 张实况` : null,
      durationSec: null,
      count: null,
      verified: author?.role === "admin" || author?.role === "content_manager",
    },
  };
  return { ok: true, card };
}

async function resolveSeries(db: ReturnType<typeof adminClient>, id: string, viewerId: string | null): Promise<SharePayload> {
  const { data } = await db
    .from("post_series")
    .select("id,title,description,cover_url,creator_id,review_status,is_public,profiles!post_series_creator_id_fkey(nickname,role)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { ok: false, reason: "not_found" };
  const row = data as unknown as {
    id: string; title: string; description: string; cover_url: string | null;
    creator_id: string; review_status: string; is_public: boolean;
    profiles: { nickname: string; role: string } | Array<{ nickname: string; role: string }> | null;
  };
  if ((row.review_status !== "approved" || !row.is_public) && row.creator_id !== viewerId) {
    return { ok: false, reason: "forbidden" };
  }
  const { count } = await db
    .from("posts")
    .select("id", { count: "exact", head: true })
    .eq("series_id", id)
    .eq("status", "published");
  const author = first(row.profiles);
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "series",
      resourceId: row.id,
      url: canonicalSeriesLink(row.id),
      snapshot: {
        title: row.title,
        summary: (row.description || "").slice(0, 120) || null,
        cover: row.cover_url,
        author: author?.nickname ?? null,
        authorId: row.creator_id,
        badge: "合集",
        meta: count ? `${count} 篇作品` : null,
        durationSec: null,
        count: count ?? 0,
        verified: author?.role === "admin" || author?.role === "content_manager",
      },
    },
  };
}

async function resolveProduct(db: ReturnType<typeof adminClient>, id: string, viewerId: string | null): Promise<SharePayload> {
  const { data } = await db
    .from("store_products")
    .select("id,title,summary,description,cover_url,price_points,kind,status,creator_id,profiles!store_products_creator_id_fkey(nickname,role)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { ok: false, reason: "not_found" };
  const row = data as unknown as {
    id: string; title: string; summary: string | null; description: string | null; cover_url: string | null;
    price_points: number; kind: string; status: string; creator_id: string;
    profiles: { nickname: string; role: string } | Array<{ nickname: string; role: string }> | null;
  };
  const { data: profile } = viewerId ? await db.from("profiles").select("role").eq("id", viewerId).maybeSingle() : { data: null };
  const isStaff = profile?.role === "admin";
  if (row.status !== "on_sale" && row.creator_id !== viewerId && !isStaff) return { ok: false, reason: "forbidden" };
  const author = first(row.profiles);
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "product",
      resourceId: row.id,
      url: canonicalProductLink(row.id),
      snapshot: {
        title: row.title,
        summary: (row.summary || row.description || "").replace(/\s+/g, " ").slice(0, 120) || null,
        cover: row.cover_url,
        author: author?.nickname ?? null,
        authorId: row.creator_id,
        badge: "HEIKA 商城",
        meta: `${Number(row.price_points || 0)} 积分`,
        durationSec: null,
        count: null,
        verified: author?.role === "admin" || author?.role === "content_manager",
      },
    },
  };
}

async function resolveProfile(db: ReturnType<typeof adminClient>, id: string, viewerId: string | null): Promise<SharePayload> {
  const { data } = await db
    .from("profiles")
    .select("id,nickname,avatar_url,bio,role")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { ok: false, reason: "not_found" };
  const row = data as unknown as { id: string; nickname: string; avatar_url: string | null; bio: string | null; role: string };
  if (await isBlockedEither(db, viewerId, id)) return { ok: false, reason: "forbidden" };
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "profile",
      resourceId: row.id,
      url: canonicalProfileLink(row.id),
      snapshot: {
        title: row.nickname || "探索者",
        summary: (row.bio || "").slice(0, 80) || null,
        cover: row.avatar_url,
        author: row.nickname || "探索者",
        authorId: row.id,
        badge: null,
        meta: null,
        durationSec: null,
        count: null,
        // 认证状态由服务端角色决定，客户端不可伪造
        verified: row.role === "admin" || row.role === "content_manager",
      },
    },
  };
}


async function resolveApp(db: ReturnType<typeof adminClient>, id: string): Promise<SharePayload> {
  const { data: app } = await db
    .from("apps")
    .select("id,slug,status,pricing_type,public_revision_id,developer_id,developers(display_name,verified)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!app) return { ok: false, reason: "not_found" };
  if (app.status !== "published" || !app.public_revision_id) return { ok: false, reason: "forbidden" };
  const [{ data: rev }, { data: links }] = await Promise.all([
    db.from("app_revisions").select("name,tagline,description,icon_url,cover_url").eq("id", app.public_revision_id).maybeSingle(),
    db.from("app_product_links").select("store_products(price_points,status)").eq("app_id", app.id).eq("active", true),
  ]);
  if (!rev) return { ok: false, reason: "not_found" };
  const dev = first(app.developers as { display_name?: string; verified?: boolean } | Array<{ display_name?: string; verified?: boolean }> | null);
  const prices = (links ?? [])
    .map((l) => first(l.store_products as { price_points?: number; status?: string } | Array<{ price_points?: number; status?: string }> | null))
    .filter((p): p is { price_points: number; status: string } => Boolean(p && p.status === "on_sale"))
    .map((p) => Number(p.price_points || 0));
  const meta = prices.length ? `${Math.min(...prices)} 黑卡币` : app.pricing_type === "free" ? "免费获取" : "HEIKA APPS";
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "app",
      resourceId: app.id,
      url: canonicalAppLink(app.slug),
      snapshot: {
        title: rev.name,
        summary: (rev.tagline || rev.description || "").replace(/\s+/g, " ").slice(0, 120) || null,
        cover: rev.cover_url || rev.icon_url || null,
        author: dev?.display_name ?? "独立开发者",
        authorId: null,
        badge: "HEIKA APPS",
        meta,
        durationSec: null,
        count: null,
        verified: Boolean(dev?.verified),
      },
    },
  };
}

async function resolveDeveloper(db: ReturnType<typeof adminClient>, id: string): Promise<SharePayload> {
  const { data: dev } = await db
    .from("developers")
    .select("id,slug,display_name,bio,avatar_url,verified,status")
    .eq("id", id)
    .maybeSingle();
  if (!dev) return { ok: false, reason: "not_found" };
  if (dev.status !== "active") return { ok: false, reason: "forbidden" };
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "developer",
      resourceId: dev.id,
      url: canonicalDeveloperLink(dev.slug),
      snapshot: {
        title: dev.display_name,
        summary: (dev.bio || "").slice(0, 100) || null,
        cover: dev.avatar_url || null,
        author: dev.display_name,
        authorId: null,
        badge: "HEIKA 开发者",
        meta: dev.verified ? "已认证开发者" : null,
        durationSec: null,
        count: null,
        verified: Boolean(dev.verified),
      },
    },
  };
}

async function isBlockedEither(db: ReturnType<typeof adminClient>, a: string | null, b: string): Promise<boolean> {
  if (!a) return false;
  const { data } = await db
    .from("user_blocks")
    .select("owner_id")
    .or(`and(owner_id.eq.${a},blocked_id.eq.${b}),and(owner_id.eq.${b},blocked_id.eq.${a})`)
    .limit(1);
  return Boolean(data?.length);
}

async function resolveTopic(db: ReturnType<typeof adminClient>, key: string): Promise<SharePayload> {
  const cleaned = decodeURIComponent(key || "").trim().replace(/^#+/, "");
  if (!cleaned) return { ok: false, reason: "invalid" };
  const query = /^\d+$/.test(cleaned)
    ? db.from("interest_tags").select("id,name,active").eq("id", Number(cleaned)).eq("active", true).maybeSingle()
    : db.from("interest_tags").select("id,name,active").ilike("name", cleaned).eq("active", true).maybeSingle();
  const { data: tag } = await query;
  if (!tag) return { ok: false, reason: "not_found" };
  const topicId = Number((tag as { id: number }).id);
  const topicName = String((tag as { name: string }).name);
  const [coverRes, countRes] = await Promise.all([
    db.from("topic_covers").select("cover_url,description").eq("topic_id", topicId).maybeSingle(),
    db.from("post_topics").select("post_id,posts!inner(status)", { count: "exact", head: true }).eq("topic_id", topicId).eq("posts.status", "published"),
  ]);
  const cover = (!coverRes.error && coverRes.data ? coverRes.data.cover_url : null) as string | null;
  const description = (!coverRes.error && coverRes.data ? coverRes.data.description : null) as string | null;
  const postCount = typeof countRes.count === "number" ? countRes.count : 0;
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "topic",
      resourceId: String(topicId),
      url: canonicalTopicLink(topicName),
      snapshot: {
        title: `#${topicName}`,
        summary: description || null,
        cover,
        author: null,
        authorId: null,
        badge: "话题",
        meta: `${postCount} 篇内容`,
        durationSec: null,
        count: postCount,
        verified: false,
      },
    },
  };
}

async function resolveComment(db: ReturnType<typeof adminClient>, id: string, viewerId: string | null): Promise<SharePayload> {
  const { data: comment } = await db
    .from("comments")
    .select("id,post_id,author_id,body,status,deleted_at")
    .eq("id", id)
    .maybeSingle();
  if (!comment || comment.status !== "visible" || comment.deleted_at) {
    return { ok: false, reason: "not_found" };
  }
  const [{ data: author }, { data: post }] = await Promise.all([
    db.from("profiles").select("id,nickname,avatar_url,role").eq("id", comment.author_id).maybeSingle(),
    db
      .from("posts")
      .select("id,client_id,title,image_url,status,author_id,post_media(storage_path,thumbnail_path,retina_thumbnail_path,sort_order)")
      .eq("id", comment.post_id)
      .maybeSingle(),
  ]);
  if (!post) return { ok: false, reason: "not_found" };
  const postRow = post as unknown as {
    id: string; client_id: number | null; title: string; image_url: string | null; status: string; author_id: string;
    post_media: Array<{ storage_path: string; thumbnail_path?: string | null; retina_thumbnail_path?: string | null; sort_order: number }> | null;
  };
  if (postRow.status !== "published" && postRow.author_id !== viewerId) {
    return { ok: false, reason: "forbidden" };
  }
  const sortedMedia = (postRow.post_media ?? []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const firstImage = sortedMedia.find((m) => !/\.(?:mp4|webm)$/i.test(m.storage_path));
  const firstVideo = sortedMedia.find((m) => /\.(?:mp4|webm)$/i.test(m.storage_path));
  const coverPath = firstVideo?.thumbnail_path || firstVideo?.retina_thumbnail_path || firstImage?.thumbnail_path || firstImage?.retina_thumbnail_path || firstImage?.storage_path || null;
  const cover = postRow.image_url || (await signCover(db, coverPath));
  const authorName = (author as { nickname?: string | null } | null)?.nickname?.trim() || "黑卡成员";
  const authorRole = (author as { role?: string | null } | null)?.role || "";
  const rawBody = String(comment.body || "").replace(/\s+/g, " ").trim();
  const excerpt = rawBody.length > 72 ? `${rawBody.slice(0, 72)}…` : rawBody;
  const postTitle = String(postRow.title || "视频").trim();
  const startKey = postRow.client_id ?? postRow.id;
  return {
    ok: true,
    card: {
      protocolVersion: SHARE_PROTOCOL_VERSION,
      resourceType: "comment",
      resourceId: comment.id,
      url: canonicalVideoCommentLink(startKey, comment.id),
      snapshot: {
        title: `「${authorName}」${excerpt || "发表了评论"}`,
        summary: `来自《${postTitle}》`,
        cover,
        author: authorName,
        authorId: comment.author_id,
        badge: "视频评论",
        meta: "视频评论",
        durationSec: null,
        count: null,
        verified: authorRole === "admin" || authorRole === "content_manager",
      },
    },
  };
}

/** 构建分享卡片（发送时调用） */
export async function buildShareCard(
  input: { resourceType: ShareResourceType; resourceId: string },
  viewerId: string,
): Promise<SharePayload> {
  const db = adminClient();
  const payload = await (async (): Promise<SharePayload> => {
    switch (input.resourceType) {
      case "post":
      case "video":
      case "ai_resource":
        return resolvePost(db, input.resourceId, viewerId);
      case "comment":
        return resolveComment(db, input.resourceId, viewerId);
      case "series":
        return resolveSeries(db, input.resourceId, viewerId);
      case "profile":
        return resolveProfile(db, input.resourceId, viewerId);
      case "product":
        return resolveProduct(db, input.resourceId, viewerId);
      case "app":
        return resolveApp(db, input.resourceId);
      case "developer":
        return resolveDeveloper(db, input.resourceId);
      case "topic":
        return resolveTopic(db, input.resourceId);
      default:
        return { ok: false, reason: "unsupported" };
    }
  })();
  return payload.ok ? { ok: true, card: cleanCard(payload.card) } : payload;
}

/**
 * 读取时复核：卡片快照可能已过期。
 * 不可访问时返回不可访问占位，只保留“内容不可见”这一事实。
 */
export async function revalidateCard(
  card: ShareCard,
  viewerId: string | null,
): Promise<ShareCard | { unavailable: true; reason: string }> {
  const fresh = await buildShareCard({ resourceType: card.resourceType, resourceId: card.resourceId }, viewerId ?? "");
  if (!fresh.ok) return { unavailable: true, reason: fresh.reason };
  return fresh.card;
}

export function unavailablePlaceholder(): ShareCard {
  return {
    protocolVersion: SHARE_PROTOCOL_VERSION,
    resourceType: "post",
    resourceId: "",
    url: "",
    snapshot: {
      title: "内容不可访问",
      summary: "该内容已被删除、下架或你没有访问权限。",
      cover: null,
      author: null,
      authorId: null,
      badge: null,
      meta: null,
      durationSec: null,
      count: null,
      verified: false,
    },
  };
}
