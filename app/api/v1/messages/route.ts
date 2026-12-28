import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, jsonBody, respond, uuid } from "@/lib/server/api";
import { requireFeature } from "@/lib/server/feature-flags";
import { requireAbility } from "@/lib/server/account-limits";
import { assessMessage, toEventRow } from "@/lib/server/trust/engine";
import { buildShareCard, hideShareSummary, revalidateCard, unavailablePlaceholder, type ShareCard } from "@/lib/server/trust/share";
import { scanOutgoing } from "@/lib/server/trust/secrets";
import { isRiskCategoryEnabled, loadSafetyPrefs } from "@/lib/server/trust/prefs";
import type { SafetyPrefs } from "@/lib/server/trust/types";
import { maybeCleanupExpiredDmMedia, resolveDmSenderPolicy } from "@/lib/server/dm-retention";
import { dmKindFromName, dmKindLabel, formatDmBytes } from "@/lib/dm-files";

type Conversation = { id: string; user_a: string; user_b: string; created_at: string };

/** 撤回窗口：3 分钟。多给 5 秒容差，抵掉网络往返与客户端倒计时误差。 */
const RECALL_WINDOW_MS = 180_000;
const RECALL_GRACE_MS = 5_000;
const DM_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
let lastDmCleanupTriggerAt = 0;

function triggerExpiredDmCleanup() {
  const now = Date.now();
  if (now - lastDmCleanupTriggerAt < DM_CLEANUP_INTERVAL_MS) return;
  lastDmCleanupTriggerAt = now;
  void maybeCleanupExpiredDmMedia().catch(() => {});
}

const SHARE_KINDS = new Set(["work", "profile", "profile_share", "collection_share", "post_share", "series_share", "product_share", "user_share", "ai_resource", "collection"]);

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function peerOf(conversation: Conversation, userId: string) {
  return conversation.user_a === userId ? conversation.user_b : conversation.user_a;
}

/** 发送者与接收者的关系：用于风险置信度与陌生人策略 */
async function relationshipOf(db: ReturnType<typeof adminClient>, me: string, peer: string): Promise<"self" | "mutual" | "following" | "stranger"> {
  if (me === peer) return "self";
  const { data } = await db
    .from("creator_follows")
    .select("follower_id,creator_id")
    .or(`and(follower_id.eq.${me},creator_id.eq.${peer}),and(follower_id.eq.${peer},creator_id.eq.${me})`);
  const rows = data ?? [];
  const iFollow = rows.some((row) => row.follower_id === me);
  const followsMe = rows.some((row) => row.follower_id === peer);
  if (iFollow && followsMe) return "mutual";
  if (followsMe) return "following";
  return "stranger";
}

/** 记录风险事件（去重），返回事件 id；正文与完整凭证不落库 */
async function recordRisk(
  db: ReturnType<typeof adminClient>,
  assessment: ReturnType<typeof assessMessage>,
  ids: { conversationId?: string | null; messageId?: string | null; requestId?: string | null; senderId?: string | null; recipientId?: string | null },
): Promise<string | null> {
  const row = toEventRow(assessment, ids);
  if (!row) return null;
  const { data } = await db
    .from("risk_events")
    .upsert(row, { onConflict: "event_key", ignoreDuplicates: false })
    .select("id")
    .maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

/** 分享卡片读取复核：不可访问时替换为占位，绝不返回旧快照 */
async function hydrateShare(
  metadata: Record<string, unknown> | null,
  viewerId: string,
  hideSummary = false,
): Promise<Record<string, unknown> | null> {
  const share = metadata && typeof metadata.share === "object" ? (metadata.share as ShareCard) : null;
  if (!share) return metadata;
  const fresh = await revalidateCard(share, viewerId);
  const card = "unavailable" in fresh ? unavailablePlaceholder() : fresh;
  return { ...metadata, share: hideSummary ? hideShareSummary(card) : card };
}

/**
 * 按查看者的安全提醒开关过滤历史消息/请求里的风险字段。
 * 关闭对应类别开关后，该查看者不再看到此类提醒（也不会触发接收弹窗）；
 * 加强隐私保护开启时，把轻提醒（L1）展示为中风险（L2）以提前弹窗。
 */
function filterRiskForViewer<T extends Record<string, unknown>>(row: T, prefs: SafetyPrefs): T {
  const rawLevel = Number(row.risk_level ?? 0);
  const categories = Array.isArray(row.risk_categories) ? (row.risk_categories as string[]) : [];
  if (categories.length) {
    const visible = categories.filter((category) => isRiskCategoryEnabled(category, prefs));
    if (!visible.length) {
      return { ...row, risk_level: null, risk_categories: null, risk_event_id: null, safety_flag: null };
    }
    const shownLevel = prefs.enhanced_privacy && rawLevel === 1 ? 2 : rawLevel;
    return { ...row, risk_level: shownLevel, risk_categories: visible };
  }
  if (rawLevel > 0 && prefs.enhanced_privacy && rawLevel === 1) {
    return { ...row, risk_level: 2 };
  }
  return row;
}


async function membership(db: ReturnType<typeof adminClient>, conversationId: string, me: string): Promise<Conversation> {
  const { data: conversation } = await db
    .from("dm_conversations")
    .select("id,user_a,user_b,created_at")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conversation || (conversation.user_a !== me && conversation.user_b !== me)) {
    throw new ApiError(404, "会话不存在");
  }
  return conversation as Conversation;
}


/**
 * GET /api/v1/messages
 * - ?conversation=<id>&before=<ts>  单会话历史（增量/分页）
 * - ?view=settings&conversation=    会话个人设置
 * - ?view=search&q=&conversation=&before=  消息搜索
 * - ?view=media&conversation=&kind=&before=  媒体资源库
 * - ?view=requests                  陌生人消息请求（收到/发出）
 * - ?view=favorites                 消息收藏
 * - ?view=reactions&conversation=   会话内表情回应聚合
 * - ?view=privacy                   私信隐私设置
 * 无参数时返回原生收件箱（保持旧契约）。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db: userDb, user } = await context(req);
    const me = user!.id;
    const db = adminClient();
    triggerExpiredDmCleanup();
    const p = req.nextUrl.searchParams;
    const view = p.get("view") || "";
    const conversationId = p.get("conversation");

    // ---- 会话个人设置 ----
    if (view === "settings" && conversationId) {
      const id = uuid(conversationId, "会话");
      await membership(db, id, me);
      const { data } = await db
        .from("dm_conversation_settings")
        .select("pinned,pinned_at,muted,archived,manual_unread,keep_archived,theme,background_path,bubble_color,font_scale")
        .eq("user_id", me).eq("conversation_id", id).maybeSingle();
      return data ?? {
        pinned: false, pinned_at: null, muted: false, archived: false,
        manual_unread: false, keep_archived: false, theme: null,
        background_path: null, bubble_color: null, font_scale: 1,
      };
    }

    // ---- 消息搜索（服务端 RPC，权限过滤、游标分页）----
    if (view === "search") {
      const q = (p.get("q") || "").trim();
      if (q.length < 1 || q.length > 60) throw new ApiError(400, "搜索关键词须为 1-60 字");
      const before = p.get("before");
      const room = p.get("conversation");
      const { data, error } = await userDb.rpc("dm_search", {
        q,
        room: room ? uuid(room, "会话") : null,
        before: before || null,
        lim: 20,
      });
      if (error) throw new ApiError(503, "搜索失败，请稍后重试");
      return { items: data ?? [] };
    }

    // ---- 媒体资源库 ----
    if (view === "media" && conversationId) {
      const id = uuid(conversationId, "会话");
      await membership(db, id, me);
      const kind = p.get("kind") || "all";
      const before = p.get("before");
      const { data, error } = await userDb.rpc("dm_media_library", {
        room: id, kind, before: before || null, lim: 30,
      });
      if (error) throw new ApiError(503, "资源库加载失败");
      // 图片/视频按会话批量生成短期签名 URL 预览（受存储 RLS 约束）。
      const items = (data ?? []) as Array<{ id: string; media_path?: string | null }>;
      const mediaPaths = [...new Set(items.flatMap((row) => (row.media_path ? [String(row.media_path)] : [])))];
      const signedByPath = new Map<string, string>();
      if (mediaPaths.length) {
        const { data: signedList } = await db.storage.from("heika-chat").createSignedUrls(mediaPaths, 900);
        for (const entry of signedList ?? []) {
          if (entry?.path && entry?.signedUrl) signedByPath.set(entry.path, entry.signedUrl);
        }
      }
      return {
        items: items.map((row) => ({
          ...row,
          url: row.media_path ? (signedByPath.get(String(row.media_path)) ?? null) : null,
        })),
      };
    }

    // ---- 陌生人消息请求 ----
    if (view === "requests") {
      const prefs = await loadSafetyPrefs(db, me);
      const [{ data: received }, { data: sent }] = await Promise.all([
        db.from("dm_requests").select("id,sender_id,recipient_id,body,media_path,safety_flag,status,created_at,risk_level,risk_categories,risk_event_id,risk_rule_version")
          .eq("recipient_id", me).order("created_at", { ascending: false }).limit(100),
        db.from("dm_requests").select("id,sender_id,recipient_id,body,status,created_at")
          .eq("sender_id", me).order("created_at", { ascending: false }).limit(50),
      ]);
      const peerIds = [...new Set([...(received ?? []).map((r) => r.sender_id), ...(sent ?? []).map((r) => r.recipient_id)])];
      const { data: profiles } = peerIds.length
        ? await db.from("profiles").select("id,nickname,avatar_url").in("id", peerIds)
        : { data: [] };
      const pmap = new Map((profiles ?? []).map((x) => [x.id, x]));
      const withPeer = (rows: Array<Record<string, unknown>>, key: string, applyViewerPrefs = false) =>
        (rows ?? []).map((r) => ({ ...(applyViewerPrefs ? filterRiskForViewer(r, prefs) : r), peer: pmap.get(String(r[key])) ?? { id: r[key], nickname: "探索者", avatar_url: null } }));
      return {
        received: withPeer(received as Array<Record<string, unknown>>, "sender_id", true),
        sent: withPeer(sent as Array<Record<string, unknown>>, "recipient_id"),
        pending_count: (received ?? []).filter((r) => r.status === "pending").length,
      };
    }

    // ---- 消息收藏 ----
    if (view === "favorites") {
      const { data, error } = await db
        .from("dm_favorites")
        .select("message_id,created_at,dm_messages(id,conversation_id,sender_id,body,created_at,message_type,media_path,recalled,dm_conversations(user_a,user_b))")
        .eq("user_id", me).order("created_at", { ascending: false }).limit(100);
      if (error) throw new ApiError(503, "收藏加载失败");
      const items = (data ?? []).map((f: Record<string, unknown>) => {
        const m = f.dm_messages as Record<string, unknown> | null;
        const c = m?.dm_conversations as Record<string, unknown> | null;
        const peerId = c ? (c.user_a === me ? c.user_b : c.user_a) : null;
        return { message_id: f.message_id, favorited_at: f.created_at, message: m ? { ...m, dm_conversations: undefined } : null, peer_id: peerId, unavailable: !m || !!m.recalled };
      });
      return { items };
    }

    // ---- 会话内表情回应聚合 ----
    if (view === "reactions" && conversationId) {
      const id = uuid(conversationId, "会话");
      await membership(db, id, me);
      const { data: msgs } = await db.from("dm_messages").select("id").eq("conversation_id", id).limit(500);
      const ids = (msgs ?? []).map((m) => m.id);
      const { data: rows } = ids.length
        ? await db.from("dm_reactions").select("message_id,user_id,emoji").in("message_id", ids)
        : { data: [] };
      return { items: rows ?? [], mine: me };
    }

    // ---- 私信隐私设置 ----
    if (view === "privacy") {
      const { data } = await db
        .from("browsing_preferences")
        .select("dm_permission,read_receipt,typing_indicator,online_visibility,stranger_request,external_contact_notice,privacy_notice,link_protection,harassment_filter,enhanced_privacy")
        .eq("user_id", me).maybeSingle();
      return data ?? {
        dm_permission: "everyone", read_receipt: true, typing_indicator: true, online_visibility: "everyone",
        stranger_request: false, external_contact_notice: true, privacy_notice: true,
        link_protection: true, harassment_filter: true, enhanced_privacy: false,
      };
    }

    // ---- 单会话历史（原生客户端契约，保持不变）----
    if (conversationId) {
      const id = uuid(conversationId, "会话");
      await membership(db, id, me);
      const prefs = await loadSafetyPrefs(db, me);
      const before = p.get("before");
      let query = db
        .from("dm_messages")
        .select("id,conversation_id,sender_id,body,created_at,message_type,media_path,reply_to,edited_at,edit_count,recalled,safety_flag,metadata,risk_level,risk_categories,risk_event_id,risk_rule_version,media_expires_at,media_expired_at,media_kind")
        .eq("conversation_id", id)
        .order("created_at", { ascending: false })
        .limit(51);
      if (before) query = query.lt("created_at", before);
      const { data: rows, error } = await query;
      if (error) throw new ApiError(503, "消息加载失败，请稍后重试");
      const all = rows ?? [];
      // 分享卡片读取复核：权限变化后立即降级为不可访问占位；并按查看者的提醒开关过滤风险字段。
      const items = await Promise.all(all.slice(0, 50).map(async (row) => {
        const filtered = filterRiskForViewer(row as Record<string, unknown>, prefs) as typeof row;
        const metadata = filtered.metadata && typeof filtered.metadata === "object" ? (filtered.metadata as Record<string, unknown>) : null;
        if (!metadata?.share) return filtered;
        return { ...filtered, metadata: await hydrateShare(metadata, me, prefs.enhanced_privacy) };
      }));
      const ordered = items.reverse() as Array<Record<string, unknown>>;
      const mediaRows = ordered.filter((row) => typeof row.media_path === "string" && row.media_path && !row.recalled);
      if (mediaRows.length) {
        const signed = new Map<string, string>();
        await Promise.all(mediaRows.map(async (row) => {
          const { data: signature } = await db.storage
            .from("heika-chat")
            .createSignedUrl(String(row.media_path), 3600);
          if (signature?.signedUrl) signed.set(String(row.id), signature.signedUrl);
        }));
        return {
          items: ordered.map((row) => row.media_path ? { ...row, media_url: signed.get(String(row.id)) ?? null } : row),
          has_more: all.length > 50,
        };
      }
      return { items: ordered, has_more: all.length > 50 };
    }

    // ---- 收件箱：会话列表 + 个人设置 + 摘要 ----
    const { data: conversations, error } = await db
      .from("dm_conversations")
      .select("id,user_a,user_b,created_at")
      .or(`user_a.eq.${me},user_b.eq.${me}`)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new ApiError(503, "会话列表加载失败，请稍后重试");
    const list = (conversations ?? []) as Conversation[];
    if (!list.length) return { items: [] };

    const ids = list.map((row) => row.id);
    const peerIds = [...new Set(list.map((row) => peerOf(row, me)))];
    const [{ data: messages }, { data: reads }, { data: profiles }, { data: awards }, { data: settings }] = await Promise.all([
      db.from("dm_messages").select("conversation_id,sender_id,body,created_at,message_type,safety_flag,recalled")
        .in("conversation_id", ids).order("created_at", { ascending: false }),
      db.from("dm_reads").select("conversation_id,read_at,last_read_message_id").eq("user_id", me).in("conversation_id", ids),
      db.from("profiles").select("id,nickname,avatar_url,bio").in("id", peerIds),
      db.from("user_badge_awards")
        .select("user_id,profile_badge_types!inner(id,label,description,color,active)")
        .in("user_id", peerIds).is("revoked_at", null).eq("profile_badge_types.active", true),
      db.from("dm_conversation_settings")
        .select("conversation_id,pinned,pinned_at,muted,archived,manual_unread,theme,background_path,bubble_color,font_scale")
        .eq("user_id", me).in("conversation_id", ids),
    ]);

    const readAt = new Map((reads ?? []).map((row) => [row.conversation_id, row.read_at as string]));
    const lastMessage = new Map<string, { body: string; created_at: string; message_type?: string; safety_flag?: string }>();
    const unread = new Map<string, number>();
    for (const message of messages ?? []) {
      if (!lastMessage.has(message.conversation_id)) {
        lastMessage.set(message.conversation_id, { body: message.body, created_at: message.created_at, message_type: message.message_type, safety_flag: message.safety_flag });
      }
      if (message.sender_id === me) continue;
      const seen = readAt.get(message.conversation_id);
      if (!seen || new Date(message.created_at) > new Date(seen)) {
        unread.set(message.conversation_id, (unread.get(message.conversation_id) ?? 0) + 1);
      }
    }

    const profileById = new Map((profiles ?? []).map((row) => [row.id, row]));
    const badgesByUser = new Map<string, Array<{ id: string; label: string; description: string; color: string }>>();
    for (const award of awards ?? []) {
      const badge = Array.isArray(award.profile_badge_types) ? award.profile_badge_types[0] : award.profile_badge_types;
      if (!badge || !badge.active) continue;
      const items = badgesByUser.get(award.user_id) || [];
      items.push({ id: badge.id, label: badge.label, description: badge.description, color: badge.color });
      badgesByUser.set(award.user_id, items);
    }
    const settingsByRoom = new Map((settings ?? []).map((s) => [s.conversation_id, s]));
    const items = list
      .filter((row) => !(settingsByRoom.get(row.id)?.archived)) // 归档会话不进普通列表
      .map((row) => {
        const peerId = peerOf(row, me);
        const peer = profileById.get(peerId);
        const last = lastMessage.get(row.id);
        const st = settingsByRoom.get(row.id);
        return {
          conversation_id: row.id,
          peer: {
            id: peerId,
            nickname: peer?.nickname || "探索者",
            avatar_url: peer?.avatar_url ?? null,
            bio: peer?.bio ?? "",
            badges: badgesByUser.get(peerId) || [],
          },
          latest_body: last?.body ?? "",
          latest_type: last?.message_type ?? "text",
          latest_safety: last?.safety_flag ?? null,
          unread: unread.get(row.id) ?? 0,
          created_at: last?.created_at ?? row.created_at,
          pinned: st?.pinned ?? false,
          pinned_at: st?.pinned_at ?? null,
          muted: st?.muted ?? false,
          manual_unread: st?.manual_unread ?? false,
          theme: st?.theme ?? null,
        };
      })
      // 置顶优先（置顶内按最后消息时间倒序），其余按最后消息时间倒序。
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.pinned && a.pinned_at && b.pinned_at) return a.pinned_at < b.pinned_at ? 1 : -1;
        return a.created_at < b.created_at ? 1 : -1;
      });

    return { items };
  });
}

/**
 * POST /api/v1/messages
 * 兼容旧 action: open / send / recall / delete / read
 * 新增 action: send2 / edit / react / favorite / forward / settings /
 *   mark_unread / request_send / request_accept / request_update / privacy
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await requireFeature("dm");
    const { db: userDb, user } = await context(req);
    await requireAbility(user!.id, "dm");
    const me = user!.id;
    const body = await jsonBody(req);
    const action = String(body.action ?? "");
    const db = adminClient();

    if (action === "open") {
      const peer = uuid(body.peer, "用户");
      if (peer === me) throw new ApiError(400, "不能和自己发起私聊");

      // 屏蔽优先于任何私信权限。
      const { data: blocked } = await db.from("user_blocks").select("owner_id")
        .or(`and(owner_id.eq.${me},blocked_id.eq.${peer}),and(owner_id.eq.${peer},blocked_id.eq.${me})`).limit(1);
      if (blocked?.length) throw new ApiError(403, "对方暂不接受私聊");

      const { data: pref } = await db.from("browsing_preferences")
        .select("dm_permission,stranger_request").eq("user_id", peer).maybeSingle();
      const permission = (pref as { dm_permission?: string } | null)?.dm_permission ?? "everyone";
      const relationship = await relationshipOf(db, me, peer);
      if (permission === "nobody") throw new ApiError(403, "对方暂不接受私聊");
      if (permission === "following" && relationship !== "following" && relationship !== "mutual") {
        throw new ApiError(403, "对方只接收关注用户的私信");
      }
      if (permission === "mutual" && relationship !== "mutual") {
        throw new ApiError(403, "对方只接收互相关注用户的私信");
      }

      const [userA, userB] = orderedPair(me, peer);
      const { data: existing } = await db.from("dm_conversations").select("id")
        .eq("user_a", userA).eq("user_b", userB).limit(1).maybeSingle();
      if (existing?.id) return { conversation_id: existing.id };

      // 开启「陌生人请求」的用户：未互关时先走请求流程，不直接建会话。
      if ((pref as { stranger_request?: boolean } | null)?.stranger_request && relationship === "stranger") {
        return { request_required: true, peer };
      }

      const { data: created, error } = await db.from("dm_conversations")
        .insert({ user_a: userA, user_b: userB }).select("id").single();
      if (error || !created) throw new ApiError(503, "会话创建失败，请稍后重试");
      return { conversation_id: created.id };
    }

    // ---- 发送前检测：不落库、不记录正文，只返回分级与脱敏片段 ----
    if (action === "scan") {
      const text = typeof body.content === "string" ? body.content.slice(0, 4000) : "";
      const kind = typeof body.kind === "string" ? body.kind : "text";
      const peer = body.peer ? uuid(body.peer, "用户") : null;
      const relationship = peer ? await relationshipOf(db, me, peer) : undefined;
      const prefs = await loadSafetyPrefs(db, me);
      const assessment = assessMessage({
        body: text, kind, senderId: me, recipientId: peer ?? undefined, relationship, prefs,
      });
      const secretScan = scanOutgoing(text);
      const visibleFindings = secretScan.findings.filter((item) => isRiskCategoryEnabled(item.category, prefs));
      return {
        level: assessment.level,
        categories: assessment.categories,
        primary: assessment.primary,
        notice: assessment.senderNotice,
        requires_confirm: assessment.requiresConfirm,
        redactions: visibleFindings.map((item) => ({ label: item.label, masked: item.masked, severity: item.severity })),
        redacted: secretScan.redacted,
        complete: secretScan.complete,
        rule_version: assessment.ruleVersion,
      };
    }

    // 会话级 action 需要先校验归属。
    const needsRoom = ["send", "send2", "recall", "delete", "edit", "forward", "settings",
      "mark_unread", "react", "favorite", "read", "report_message", "send_image", "send_file", "file_url"].includes(action);
    let conversation: Conversation | null = null;
    if (needsRoom) conversation = await membership(db, uuid(body.conversation, "会话"), me);

    // ---- 发送（旧契约：忽略 nonce，仅服务端生成 id）----
    if (action === "send") {
      const content = typeof body.content === "string" ? body.content.trim() : "";
      if (!content || content.length > 2000) throw new ApiError(400, "消息内容须为 1-2000 字");
      const nonce = typeof body.nonce === "string" && /^[0-9a-f-]{36}$/i.test(body.nonce) ? body.nonce : crypto.randomUUID();
      const { data: row, error } = await userDb.rpc("dm_send_v2", {
        room: conversation!.id, content, nonce: crypto.randomUUID(), reply: null,
        kind: "text", meta: {},
      });
      if (error) throw new ApiError(400, error.message || "消息发送失败");
      // nonce 仅为客户端幂等提示，正式消息 id 由服务端确定；回传 nonce 供客户端替换乐观气泡。
      await userDb.rpc("dm_mark_read_v2", { room: conversation!.id, last_message: null });
      return { ...row, client_nonce: nonce };
    }

    // ---- 发送 v2：幂等 + 引用 + 内容类型 + 风险判定 ----
    if (action === "send2") {
      const content = typeof body.content === "string" ? body.content.trim() : "";
      const kind = SHARE_KINDS.has(String(body.kind)) || ["text", "image", "video", "file"].includes(String(body.kind))
        ? String(body.kind)
        : "text";
      if (kind === "text" && (!content || content.length > 2000)) throw new ApiError(400, "消息内容须为 1-2000 字");
      const nonce = uuid(body.nonce ?? crypto.randomUUID(), "客户端消息标识");
      const reply = body.reply ? uuid(body.reply, "引用消息") : null;
      const rawMeta = body.meta && typeof body.meta === "object" ? (body.meta as Record<string, unknown>) : {};
      const meta: Record<string, unknown> = {};
      if (typeof rawMeta.note === "string") meta.note = rawMeta.note.slice(0, 2000);
      if (rawMeta.caption_fallback === true) meta.caption_fallback = true;
      const peer = peerOf(conversation!, me);
      const prefs = await loadSafetyPrefs(db, me);

      // 结构化分享：快照由服务端生成，客户端提交的标题/封面一律忽略。
      let shareCard: ShareCard | null = null;
      if (SHARE_KINDS.has(kind)) {
        const raw = rawMeta.share as { resourceType?: string; resourceId?: string } | undefined;
        const resourceType = raw?.resourceType;
        const resourceId = raw?.resourceId;
        if (!resourceType || !resourceId || !["post", "video", "series", "ai_resource", "profile", "product"].includes(resourceType)) {
          throw new ApiError(400, "分享资源参数无效");
        }
        const built = await buildShareCard({ resourceType: resourceType as ShareCard["resourceType"], resourceId: uuid(resourceId, "资源") }, me);
        if (!built.ok) {
          throw new ApiError(built.reason === "forbidden" ? 403 : 404, built.reason === "forbidden" ? "没有该资源的访问权限" : "资源不存在或已下架");
        }
        // 开启「加强隐私保护」时，分享卡片隐藏非必要摘要。
        shareCard = prefs.enhanced_privacy ? hideShareSummary(built.card) : built.card;
        meta.share = shareCard;
      }

      // 风险与凭证检测只扫描用户实际输入的文本（分享卡片扫描留言）。
      const relationship = await relationshipOf(db, me, peer);
      const scanText = shareCard ? (typeof meta.note === "string" ? meta.note : "") : content;
      const baseScan = {
        body: scanText,
        kind,
        meta,
        senderId: me,
        recipientId: peer,
        conversationId: conversation!.id,
        relationship,
        officialShare: Boolean(shareCard),
      };
      // 原始判定用于风险事件记录与落地消息字段（接收方仍按自己的开关展示）；
      // 发送方视图按自己的提醒开关过滤，决定是否强制确认与回传的提示。
      const rawAssessment = assessMessage(baseScan);
      const assessment = assessMessage({ ...baseScan, prefs });
      const secretScan = scanOutgoing(scanText);
      const needsConfirm = assessment.requiresConfirm;
      if (needsConfirm && body.confirmed !== true) {
        throw new ApiError(428, secretScan.maxSeverity >= 3
          ? "消息包含疑似密钥或凭证，请确认后再发送"
          : "消息可能包含敏感内容，请确认后再发送");
      }

      // 文件消息：只接受本人当天上传、真实存在的附件，元数据由服务端重写。
      if (kind === "file") {
        const rawFile = rawMeta.file as { path?: string; name?: string; size?: number; mime?: string } | undefined;
        const path = typeof rawFile?.path === "string" ? rawFile.path : "";
        const pattern = new RegExp(`^\\d{4}-\\d{2}-\\d{2}/${me}__[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[a-z0-9]{1,8}$`, "i");
        if (!path || path.includes("..") || path.includes("\\") || !pattern.test(path)) throw new ApiError(400, "文件路径无效，请重新上传");
        const [day, fileName] = path.split("/");
        const { data: objects, error: listError } = await db.storage.from("post-attachments").list(day, { limit: 5, search: fileName });
        const object = (objects ?? []).find((item) => item.name === fileName);
        if (listError || !object) throw new ApiError(404, "文件不存在或已过期，请重新上传");
        const size = Number(object.metadata?.size ?? 0);
        meta.file = {
          path,
          name: String(rawFile?.name || "附件").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120),
          size,
          mime: String(rawFile?.mime || object.metadata?.mimetype || "application/octet-stream").slice(0, 120),
        };
      }

      // 正文为空时写入可检索摘要，避免数据库 body 非空约束报错；
      // 卡片与文件本身已展示内容，前端按 caption_fallback 跳过重复正文。
      const fileMeta = meta.file as { name?: string } | undefined;
      const fallbackBody = kind === "file"
        ? String(fileMeta?.name || "文件").slice(0, 120)
        : kind === "image"
          ? "图片"
          : shareCard
            ? `分享了《${String(shareCard.snapshot?.title || "内容").slice(0, 60)}》`
            : "消息";
      if (!content) meta.caption_fallback = true;

      const { data: row, error } = await userDb.rpc("dm_send_v2", {
        room: conversation!.id, content: content || fallbackBody,
        nonce, reply, kind, meta,
      });
      if (error) throw new ApiError(400, error.message || "消息发送失败");

      // 私聊文件统一按发送者等级写入保留期；到期后由清理任务物理删除存储对象。
      if (kind === "file" && (row as { id?: string } | null)?.id) {
        const policy = await resolveDmSenderPolicy(me);
        await db.from("dm_messages").update({
          media_expires_at: policy.expiresAt,
          media_kind: "file",
        }).eq("id", (row as { id?: string } | null)!.id);
        (row as Record<string, unknown>).media_expires_at = policy.expiresAt;
        (row as Record<string, unknown>).media_expired_at = null;
        (row as Record<string, unknown>).media_kind = "file";
      }

      // 风险分级落库：正文不落库，只保存分类与事件引用（始终按原始判定记录，不因关闭提醒而取消服务端防护）。
      let messageRow = row as Record<string, unknown> | null;
      let eventId: string | null = null;
      if (rawAssessment.level > 0) {
        eventId = await recordRisk(db, rawAssessment, {
          conversationId: conversation!.id,
          messageId: (row as { id?: string } | null)?.id ?? nonce,
          senderId: me,
          recipientId: peer,
        });
        await db.from("dm_messages").update({
          risk_level: rawAssessment.level,
          risk_categories: rawAssessment.categories,
          risk_event_id: eventId,
          risk_rule_version: rawAssessment.ruleVersion,
        }).eq("id", (row as { id?: string } | null)?.id ?? nonce);
        // RPC 返回的是更新前的行；重新读取，保证发送方立即拿到分级字段。
        const { data: fresh } = await db.from("dm_messages")
          .select("id,conversation_id,sender_id,body,created_at,message_type,media_path,reply_to,edited_at,edit_count,recalled,safety_flag,metadata,risk_level,risk_categories,risk_event_id,risk_rule_version,media_expires_at,media_expired_at,media_kind")
          .eq("id", (row as { id?: string } | null)?.id ?? nonce)
          .maybeSingle();
        if (fresh) messageRow = fresh as Record<string, unknown>;
      }

      // 回传给发送方的消息分级按发送方自己的提醒开关展示。
      const senderRow = messageRow ? {
        ...messageRow,
        risk_level: assessment.level > 0 ? assessment.level : null,
        risk_categories: assessment.categories,
      } : messageRow;

      await userDb.rpc("dm_mark_read_v2", { room: conversation!.id, last_message: null });
      return {
        ...(senderRow ?? {}),
        risk: {
          level: assessment.level,
          categories: assessment.categories,
          primary: assessment.primary,
          notice: assessment.senderNotice,
          redactions: assessment.redactions,
          requires_confirm: false,
          event_id: eventId,
        },
      };
    }

    // ---- 私聊文件/图片签名地址（已过期返回 410，由客户端展示占位）----
    if (action === "file_url") {
      const messageId = uuid(body.message, "消息");
      const { data: row } = await db.from("dm_messages")
        .select("id,conversation_id,sender_id,message_type,media_path,media_expired_at,metadata")
        .eq("id", messageId).eq("conversation_id", conversation!.id).maybeSingle();
      if (!row || row.media_expired_at) throw new ApiError(410, "文件已过期并已自动清理");
      if (row.message_type !== "file" && !row.media_path) throw new ApiError(404, "文件不存在");
      const meta = row.metadata && typeof row.metadata === "object" ? row.metadata as { file?: { path?: string; bucket?: string; name?: string; mime?: string; expired?: boolean } } : null;
      const file = meta?.file;
      if (file?.expired) throw new ApiError(410, "文件已过期并已自动清理");
      const path = typeof (row.media_path || file?.path) === "string" ? String(row.media_path || file?.path) : "";
      if (!path) throw new ApiError(404, "文件不存在");
      if (path.includes("..") || path.includes("\\")) throw new ApiError(400, "文件路径无效");
      const bucket = row.media_path ? "heika-chat" : (file?.bucket || "post-attachments");
      if (bucket !== "heika-chat" && bucket !== "post-attachments") throw new ApiError(400, "存储桶无效");
      const senderId = String(row.sender_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(senderId)) throw new ApiError(400, "文件路径无效");
      if (bucket === "heika-chat") {
        const heikaChatRe = new RegExp(`^${conversation!.id}/${senderId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[a-z0-9]{1,8}$`, "i");
        if (!heikaChatRe.test(path)) throw new ApiError(400, "文件路径无效");
      } else {
        const postAttachRe = new RegExp(`^\\d{4}-\\d{2}-\\d{2}/${senderId}__[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[a-z0-9]{1,8}$`, "i");
        if (!postAttachRe.test(path)) throw new ApiError(400, "文件路径无效");
      }
      const downloadName = String(file?.name || body.name || "文件").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120) || "文件";
      const { data: signed, error: signError } = await db.storage.from(bucket).createSignedUrl(path, 3600, { download: downloadName });
      if (signError || !signed?.signedUrl) throw new ApiError(404, "文件不存在或已过期");
      return { url: signed.signedUrl, name: downloadName, mime: file?.mime || "application/octet-stream", expires_at: row.media_path ? null : null };
    }

    // ---- 文件消息（图片 / PDF / Word；统一走 /api/v1/messages/upload 上传）----
    if (action === "send_file") {
      const path = typeof body.path === "string" ? body.path : "";
      // 全类型开放：路径校验放宽为任意 1-8 位字母数字后缀（仍限定本人会话目录下的 UUID 文件名）。
      const pattern = new RegExp(`^${conversation!.id}/${me}/[0-9a-f-]{36}\\.[a-z0-9]{1,8}$`, "i");
      if (!pattern.test(path)) {
        throw new ApiError(400, "文件路径无效，请重新上传");
      }
      const peer = peerOf(conversation!, me);
      const { data: pending } = await db.from("dm_requests").select("id")
        .eq("sender_id", me).eq("recipient_id", peer).eq("status", "pending").maybeSingle();
      if (pending) throw new ApiError(403, "消息请求待对方接受后才能继续发送");

      const folder = `${conversation!.id}/${me}`;
      const fileName = path.split("/").pop() || "";
      const { data: objects, error: listError } = await db.storage.from("heika-chat").list(folder, { limit: 5, search: fileName });
      const object = (objects ?? []).find((item) => item.name === fileName);
      if (listError || !object) throw new ApiError(404, "文件不存在或已过期，请重新上传");
      const size = Number((object.metadata as { size?: number } | undefined)?.size ?? 0);
      if (size <= 0) throw new ApiError(400, "文件内容为空，无法发送");
      const policy = await resolveDmSenderPolicy(me);
      if (size > policy.maxBytes) throw new ApiError(413, `当前会员等级单个私聊文件不能超过 ${formatDmBytes(policy.maxBytes)}`);
      const displayName = String(body.name || fileName).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120) || "文件";
      const kind = dmKindFromName(displayName, typeof body.mime === "string" ? body.mime : object.metadata?.mimetype);
      const nonce = uuid(body.nonce ?? crypto.randomUUID(), "客户端消息标识");
      const meta = {
        file: {
          path,
          name: displayName,
          size,
          mime: String(body.mime || object.metadata?.mimetype || "application/octet-stream").slice(0, 120),
          kind,
          label: dmKindLabel(kind),
          bucket: "heika-chat",
          expiresAt: policy.expiresAt,
        },
        caption_fallback: true,
      };
      const { data: row, error } = await userDb.rpc("dm_send_v2", {
        room: conversation!.id,
        content: displayName.slice(0, 120),
        nonce,
        reply: null,
        kind: "file",
        meta,
      });
      if (error) throw new ApiError(400, error.message || "文件发送失败");
      const messageId = (row as { id?: string } | null)?.id || nonce;
      await db.from("dm_messages").update({
        media_expires_at: policy.expiresAt,
        media_kind: kind,
      }).eq("id", messageId);
      await userDb.rpc("dm_mark_read_v2", { room: conversation!.id, last_message: null });
      return {
        ...(row ?? {}),
        message_type: "file",
        media_expires_at: policy.expiresAt,
        media_expired_at: null,
        media_kind: kind,
      };
    }

    // ---- 图片消息（客户端已通过 /api/v1/messages/upload 上传）----
    if (action === "send_image") {
      const path = typeof body.path === "string" ? body.path : "";
      const pattern = new RegExp(`^${conversation!.id}/${me}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(?:jpe?g|png|webp)$`, "i");
      if (!pattern.test(path)) {
        throw new ApiError(400, "图片路径无效");
      }
      const peer = peerOf(conversation!, me);
      const { data: pending } = await db.from("dm_requests").select("id")
        .eq("sender_id", me).eq("recipient_id", peer).eq("status", "pending").maybeSingle();
      if (pending) throw new ApiError(403, "消息请求待对方接受后才能继续发送");
      const nonce = uuid(body.nonce ?? crypto.randomUUID(), "客户端消息标识");
      const { data: row, error } = await userDb.rpc("send_dm", {
        room: conversation!.id,
        content: typeof body.content === "string" && body.content.trim() ? body.content.trim().slice(0, 200) : "[图片]",
        nonce,
        image_path: path,
      });
      if (error) throw new ApiError(400, error.message || "图片发送失败");
      const policy = await resolveDmSenderPolicy(me);
      const messageId = (row as { id?: string } | null)?.id;
      if (messageId) {
        await db.from("dm_messages").update({
          media_expires_at: policy.expiresAt,
          media_kind: "image",
        }).eq("id", messageId);
      }
      const { data: signed } = await db.storage.from("heika-chat").createSignedUrl(path, 3600);
      return {
        ...((row ?? {}) as Record<string, unknown>),
        message_type: "image",
        media_url: signed?.signedUrl ?? null,
        media_expires_at: policy.expiresAt,
        media_expired_at: null,
        media_kind: "image",
      };
    }

    // ---- 编辑 ----
    if (action === "edit") {
      const messageId = uuid(body.message, "消息");
      const content = typeof body.content === "string" ? body.content.trim() : "";
      const expectVersion = typeof body.version === "number" ? body.version : null;
      const { data, error } = await userDb.rpc("dm_edit_v2", { message_id: messageId, content, expect_version: expectVersion });
      if (error) throw new ApiError(400, error.message || "编辑失败");
      return data;
    }

    // ---- 撤回（旧 delete 别名）——软撤回，双方同步 ----
    if (action === "recall" || action === "delete") {
      const messageId = uuid(body.message, "消息");
      const { data: message } = await db.from("dm_messages")
        .select("id,conversation_id,sender_id,created_at").eq("id", messageId).maybeSingle();
      if (!message || message.conversation_id !== conversation!.id) throw new ApiError(404, "消息不存在");
      if (message.sender_id !== me) throw new ApiError(403, "只能撤回自己发送的消息");
      const age = Date.now() - new Date(message.created_at as string).getTime();
      if (age > RECALL_WINDOW_MS + RECALL_GRACE_MS) throw new ApiError(403, "超过 3 分钟，这条消息已经无法撤回");
      const { data, error } = await userDb.rpc("dm_recall_v2", { message_id: messageId });
      if (error) throw new ApiError(400, error.message || "撤回失败");
      return { recalled: messageId, deleted: messageId, window_seconds: RECALL_WINDOW_MS / 1000, ...(data ?? {}) };
    }

    // ---- 表情回应 ----
    if (action === "react") {
      const messageId = uuid(body.message, "消息");
      const emoji = String(body.emoji ?? "");
      const { data, error } = await userDb.rpc("dm_react", { message_id: messageId, emoji });
      if (error) throw new ApiError(400, error.message || "回应失败");
      return data;
    }

    // ---- 收藏 ----
    if (action === "favorite") {
      const messageId = uuid(body.message, "消息");
      const { data, error } = await userDb.rpc("dm_favorite_toggle", { message_id: messageId });
      if (error) throw new ApiError(400, error.message || "收藏失败");
      return data;
    }

    // ---- 转发 ----
    if (action === "forward") {
      const source = uuid(body.message, "原消息");
      const nonce = uuid(body.nonce ?? crypto.randomUUID(), "客户端消息标识");
      const { data, error } = await userDb.rpc("dm_forward", {
        source_message: source, to_room: conversation!.id, nonce,
      });
      if (error) throw new ApiError(400, error.message || "转发失败");
      return data;
    }

    // ---- 会话设置（置顶/免打扰/归档/标记未读/主题）----
    if (action === "settings") {
      const { data, error } = await userDb.rpc("dm_settings_upsert", {
        room: conversation!.id,
        p_pinned: typeof body.pinned === "boolean" ? body.pinned : null,
        p_muted: typeof body.muted === "boolean" ? body.muted : null,
        p_archived: typeof body.archived === "boolean" ? body.archived : null,
        p_manual_unread: typeof body.manual_unread === "boolean" ? body.manual_unread : null,
        p_keep_archived: typeof body.keep_archived === "boolean" ? body.keep_archived : null,
        p_theme: typeof body.theme === "string" ? body.theme : null,
        p_background_path: typeof body.background_path === "string" ? body.background_path : null,
        p_bubble_color: typeof body.bubble_color === "string" ? body.bubble_color : null,
        p_font_scale: typeof body.font_scale === "number" ? body.font_scale : null,
      });
      if (error) throw new ApiError(400, error.message || "设置失败");
      return data;
    }

    // ---- 标记未读（个人状态，独立于真实游标）----
    if (action === "mark_unread") {
      const { data, error } = await userDb.rpc("dm_settings_upsert", {
        room: conversation!.id, p_manual_unread: body.unread !== false,
      });
      if (error) throw new ApiError(400, error.message || "标记失败");
      return { manual_unread: data.manual_unread };
    }

    // ---- 标记已读（真实游标，单调推进）----
    if (action === "read") {
      const lastMessage = body.last_message ? uuid(body.last_message, "消息") : null;
      const { error } = await userDb.rpc("dm_mark_read_v2", { room: conversation!.id, last_message: lastMessage });
      if (error) throw new ApiError(400, error.message || "标记已读失败");
      await db.from("dm_conversation_settings").update({ manual_unread: false })
        .eq("user_id", me).eq("conversation_id", conversation!.id);
      return { read: true };
    }

    // ---- 陌生人消息请求 ----
    if (action === "request_send") {
      const recipient = uuid(body.peer, "用户");
      const content = typeof body.content === "string" ? body.content.trim() : "";
      if (content.length < 1 || content.length > 500) throw new ApiError(400, "请求内容须为 1-500 字");
      // 请求也是外发消息：凭证扫描失败即阻止，不把密钥送进对方收件箱。
      const secretScan = scanOutgoing(content);
      if (!secretScan.ok) {
        const labels = [...new Set(secretScan.findings.map((item) => item.label))].slice(0, 2).join("、");
        throw new ApiError(400, `消息可能包含${labels || "敏感信息"}，为保护账号安全已阻止发送，请修改后再发送`);
      }
      const relationship = await relationshipOf(db, me, recipient);
      const prefs = await loadSafetyPrefs(db, me);
      const rawAssessment = assessMessage({
        body: content, kind: "text", senderId: me, recipientId: recipient, relationship,
      });
      const assessment = assessMessage({
        body: content, kind: "text", senderId: me, recipientId: recipient, relationship, prefs,
      });
      let imagePath: string | null = null;
      if (body.image_path !== undefined && body.image_path !== null && body.image_path !== "") {
        if (typeof body.image_path !== "string") throw new ApiError(400, "图片路径无效");
        const candidate = body.image_path.trim();
        if (!candidate || candidate.includes("..") || candidate.includes("\\") || candidate.startsWith("/")) {
          throw new ApiError(400, "图片路径无效");
        }
        const uuidPart = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
        const ownPrefixRe = new RegExp(`^${me}/${uuidPart}\\.(?:jpe?g|png|webp|gif)$`, "i");
        const roomPrefixRe = new RegExp(`^${uuidPart}/${me}/${uuidPart}\\.(?:jpe?g|png|webp|gif)$`, "i");
        if (!ownPrefixRe.test(candidate) && !roomPrefixRe.test(candidate)) {
          throw new ApiError(400, "图片路径无效");
        }
        imagePath = candidate;
      }
      const { data, error } = await userDb.rpc("dm_request_send", {
        recipient, content, image_path: imagePath,
      });
      if (error) throw new ApiError(400, error.message || "请求发送失败");
      const requestId = (data as { id?: string } | null)?.id ?? null;
      if (requestId && rawAssessment.level > 0) {
        const eventId = await recordRisk(db, rawAssessment, { requestId, senderId: me, recipientId: recipient });
        await db.from("dm_requests").update({
          risk_level: rawAssessment.level,
          risk_categories: rawAssessment.categories,
          risk_event_id: eventId,
          risk_rule_version: rawAssessment.ruleVersion,
        }).eq("id", requestId);
      }
      return {
        ...(data as Record<string, unknown>),
        risk_level: assessment.level,
        risk_categories: assessment.categories,
        risk_rule_version: assessment.ruleVersion,
        risk: {
          level: assessment.level,
          categories: assessment.categories,
          primary: assessment.primary,
          notice: assessment.senderNotice,
        },
      };
    }
    if (action === "request_accept") {
      const requestId = uuid(body.request, "消息请求");
      const { data, error } = await userDb.rpc("dm_accept_request", { request_id: requestId });
      if (error) throw new ApiError(400, error.message || "接受失败");
      return { conversation_id: data };
    }
    if (action === "request_update") {
      const requestId = uuid(body.request, "消息请求");
      const status = String(body.status ?? "ignored");
      const { error } = await userDb.rpc("dm_request_update", { request_id: requestId, status });
      if (error) throw new ApiError(400, error.message || "操作失败");
      return { updated: true };
    }

    // ---- 举报具体私信消息（保留必要上下文，走既有 dm_reports 管理流程）----
    if (action === "report_message") {
      const messageId = uuid(body.message, "消息");
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 500) throw new ApiError(400, "举报原因须为 3-500 字");
      const { data: target } = await db
        .from("dm_messages")
        .select("id,conversation_id,sender_id")
        .eq("id", messageId).maybeSingle();
      if (!target || target.conversation_id !== conversation!.id) throw new ApiError(404, "消息不存在");
      const { error } = await db.from("dm_reports").insert({
        reporter_id: me,
        user_id: target.sender_id === me ? null : target.sender_id,
        message_id: messageId,
        reason,
      });
      if (error) throw new ApiError(503, "举报提交失败，请稍后重试");
      return { submitted: true };
    }

    // ---- 私信隐私设置 ----
    if (action === "privacy") {
      const patch: Record<string, unknown> = {};
      if (["everyone", "following", "mutual", "nobody"].includes(String(body.dm_permission))) patch.dm_permission = String(body.dm_permission);
      if (typeof body.read_receipt === "boolean") patch.read_receipt = body.read_receipt;
      if (typeof body.typing_indicator === "boolean") patch.typing_indicator = body.typing_indicator;
      if (["everyone", "following", "nobody"].includes(String(body.online_visibility))) patch.online_visibility = String(body.online_visibility);
      // 安全偏好：核心防护（恶意链接、危险文件、严重诈骗）不受这些开关影响。
      for (const key of ["stranger_request", "external_contact_notice", "privacy_notice", "link_protection", "harassment_filter", "enhanced_privacy"] as const) {
        if (typeof body[key] === "boolean") patch[key] = body[key];
      }
      if (!Object.keys(patch).length) throw new ApiError(400, "没有可更新的设置");
      const { error } = await db.from("browsing_preferences").upsert({ user_id: me, ...patch }, { onConflict: "user_id" });
      if (error) throw new ApiError(503, "设置保存失败");
      return { saved: true, ...patch };
    }

    throw new ApiError(400, "未知的私信操作");
  });
}
