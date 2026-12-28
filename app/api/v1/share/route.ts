import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, jsonBody, respond, uuid } from "@/lib/server/api";
import { canonicalAppLink, canonicalDeveloperLink, canonicalPostLink, canonicalProductLink, canonicalSeriesLink, canonicalProfileLink, canonicalTopicLink, parseOfficialLink } from "@/lib/server/trust/links";
import { buildShareCard, hideShareSummary, type ShareResourceType } from "@/lib/server/trust/share";
import { assessMessage, toEventRow } from "@/lib/server/trust/engine";
import { loadSafetyPrefs } from "@/lib/server/trust/prefs";

/**
 * 站内分享
 * GET  ?url=<link>            解析站内链接为分享卡片预览
 * GET  ?view=contacts&q=      最近会话 + 可搜索联系人（遵守屏蔽与私信权限）
 * POST action=send            批量发送（逐个返回真实结果，失败可单独重试）
 */

type Contact = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  conversation_id: string | null;
  verified: boolean;
  blocked: boolean;
  can_message: boolean;
};

/** 确定性 UUID：同一幂等键在重试时得到同一 nonce，数据库层面防重复 */
function deterministicUuid(seed: string): string {
  const hash = createHash("sha1").update(seed).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 发送者与接收者关系：分享同样遵守陌生人请求限制。 */
async function relationshipOf(db: ReturnType<typeof adminClient>, me: string, peer: string): Promise<"mutual" | "following" | "stranger"> {
  if (me === peer) return "mutual";
  const { data } = await db.from("creator_follows")
    .select("follower_id,creator_id")
    .or(`and(follower_id.eq.${me},creator_id.eq.${peer}),and(follower_id.eq.${peer},creator_id.eq.${me})`);
  const rows = data ?? [];
  const iFollow = rows.some((row) => row.follower_id === me);
  const followsMe = rows.some((row) => row.follower_id === peer);
  if (iFollow && followsMe) return "mutual";
  if (followsMe) return "following";
  return "stranger";
}

async function contactsFor(db: ReturnType<typeof adminClient>, me: string, term: string): Promise<Contact[]> {  const { data: conversations } = await db
    .from("dm_conversations")
    .select("id,user_a,user_b,created_at")
    .or(`user_a.eq.${me},user_b.eq.${me}`)
    .order("created_at", { ascending: false })
    .limit(40);
  const list = conversations ?? [];
  const peerIds = [...new Set(list.map((row) => (row.user_a === me ? row.user_b : row.user_a)))];
  const convByPeer = new Map(list.map((row) => [row.user_a === me ? row.user_b : row.user_a, row.id]));

  let profileRows: Array<{ id: string; nickname: string; avatar_url: string | null; role: string }> = [];
  if (term) {
    const { data } = await db
      .from("profiles")
      .select("id,nickname,avatar_url,role")
      .ilike("nickname", `%${term.replace(/[\\%_]/g, "\\$&")}%`)
      .neq("id", me)
      .limit(12);
    profileRows = (data ?? []) as typeof profileRows;
  } else if (peerIds.length) {
    const { data } = await db.from("profiles").select("id,nickname,avatar_url,role").in("id", peerIds);
    profileRows = (data ?? []) as typeof profileRows;
    // 最近会话顺序优先
    const order = new Map(peerIds.map((id, index) => [id, index]));
    profileRows.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }
  if (!profileRows.length) return [];

  const ids = profileRows.map((row) => row.id);
  // 双向屏蔽要分两次查：一次查我屏蔽了谁，一次查谁屏蔽了我，不能用 or 混在一起。
  const [{ data: blocks }, { data: blockedByPeers }, { data: prefs }] = await Promise.all([
    db.from("user_blocks").select("blocked_id").eq("owner_id", me).in("blocked_id", ids),
    db.from("user_blocks").select("owner_id").eq("blocked_id", me).in("owner_id", ids),
    db.from("browsing_preferences").select("user_id,dm_permission,stranger_request").in("user_id", ids),
  ]);
  const blockedByMe = new Set((blocks ?? []).map((row) => row.blocked_id));
  const blockedMe = new Set((blockedByPeers ?? []).map((row) => row.owner_id));
  const prefBy = new Map((prefs ?? []).map((row) => [row.user_id, row]));

  return profileRows.map((row) => {
    const pref = prefBy.get(row.id);
    const blocked = blockedByMe.has(row.id) || blockedMe.has(row.id);
    const permission = pref?.dm_permission ?? "everyone";
    // 互关/仅关注需要精确判定；这里只做入口可达性，最终仍由服务端发送时校验。
    const canMessage = !blocked && permission !== "nobody";
    return {
      id: row.id,
      nickname: row.nickname || "探索者",
      avatar_url: row.avatar_url,
      conversation_id: convByPeer.get(row.id) ?? null,
      verified: row.role === "admin" || row.role === "content_manager",
      blocked,
      can_message: canMessage,
    };
  });
}

type PickerRow = {
  id: string;
  title: string;
  excerpt: string | null;
  cover: string | null;
  authorId: string | null;
  kind: "post" | "ai_resource" | "series";
  meta: string | null;
};

/**
 * 资源选择器数据源。
 * 只返回当前账号可见的资源；私人收藏/点赞/历史仅本人可读，来源列表不会写入消息。
 */
async function resourcesFor(
  db: ReturnType<typeof adminClient>,
  me: string,
  category: string,
  term: string,
  page: number,
  limit: number,
): Promise<{ items: Array<PickerRow & { type: "post" | "ai_resource" | "series"; author: string | null }>; has_more: boolean; next_page: number | null }> {
  const from = (page - 1) * limit;
  const like = term ? `%${term.replace(/[\\%_]/g, "\\$&")}%` : "";
  const rows: PickerRow[] = [];

  const postSelect = "id,title,body_excerpt,image_url,content_type,channel,author_id,updated_at";

  if (category === "works" || category === "ai") {
    let query = db.from("posts").select(postSelect)
      .eq("author_id", me).eq("status", "published")
      .order("updated_at", { ascending: false }).range(from, from + limit);
    if (category === "ai") query = query.eq("channel", "ai");
    if (like) query = query.ilike("title", like);
    const { data } = await query;
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      rows.push({
        id: String(row.id),
        title: String(row.title || "未命名作品"),
        excerpt: (row.body_excerpt as string | null) ?? null,
        cover: (row.image_url as string | null) ?? null,
        authorId: String(row.author_id),
        kind: String(row.channel) === "ai" ? "ai_resource" : "post",
        meta: String(row.content_type || "") || null,
      });
    }
  } else if (category === "series") {
    let query = db.from("post_series").select("id,title,description,cover_url,creator_id,updated_at")
      .eq("creator_id", me).order("updated_at", { ascending: false }).range(from, from + limit);
    if (like) query = query.ilike("title", like);
    const { data } = await query;
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      rows.push({
        id: String(row.id),
        title: String(row.title || "未命名合集"),
        excerpt: (row.description as string | null) ?? null,
        cover: (row.cover_url as string | null) ?? null,
        authorId: String(row.creator_id),
        kind: "series",
        meta: "合集",
      });
    }
  } else {
    // bookmarks / likes / history 三张关系表统一映射到公开作品。
    const table = category === "bookmarks" ? "bookmarks" : "user_interactions";
    let query = db.from(table).select("post_id,posts!inner(id,title,body_excerpt,image_url,content_type,channel,author_id,status)")
      .eq("user_id", me).eq("posts.status", "published");
    if (category === "likes") query = query.eq("liked", true);
    if (category === "history") query = query.not("viewed_at", "is", null);
    if (like) query = query.ilike("posts.title", like);
    query = category === "history"
      ? query.order("viewed_at", { ascending: false }).range(from, from + limit)
      : query.order("post_id", { ascending: true }).range(from, from + limit);
    const { data } = await query;
    for (const relation of (data ?? []) as Array<Record<string, unknown>>) {
      const post = relation.posts as Record<string, unknown> | Array<Record<string, unknown>> | null;
      const row = Array.isArray(post) ? post[0] : post;
      if (!row) continue;
      rows.push({
        id: String(row.id),
        title: String(row.title || "未命名作品"),
        excerpt: (row.body_excerpt as string | null) ?? null,
        cover: (row.image_url as string | null) ?? null,
        authorId: String(row.author_id),
        kind: String(row.channel) === "ai" ? "ai_resource" : "post",
        meta: String(row.content_type || "") || null,
      });
    }
  }

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  const authorIds = [...new Set(items.map((row) => row.authorId).filter((id): id is string => Boolean(id)))];
  const authors = authorIds.length
    ? await db.from("profiles").select("id,nickname").in("id", authorIds)
    : { data: [] };
  const names = new Map((authors.data ?? []).map((row) => [row.id as string, row.nickname as string]));
  return {
    items: items.map((row) => ({
      ...row,
      type: row.kind,
      author: row.authorId ? names.get(row.authorId) ?? null : null,
    })),
    has_more: hasMore,
    next_page: hasMore ? page + 1 : null,
  };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const me = user!.id;
    const db = adminClient();
    const p = req.nextUrl.searchParams;

    if (p.get("view") === "contacts") {
      const term = (p.get("q") || "").trim().slice(0, 30);
      return { items: await contactsFor(db, me, term) };
    }

    if (p.get("view") === "resources") {
      const category = String(p.get("category") || "works");
      if (!["works", "bookmarks", "likes", "history", "series", "ai"].includes(category)) {
        throw new ApiError(400, "资源分类无效");
      }
      const term = (p.get("q") || "").trim().slice(0, 40);
      const page = Math.max(1, Math.min(500, Number(p.get("page")) || 1));
      const limit = Math.max(1, Math.min(20, Number(p.get("limit")) || 12));
      return resourcesFor(db, me, category, term, page, limit);
    }

    const raw = p.get("url") || "";
    if (!raw) throw new ApiError(400, "缺少链接");
    const parsed = parseOfficialLink(raw);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };

    // 站内链接直接查内部资源，不抓取公开网页
    let resourceId = parsed.target.kind === "post" || parsed.target.kind === "product" || parsed.target.kind === "series" || parsed.target.kind === "profile"
      ? parsed.target.id
      : parsed.target.kind === "video" && parsed.target.commentId
        ? parsed.target.commentId
        : null;
    const resourceType: ShareResourceType = parsed.target.kind === "post" ? "post"
      : parsed.target.kind === "video" ? (parsed.target.commentId ? "comment" : "video")
        : parsed.target.kind === "series" ? "series"
          : parsed.target.kind === "product" ? "product"
            : parsed.target.kind === "app" ? "app"
              : parsed.target.kind === "developer" ? "developer"
                : parsed.target.kind === "topic" ? "topic" : "profile";

    if (parsed.target.kind === "post" && !resourceId && parsed.target.clientId) {
      const { data } = await db.from("posts").select("id").eq("client_id", parsed.target.clientId).maybeSingle();
      resourceId = (data as { id?: string } | null)?.id ?? null;
    } else if (parsed.target.kind === "video" && !resourceId && parsed.target.start) {
      const startToken = parsed.target.start;
      const query = /^\d{1,12}$/.test(startToken)
        ? db.from("posts").select("id").eq("client_id", Number(startToken)).maybeSingle()
        : db.from("posts").select("id").eq("id", startToken).maybeSingle();
      const { data } = await query;
      resourceId = (data as { id?: string } | null)?.id ?? null;
    } else if (parsed.target.kind === "app") {
      const { data } = await db.from("apps").select("id").eq("slug", parsed.target.slug).maybeSingle();
      resourceId = (data as { id?: string } | null)?.id ?? null;
    } else if (parsed.target.kind === "developer") {
      const { data } = await db.from("developers").select("id").eq("slug", parsed.target.slug).maybeSingle();
      resourceId = (data as { id?: string } | null)?.id ?? null;
    } else if (parsed.target.kind === "topic") {
      const { data } = await db.from("interest_tags").select("id").ilike("name", parsed.target.name.replace(/[\\%_]/g, "\\$&")).eq("active", true).maybeSingle();
      resourceId = data ? String((data as { id: number }).id) : null;
    }
    if (!resourceId) return { ok: false, reason: "not_found" };

    const built = await buildShareCard({ resourceType, resourceId }, me);
    if (!built.ok) return { ok: false, reason: built.reason };
    const fallback = parsed.target.kind === "series" ? canonicalSeriesLink(resourceId)
      : parsed.target.kind === "profile" ? canonicalProfileLink(resourceId)
        : parsed.target.kind === "product" ? canonicalProductLink(resourceId)
          : parsed.target.kind === "app" ? canonicalAppLink(parsed.target.slug)
            : parsed.target.kind === "developer" ? canonicalDeveloperLink(parsed.target.slug)
              : parsed.target.kind === "topic" ? canonicalTopicLink(parsed.target.name) : canonicalPostLink(resourceId);
    return { ok: true, card: built.card, canonical: parsed.target.canonical || fallback };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db: userDb, user } = await context(req);
    const me = user!.id;
    const db = adminClient();
    const body = await jsonBody(req);

    if (body.action !== "send") throw new ApiError(400, "未知的分享操作");

    const resourceType = String(body.resourceType ?? "");
    if (!["post", "video", "comment", "series", "ai_resource", "profile", "product", "app", "developer", "topic"].includes(resourceType)) throw new ApiError(400, "资源类型无效");
    const resourceId = resourceType === "topic"
      ? String(body.resourceId ?? "").trim().replace(/^#+/, "").slice(0, 64)
      : uuid(body.resourceId, "资源");
    if (!resourceId) throw new ApiError(400, "资源无效");

    const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.slice(0, 64) : "";
    const targets = Array.isArray(body.targets) ? body.targets.slice(0, 20) : [];
    if (!targets.length) throw new ApiError(400, "请选择接收对象");

    // 服务端生成卡片；客户端提交的快照一律不使用。
    const built = await buildShareCard({ resourceType: resourceType as ShareResourceType, resourceId }, me);
    if (!built.ok) throw new ApiError(built.reason === "forbidden" ? 403 : 404, built.reason === "forbidden" ? "没有该资源的访问权限" : "资源不存在或已下架");

    const { data: pref } = await db.from("browsing_preferences").select("dm_permission").eq("user_id", me).maybeSingle();
    void pref;
    const prefs = await loadSafetyPrefs(db, me);
    // 开启「加强隐私保护」时，分享卡片隐藏非必要摘要。
    const cardForSend = prefs.enhanced_privacy ? hideShareSummary(built.card) : built.card;

    const results: Array<{ peerId: string; conversationId: string | null; ok: boolean; messageId?: string; error?: string }> = [];

    for (const target of targets) {
      const peerId = typeof target?.peerId === "string" ? target.peerId : "";
      if (!/^[0-9a-f-]{36}$/i.test(peerId) || peerId === me) {
        results.push({ peerId, conversationId: null, ok: false, error: "接收对象无效" });
        continue;
      }
      try {
        // 屏蔽与权限：与私信发送使用同一套服务端判定
        const { data: blocked } = await db.from("user_blocks").select("owner_id")
          .or(`and(owner_id.eq.${me},blocked_id.eq.${peerId}),and(owner_id.eq.${peerId},blocked_id.eq.${me})`).limit(1);
        if (blocked?.length) throw new ApiError(403, "对方已屏蔽你或你已屏蔽对方");

        const { data: allowed, error: permError } = await db.rpc("dm_permission_allows", { sender: me, recipient: peerId });
        if (permError) throw new ApiError(503, "权限校验失败");
        if (allowed === false) throw new ApiError(403, "对方暂不接受你的私信");

        const [userA, userB] = me < peerId ? [me, peerId] : [peerId, me];
        let conversationId: string | null = null;
        const { data: existing } = await db.from("dm_conversations").select("id")
          .eq("user_a", userA).eq("user_b", userB).maybeSingle();
        if (existing?.id) conversationId = existing.id;
        else {
          // 分享不能绕过「陌生人消息请求」：未互关且对方开启请求区时，必须先在私信页发起请求。
          const relationship = await relationshipOf(db, me, peerId);
          const { data: recipientPref } = await db.from("browsing_preferences")
            .select("stranger_request").eq("user_id", peerId).maybeSingle();
          if (recipientPref?.stranger_request && relationship === "stranger") {
            throw new ApiError(403, "对方开启了消息请求，请先在私信页发起请求");
          }
          const { data: created, error } = await db.from("dm_conversations")
            .insert({ user_a: userA, user_b: userB }).select("id").single();
          if (error || !created) throw new ApiError(503, "会话创建失败");
          conversationId = created.id;
        }

        const skipCommentCardRisk = resourceType === "comment" && !note;
        const baseScan = {
          body: skipCommentCardRisk ? "" : note, kind: "text", senderId: me, recipientId: peerId,
          conversationId: conversationId ?? undefined, relationship: await relationshipOf(db, me, peerId), officialShare: true,
        };
        const rawAssessment = assessMessage(baseScan);
        const assessment = assessMessage({ ...baseScan, prefs });
        if (assessment.requiresConfirm) throw new ApiError(403, "分享留言包含高风险内容，请修改后再发送");

        const nonce = deterministicUuid(`${me}:${peerId}:${resourceId}:${idempotencyKey || note}`);
        const { data: message, error } = await userDb.rpc("dm_send_v2", {
          room: conversationId,
          content: note || `分享了《${String(cardForSend.snapshot?.title || "内容").slice(0, 60)}》`,
          nonce,
          reply: null,
          kind: resourceType === "series" ? "series_share" : resourceType === "profile" || resourceType === "developer" ? "profile_share" : resourceType === "ai_resource" ? "ai_resource" : resourceType === "product" ? "product_share" : "post_share",
          meta: { share: cardForSend, note, caption_fallback: !note },
        });
        if (error) {
          console.error("[share dm_send_v2]", error);
          results.push({ peerId, conversationId, ok: false, error: "发送失败，请稍后重试" });
          continue;
        }
        const messageId = (message as { id?: string } | null)?.id ?? nonce;
        if (rawAssessment.level > 0) {
          const event = toEventRow(rawAssessment, {
            conversationId, messageId, senderId: me, recipientId: peerId,
          });
          const { data: riskRow } = event
            ? await db.from("risk_events").upsert(event, { onConflict: "event_key", ignoreDuplicates: false }).select("id").maybeSingle()
            : { data: null };
          await db.from("dm_messages").update({
            risk_level: rawAssessment.level,
            risk_categories: rawAssessment.categories,
            risk_event_id: (riskRow as { id?: string } | null)?.id ?? null,
            risk_rule_version: rawAssessment.ruleVersion,
          }).eq("id", messageId);
        }
        results.push({ peerId, conversationId, ok: true, messageId });
      } catch (error) {
        if (!(error instanceof ApiError)) console.error("[share send]", error);
        results.push({ peerId, conversationId: null, ok: false, error: error instanceof ApiError ? error.message : "发送失败" });
      }
    }

    const succeeded = results.filter((item) => item.ok).length;
    return { results, succeeded, failed: results.length - succeeded };
  });
}
