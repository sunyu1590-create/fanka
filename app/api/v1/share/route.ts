import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, jsonBody, respond, uuid } from "@/lib/server/api";
import { canonicalPostLink, parseOfficialLink } from "@/lib/server/trust/links";
import { buildShareCard, type ShareResourceType } from "@/lib/server/trust/share";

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

async function contactsFor(db: ReturnType<typeof adminClient>, me: string, term: string): Promise<Contact[]> {
  const { data: conversations } = await db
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
      .ilike("nickname", `%${term.replace(/[%_]/g, "\\$&")}%`)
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
  const [{ data: blocks }, { data: prefs }] = await Promise.all([
    db.from("user_blocks").select("owner_id,blocked_id")
      .or(`owner_id.eq.${me},blocked_id.eq.${me}`).in("blocked_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    db.from("browsing_preferences").select("user_id,dm_permission,stranger_request").in("user_id", ids),
  ]);
  const blockedByMe = new Set((blocks ?? []).filter((row) => row.owner_id === me).map((row) => row.blocked_id));
  const blockedMe = new Set((blocks ?? []).filter((row) => row.blocked_id === me).map((row) => row.owner_id));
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

    const raw = p.get("url") || "";
    if (!raw) throw new ApiError(400, "缺少链接");
    const parsed = parseOfficialLink(raw);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };

    // 站内链接直接查内部资源，不抓取公开网页
    let resourceId = parsed.target.kind === "post" ? parsed.target.id : null;
    let resourceType: ShareResourceType = parsed.target.kind === "post" ? "post" : parsed.target.kind === "series" ? "series" : "profile";

    if (parsed.target.kind === "post" && !resourceId && parsed.target.clientId) {
      const { data } = await db.from("posts").select("id").eq("client_id", parsed.target.clientId).maybeSingle();
      resourceId = (data as { id?: string } | null)?.id ?? null;
    }
    if (!resourceId) return { ok: false, reason: "not_found" };

    const built = await buildShareCard({ resourceType, resourceId }, me);
    if (!built.ok) return { ok: false, reason: built.reason };
    return { ok: true, card: built.card, canonical: parsed.target.canonical || canonicalPostLink(resourceId) };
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
    const resourceId = uuid(body.resourceId, "资源");
    if (!["post", "video", "series", "ai_resource", "profile"].includes(resourceType)) throw new ApiError(400, "资源类型无效");

    const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.slice(0, 64) : "";
    const targets = Array.isArray(body.targets) ? body.targets.slice(0, 20) : [];
    if (!targets.length) throw new ApiError(400, "请选择接收对象");

    // 服务端生成卡片；客户端提交的快照一律不使用。
    const built = await buildShareCard({ resourceType: resourceType as ShareResourceType, resourceId }, me);
    if (!built.ok) throw new ApiError(built.reason === "forbidden" ? 403 : 404, built.reason === "forbidden" ? "没有该资源的访问权限" : "资源不存在或已下架");

    const { data: pref } = await db.from("browsing_preferences").select("dm_permission").eq("user_id", me).maybeSingle();
    void pref;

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
          const { data: created, error } = await db.from("dm_conversations")
            .insert({ user_a: userA, user_b: userB }).select("id").single();
          if (error || !created) throw new ApiError(503, "会话创建失败");
          conversationId = created.id;
        }

        const nonce = deterministicUuid(`${me}:${peerId}:${resourceId}:${idempotencyKey || note}`);
        const { data: message, error } = await userDb.rpc("dm_send_v2", {
          room: conversationId,
          content: note || " ",
          nonce,
          reply: null,
          kind: resourceType === "series" ? "series_share" : resourceType === "profile" ? "profile_share" : resourceType === "ai_resource" ? "ai_resource" : "post_share",
          meta: { share: built.card, note },
        });
        if (error) {
          results.push({ peerId, conversationId, ok: false, error: error.message });
          continue;
        }
        results.push({ peerId, conversationId, ok: true, messageId: (message as { id?: string } | null)?.id });
      } catch (error) {
        results.push({ peerId, conversationId: null, ok: false, error: error instanceof Error ? error.message : "发送失败" });
      }
    }

    const succeeded = results.filter((item) => item.ok).length;
    return { results, succeeded, failed: results.length - succeeded };
  });
}
