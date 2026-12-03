import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requirePermission, type StaffPermission } from "@/lib/server/require-permission";
import { requireReauth } from "@/lib/server/reauth";
import { recordModerationAudit } from "@/lib/server/moderation-audit";

/**
 * 通信安全中心（独立一级页面）
 *
 * 只读取服务端聚合结果；不返回私信正文、不导出聊天记录。
 * - 总览：消息/分享数量、L0-L3 分布、14 类分布、待复核、举报、申诉、拦截
 * - 风险事件：筛选、脱敏证据、确认/纠正
 * - 分享管理：真实传播计数、限制/恢复继续分享（不影响阅读）
 * - 账号风控：通信能力限制（dm），与全站封禁独立
 */

type StaffSession = {
  db: ReturnType<typeof adminClient>;
  user: { id: string };
  role: string;
};

async function staff(req: NextRequest, permission: StaffPermission): Promise<StaffSession> {
  const { user, profile } = await requirePermission(req, permission);
  return { db: adminClient(), user: { id: user.id }, role: profile.role };
}

const CATEGORY_LABELS: Record<string, string> = {
  offsite_contact: "站外联系方式",
  privacy_leak: "隐私泄露",
  offsite_payment: "私下交易",
  fraud: "诈骗",
  phishing: "钓鱼与恶意跳转",
  credential_request: "索要密码验证码",
  impersonation: "冒充官方",
  dangerous_attachment: "危险附件",
  harassment: "辱骂骚扰歧视",
  extortion: "勒索威胁",
  minor_safety: "未成年人不当接触",
  spam: "垃圾广告",
  secret_leak: "开发者凭证泄露",
  account_anomaly: "异常账号行为",
};

const ACTION_LABELS: Record<string, string> = {
  none: "仅记录",
  notice: "提示",
  confirm: "需确认",
  block: "拦截",
};

function isoDaysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
}

async function overview(db: ReturnType<typeof adminClient>) {
  const since = isoDaysAgo(1);
  const [messages, shares, risks, cases, reports, appeals, counters] = await Promise.all([
    db.from("dm_messages").select("id", { count: "exact", head: true }).gte("created_at", since),
    db.from("dm_messages").select("id", { count: "exact", head: true }).gte("created_at", since).not("metadata->share", "is", null),
    db.from("risk_events").select("level,categories,action,created_at").gte("created_at", isoDaysAgo(7)).limit(2000),
    db.from("moderation_cases").select("id", { count: "exact", head: true }).is("human_decision", null),
    db.from("dm_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    db.from("moderation_appeals").select("id", { count: "exact", head: true }).eq("status", "open"),
    db.from("dm_send_counters").select("blocked,sent").gte("window_start", since),
  ]);
  const events = risks.data ?? [];
  const byLevel: Record<string, number> = { "0": 0, "1": 0, "2": 0, "3": 0 };
  const byCategory: Record<string, number> = {};
  let blocked = 0;
  for (const row of events) {
    byLevel[String(row.level)] = (byLevel[String(row.level)] ?? 0) + 1;
    for (const category of (row.categories ?? []) as string[]) {
      byCategory[category] = (byCategory[category] ?? 0) + 1;
    }
    if (row.action === "block") blocked += 1;
  }
  const sendBlocked = (counters.data ?? []).reduce((sum, row) => sum + Number(row.blocked || 0), 0);
  return {
    messages_24h: messages.count ?? 0,
    shares_24h: shares.count ?? 0,
    risk_by_level: byLevel,
    risk_categories: Object.entries(byCategory)
      .map(([id, count]) => ({ id, label: CATEGORY_LABELS[id] || id, count }))
      .sort((a, b) => b.count - a.count),
    risk_events_7d: events.length,
    blocked_events_7d: blocked,
    rate_limited_24h: sendBlocked,
    pending_cases: cases.count ?? 0,
    open_reports: reports.count ?? 0,
    open_appeals: appeals.count ?? 0,
    generated_at: new Date().toISOString(),
    range: { risk: "最近 7 天", messages: "最近 24 小时" },
  };
}

async function events(db: ReturnType<typeof adminClient>, p: URLSearchParams) {
  const page = Math.max(1, Math.min(500, Number(p.get("page")) || 1));
  const limit = Math.max(1, Math.min(50, Number(p.get("limit")) || 20));
  const from = (page - 1) * limit;
  let query = db.from("risk_events")
    .select("id,scope,conversation_id,message_id,request_id,sender_id,recipient_id,level,categories,primary_category,confidence,rule_version,policy_version,action,meta,created_at", { count: "exact" });
  const level = Number(p.get("level"));
  if ([1, 2, 3].includes(level)) query = query.eq("level", level);
  if (p.get("category")) query = query.contains("categories", [String(p.get("category"))]);
  if (p.get("action")) query = query.eq("action", String(p.get("action")));
  if (p.get("since")) query = query.gte("created_at", String(p.get("since")));
  const { data, error, count } = await query.order("created_at", { ascending: false }).range(from, from + limit - 1);
  if (error) throw new ApiError(503, "风险事件读取失败");
  const rows = data ?? [];
  const userIds = [...new Set(rows.flatMap((row) => [row.sender_id, row.recipient_id]).filter(Boolean))] as string[];
  const profiles = userIds.length ? await db.from("profiles").select("id,nickname").in("id", userIds) : { data: [] };
  const names = new Map((profiles.data ?? []).map((row) => [row.id as string, row.nickname as string]));
  return {
    items: rows.map((row) => ({
      ...row,
      sender: row.sender_id ? names.get(row.sender_id) || "未知账号" : null,
      recipient: row.recipient_id ? names.get(row.recipient_id) || "未知账号" : null,
      category_labels: ((row.categories ?? []) as string[]).map((id) => CATEGORY_LABELS[id] || id),
      action_label: ACTION_LABELS[String(row.action)] || String(row.action),
      evidence: row.meta,
    })),
    total: count ?? 0,
    page,
    limit,
  };
}

async function shares(db: ReturnType<typeof adminClient>, p: URLSearchParams) {
  const term = (p.get("q") || "").trim().slice(0, 40);
  const page = Math.max(1, Math.min(200, Number(p.get("page")) || 1));
  const limit = 30;
  const { data, error } = await db.from("dm_messages")
    .select("id,conversation_id,sender_id,created_at,metadata,recalled")
    .not("metadata->share", "is", null)
    .order("created_at", { ascending: false })
    .range((page - 1) * limit, page * limit - 1);
  if (error) throw new ApiError(503, "分享记录读取失败");
  const rows = (data ?? []).filter((row) => row.recalled !== true);
  const cards = rows.map((row) => {
    const share = (row.metadata as { share?: { resourceType?: string; resourceId?: string; snapshot?: { title?: string } } } | null)?.share;
    return {
      message_id: row.id,
      conversation_id: row.conversation_id,
      sender_id: row.sender_id,
      created_at: row.created_at,
      resource_type: share?.resourceType || "post",
      resource_id: share?.resourceId || "",
      title: share?.snapshot?.title || "内容不可访问",
    };
  }).filter((row) => row.resource_id);
  const filtered = term ? cards.filter((row) => row.title.includes(term) || row.resource_id.includes(term)) : cards;
  // 按资源聚合真实传播次数（只统计当前页窗口，口径在 UI 明示）。
  const grouped = new Map<string, { resource_type: string; resource_id: string; title: string; count: number; last_at: string }>();
  for (const row of filtered) {
    const key = `${row.resource_type}:${row.resource_id}`;
    const current = grouped.get(key);
    if (current) { current.count += 1; if (row.created_at > current.last_at) current.last_at = row.created_at; }
    else grouped.set(key, { resource_type: row.resource_type, resource_id: row.resource_id, title: row.title, count: 1, last_at: row.created_at });
  }
  const ids = [...grouped.values()].map((row) => row.resource_id);
  const restrictions = ids.length
    ? await db.from("content_restrictions").select("target_id,kind,active,reason_detail,expires_at")
      .eq("target_type", "post").eq("kind", "limit_share").eq("active", true).in("target_id", ids)
    : { data: [] };
  const limited = new Set((restrictions.data ?? []).map((row) => row.target_id as string));
  return {
    items: [...grouped.values()].map((row) => ({ ...row, share_limited: limited.has(row.resource_id) })),
    sampled: rows.length,
    page,
    note: "传播次数按最近 30 条/页的去重资源统计；不展示接收者名单。",
  };
}

async function accounts(db: ReturnType<typeof adminClient>) {
  const [limits, risks] = await Promise.all([
    db.from("account_ability_restrictions").select("id,user_id,ability,until,reason,created_at,active").eq("active", true).eq("ability", "dm").order("created_at", { ascending: false }).limit(100),
    db.from("risk_events").select("sender_id,level").gte("created_at", isoDaysAgo(7)).in("level", [2, 3]).limit(2000),
  ]);
  const counts = new Map<string, number>();
  for (const row of risks.data ?? []) {
    if (row.sender_id) counts.set(row.sender_id as string, (counts.get(row.sender_id as string) ?? 0) + 1);
  }
  const ids = [...new Set([...(limits.data ?? []).map((row) => row.user_id as string), ...counts.keys()])].slice(0, 200);
  const profiles = ids.length ? await db.from("profiles").select("id,nickname,role").in("id", ids) : { data: [] };
  const byId = new Map((profiles.data ?? []).map((row) => [row.id as string, row]));
  return {
    limits: (limits.data ?? []).map((row) => ({
      ...row, nickname: byId.get(row.user_id as string)?.nickname || "未知账号",
      risk_7d: counts.get(row.user_id as string) ?? 0,
    })),
    watchlist: [...counts.entries()]
      .sort((a, b) => b[1] - a[1]).slice(0, 20)
      .map(([id, count]) => ({
        user_id: id, nickname: byId.get(id)?.nickname || "未知账号",
        role: byId.get(id)?.role || "member", risk_7d: count,
        limited: (limits.data ?? []).some((row) => row.user_id === id),
      })),
  };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const view = req.nextUrl.searchParams.get("view") || "overview";
    const staffSession = await staff(req, view === "accounts" ? "accounts.manage" : "content.read");
    const { db } = staffSession;
    if (view === "overview") return overview(db);
    if (view === "events") return events(db, req.nextUrl.searchParams);
    if (view === "shares") return shares(db, req.nextUrl.searchParams);
    if (view === "accounts") return accounts(db);
    throw new ApiError(400, "未知的通信安全视图");
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const action = String(body.action || "");

    if (action === "event_update") {
      const { db, user } = await staff(req, "content.manage");
      const id = uuid(body.id, "风险事件");
      const decision = String(body.decision || "");
      if (!["confirmed", "false_positive", "dismissed"].includes(decision)) throw new ApiError(400, "处理结论无效");
      const note = String(body.note || "").trim().slice(0, 300);
      if (note.length < 3) throw new ApiError(400, "请填写处理说明（至少 3 个字）");
      const { data: event } = await db.from("risk_events").select("id,message_id,request_id").eq("id", id).maybeSingle();
      if (!event) throw new ApiError(404, "风险事件不存在");
      await db.from("risk_events").update({ action: decision }).eq("id", id);
      // 人工纠正误报：解除对应消息/请求的提示；确认风险则保留并同步处置状态。
      if (decision === "false_positive") {
        if (event.message_id) {
          await db.from("dm_messages").update({ risk_level: 0, risk_categories: [], risk_event_id: null })
            .eq("id", event.message_id);
        }
        if (event.request_id) {
          await db.from("dm_requests").update({ risk_level: 0, risk_categories: [], risk_event_id: null })
            .eq("id", event.request_id);
        }
      }
      await recordModerationAudit(db, {
        actorId: user.id, action: `dm_risk_${decision}`, targetType: "risk_event", targetId: id, reason: note,
      });
      return { updated: true, decision };
    }

    if (action === "share_limit") {
      const { db, user } = await staff(req, "content.manage");
      requireReauth(req, user.id);
      const resourceId = uuid(body.resourceId, "资源");
      const reason = String(body.reason || "").trim().slice(0, 300);
      if (reason.length < 4) throw new ApiError(400, "请填写至少 4 个字的限制原因");
      const disable = body.active === false;
      if (disable) {
        await db.from("content_restrictions").update({
          active: false, revoked_at: new Date().toISOString(), revoked_by: user.id, revoke_reason: reason,
        }).eq("target_type", "post").eq("target_id", resourceId).eq("kind", "limit_share").eq("active", true);
      } else {
        const { data: existing } = await db.from("content_restrictions")
          .select("id").eq("target_type", "post").eq("target_id", resourceId).eq("kind", "limit_share").eq("active", true).maybeSingle();
        if (!existing) {
          await db.from("content_restrictions").insert({
            target_type: "post", target_id: resourceId, kind: "limit_share", active: true,
            reason_code: "custom", reason_detail: reason, admin_id: user.id,
            meta: { scope: "share" },
          });
        }
      }
      await recordModerationAudit(db, {
        actorId: user.id, action: disable ? "dm_share_restore" : "dm_share_limit",
        targetType: "post", targetId: resourceId, reason,
      });
      return { updated: true, share_limited: !disable };
    }

    if (action === "account_limit") {
      const { db, user } = await staff(req, "accounts.manage");
      requireReauth(req, user.id);
      const userId = uuid(body.userId, "账号");
      const reason = String(body.reason || "").trim().slice(0, 300);
      if (reason.length < 4) throw new ApiError(400, "请填写至少 4 个字的限制原因");
      if (body.active === false) {
        await db.from("account_ability_restrictions").update({ active: false })
          .eq("user_id", userId).eq("ability", "dm").eq("active", true);
      } else {
        const until = body.until ? new Date(String(body.until)).toISOString() : null;
        if (!until) throw new ApiError(400, "请选择限制截止时间");
        await db.from("account_ability_restrictions").upsert({
          user_id: userId, ability: "dm", until, reason, created_by: user.id, active: true,
        }, { onConflict: "user_id,ability" });
      }
      await recordModerationAudit(db, {
        actorId: user.id, action: body.active === false ? "dm_account_restore" : "dm_account_limit",
        targetType: "user", targetId: userId, reason,
      });
      return { updated: true, active: body.active !== false };
    }

    throw new ApiError(400, "未知的通信安全操作");
  });
}
