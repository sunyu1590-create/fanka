import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requirePermission, type StaffPermission } from "@/lib/server/require-permission";
import { requireReauth } from "@/lib/server/reauth";
import { parseOfficialLink } from "@/lib/server/trust/links";

/**
 * AI 超级作品管理中心
 *
 * 权限位：
 * - content.read    查看统计、定位、处置记录
 * - content.manage  封禁 / 下架 / 限制推荐 / 恢复 / 批量
 * - content.review  深度复审、纠错案例
 * - policy.manage   审核策略版本
 *
 * 高影响操作（永久封禁、批量）额外要求 5 分钟内二次验证令牌。
 */

/**
 * 权限校验通过后改用 service_role 读写：
 * 新表（content_restrictions / risk_events / moderation_cases / review_policy_versions）
 * 对普通用户完全关闭 RLS 策略，避免风险数据被前端探知；管理端只在服务端访问。
 */
type StaffSession = { db: ReturnType<typeof adminClient>; user: { id: string } };

async function staff(req: NextRequest, permission: StaffPermission): Promise<StaffSession> {
  const { user } = await requirePermission(req, permission);
  return { db: adminClient(), user: { id: user.id } };
}

type TargetType = "post" | "series" | "comment" | "user";
const TARGET_TYPES = new Set(["post", "series", "comment", "user"]);
const ACTION_KINDS = new Set(["ban", "takedown", "limit_recommend", "unfeature", "limit_share", "require_edit"]);
const REASONS = new Set(["quality", "misleading", "marketing", "plagiarism", "illegal", "malicious_ai", "custom"]);

const REASON_LABELS: Record<string, string> = {
  quality: "内容质量低下",
  misleading: "虚假误导",
  marketing: "违规营销",
  plagiarism: "侵权抄袭",
  illegal: "违法违规",
  malicious_ai: "恶意 AI 生成",
  custom: "其他原因",
};

const KIND_LABELS: Record<string, string> = {
  ban: "永久封禁",
  takedown: "暂时下架",
  limit_recommend: "限制推荐",
  unfeature: "取消精选",
  limit_share: "限制分享",
  require_edit: "要求修改",
};

type Candidate = {
  targetType: TargetType;
  targetId: string;
  title: string;
  subtitle: string | null;
  author: string | null;
  authorId: string | null;
  status: string;
  cover: string | null;
  createdAt: string | null;
  url: string | null;
  restrictions: Array<{ id: string; kind: string; reasonCode: string; reasonDetail: string; createdAt: string; expiresAt: string | null }>;
  aiReviews: Array<{ id: string; decision: string; reason: string; createdAt: string }>;
};

async function restrictionsFor(db: ReturnType<typeof adminClient>, targetType: string, ids: string[]) {
  if (!ids.length) return new Map<string, Candidate["restrictions"]>();
  const { data } = await db
    .from("content_restrictions")
    .select("id,target_id,kind,reason_code,reason_detail,created_at,expires_at,active")
    .eq("target_type", targetType)
    .in("target_id", ids)
    .eq("active", true);
  const map = new Map<string, Candidate["restrictions"]>();
  for (const row of data ?? []) {
    const list = map.get(row.target_id as string) ?? [];
    list.push({
      id: row.id as string,
      kind: row.kind as string,
      reasonCode: row.reason_code as string,
      reasonDetail: row.reason_detail as string,
      createdAt: row.created_at as string,
      expiresAt: (row.expires_at as string | null) ?? null,
    });
    map.set(row.target_id as string, list);
  }
  return map;
}

async function aiReviewsFor(db: ReturnType<typeof adminClient>, postIds: string[]) {
  if (!postIds.length) return new Map<string, Candidate["aiReviews"]>();
  const { data } = await db
    .from("ai_review_decisions")
    .select("id,post_id,decision,reason,created_at")
    .in("post_id", postIds)
    .order("created_at", { ascending: false })
    .limit(200);
  const map = new Map<string, Candidate["aiReviews"]>();
  for (const row of data ?? []) {
    const list = map.get(row.post_id as string) ?? [];
    if (list.length < 5) {
      list.push({ id: String(row.id), decision: row.decision as string, reason: row.reason as string, createdAt: row.created_at as string });
    }
    map.set(row.post_id as string, list);
  }
  return map;
}

function postUrl(clientId: number | null, id: string) {
  const origin = process.env.OFFICIAL_ORIGIN || "https://heika.cloud";
  return `${origin}/p/${clientId ?? id}`;
}

async function locate(db: ReturnType<typeof adminClient>, raw: string): Promise<Candidate[]> {
  const q = raw.trim();
  if (!q) return [];

  // 1) 站内链接
  const parsed = parseOfficialLink(q);
  if (parsed.ok) {
    if (parsed.target.kind === "post") {
      let id = parsed.target.id;
      if (!id && parsed.target.clientId) {
        const { data } = await db.from("posts").select("id").eq("client_id", parsed.target.clientId).maybeSingle();
        id = (data as { id?: string } | null)?.id ?? null;
      }
      return id ? locate(db, id) : [];
    }
    if (parsed.target.kind === "series") return locate(db, parsed.target.id);
    if (parsed.target.kind === "profile") return locate(db, parsed.target.id);
  }

  // 2) 纯数字：按作品客户端编号定位；同时提示可能是 UID（UUID 才可用于账号）
  if (/^\d{1,12}$/.test(q)) {
    const { data } = await db.from("posts")
      .select("id,client_id,title,body_excerpt,image_url,status,author_id,created_at,channel,profiles!posts_author_id_fkey(nickname)")
      .eq("client_id", Number(q)).limit(5);
    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    const restrictions = await restrictionsFor(db, "post", rows.map((row) => row.id as string));
    const reviews = await aiReviewsFor(db, rows.map((row) => row.id as string));
    return rows.map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles as { nickname?: string } | null;
      return {
        targetType: "post" as const,
        targetId: row.id as string,
        title: (row.title as string) || "未命名作品",
        subtitle: (row.body_excerpt as string | null) ?? null,
        author: profile?.nickname ?? null,
        authorId: (row.author_id as string) ?? null,
        status: row.status as string,
        cover: (row.image_url as string | null) ?? null,
        createdAt: (row.created_at as string) ?? null,
        url: postUrl(row.client_id as number | null, row.id as string),
        restrictions: restrictions.get(row.id as string) ?? [],
        aiReviews: reviews.get(row.id as string) ?? [],
      };
    });
  }

  // 3) UUID：可能是作品 / 合集 / 评论 / 用户，全部列出由管理员选择
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) return [];
  const id = q.toLowerCase();
  const out: Candidate[] = [];

  const { data: post } = await db.from("posts")
    .select("id,client_id,title,body_excerpt,image_url,status,author_id,created_at,profiles!posts_author_id_fkey(nickname)")
    .eq("id", id).maybeSingle();
  if (post) {
    const row = post as unknown as Record<string, unknown>;
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles as { nickname?: string } | null;
    const restrictions = await restrictionsFor(db, "post", [id]);
    const reviews = await aiReviewsFor(db, [id]);
    out.push({
      targetType: "post",
      targetId: id,
      title: (row.title as string) || "未命名作品",
      subtitle: (row.body_excerpt as string | null) ?? null,
      author: profile?.nickname ?? null,
      authorId: (row.author_id as string) ?? null,
      status: row.status as string,
      cover: (row.image_url as string | null) ?? null,
      createdAt: (row.created_at as string) ?? null,
      url: postUrl(row.client_id as number | null, id),
      restrictions: restrictions.get(id) ?? [],
      aiReviews: reviews.get(id) ?? [],
    });
  }

  const { data: series } = await db.from("post_series")
    .select("id,title,description,cover_url,review_status,is_public,creator_id,created_at,profiles!post_series_creator_id_fkey(nickname)")
    .eq("id", id).maybeSingle();
  if (series) {
    const row = series as unknown as Record<string, unknown>;
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles as { nickname?: string } | null;
    const restrictions = await restrictionsFor(db, "series", [id]);
    out.push({
      targetType: "series",
      targetId: id,
      title: (row.title as string) || "未命名合集",
      subtitle: (row.description as string | null) ?? null,
      author: profile?.nickname ?? null,
      authorId: (row.creator_id as string) ?? null,
      status: row.review_status as string,
      cover: (row.cover_url as string | null) ?? null,
      createdAt: (row.created_at as string) ?? null,
      url: `${process.env.OFFICIAL_ORIGIN || "https://heika.cloud"}/series/${id}`,
      restrictions: restrictions.get(id) ?? [],
      aiReviews: [],
    });
  }

  const { data: comment } = await db.from("comments")
    .select("id,body,status,author_id,post_id,created_at,profiles!comments_author_id_fkey(nickname)")
    .eq("id", id).maybeSingle();
  if (comment) {
    const row = comment as unknown as Record<string, unknown>;
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles as { nickname?: string } | null;
    const restrictions = await restrictionsFor(db, "comment", [id]);
    out.push({
      targetType: "comment",
      targetId: id,
      title: String(row.body ?? "").slice(0, 60) || "评论",
      subtitle: "评论",
      author: profile?.nickname ?? null,
      authorId: (row.author_id as string) ?? null,
      status: row.status as string,
      cover: null,
      createdAt: (row.created_at as string) ?? null,
      url: null,
      restrictions: restrictions.get(id) ?? [],
      aiReviews: [],
    });
  }

  const { data: user } = await db.from("profiles").select("id,nickname,avatar_url,role,created_at").eq("id", id).maybeSingle();
  if (user) {
    const row = user as unknown as Record<string, unknown>;
    const { data: restriction } = await db.from("community_restrictions")
      .select("active,reason,restricted_until").eq("user_id", id).maybeSingle();
    out.push({
      targetType: "user",
      targetId: id,
      title: (row.nickname as string) || "探索者",
      subtitle: (row.role as string) === "admin" ? "管理员账号" : "用户账号",
      author: (row.nickname as string) || "探索者",
      authorId: id,
      status: restriction?.active ? "restricted" : "active",
      cover: (row.avatar_url as string | null) ?? null,
      createdAt: (row.created_at as string) ?? null,
      url: `${process.env.OFFICIAL_ORIGIN || "https://heika.cloud"}/u/${id}`,
      restrictions: restriction?.active
        ? [{ id: `account:${id}`, kind: "ban", reasonCode: "custom", reasonDetail: String(restriction.reason ?? ""), createdAt: String(row.created_at ?? ""), expiresAt: (restriction.restricted_until as string | null) ?? null }]
        : [],
      aiReviews: [],
    });
  }

  return out;
}

async function notifyAuthor(db: ReturnType<typeof adminClient>, candidate: { authorId: string | null; title: string }, kind: string, reason: string, adminId: string) {
  if (!candidate.authorId) return;
  const { data: notice, error } = await db.from("official_notices").insert({
    title: `内容处置通知：${candidate.title.slice(0, 40)}`,
    body: `你的内容因「${reason}」被${KIND_LABELS[kind] ?? kind}。\n\n如有异议，可在「设置 · 帮助与反馈」中提交申诉。\n\n本通知由管理员操作生成。`,
    audience: "all",
    target_user_id: candidate.authorId,
    action_label: "去申诉",
    action_url: "/?settings=feedback",
    created_by: adminId,
  }).select("id").single();
  if (error || !notice) return;
  await db.from("official_notice_recipients").insert({ notice_id: notice.id, user_id: candidate.authorId });
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await staff(req, "content.read");
    const p = req.nextUrl.searchParams;
    const view = p.get("view") || "overview";

    if (view === "overview") {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const [pending, bans, todayActions, appeals, risk, cases, policies] = await Promise.all([
        db.from("posts").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
        db.from("content_restrictions").select("id", { count: "exact", head: true }).eq("active", true),
        db.from("moderation_audit_logs").select("id", { count: "exact", head: true }).gte("created_at", since).like("action", "manual_%"),
        db.from("moderation_appeals").select("id", { count: "exact", head: true }).eq("status", "open"),
        db.from("risk_events").select("level", { count: "exact" }).gte("created_at", since),
        db.from("moderation_cases").select("id", { count: "exact", head: true }),
        db.from("review_policy_versions").select("version,status,activated_at").order("created_at", { ascending: false }).limit(10),
      ]);
      const byLevel: Record<string, number> = { "0": 0, "1": 0, "2": 0, "3": 0 };
      for (const row of risk.data ?? []) byLevel[String(row.level)] = (byLevel[String(row.level)] ?? 0) + 1;
      const { data: recent } = await db.from("moderation_audit_logs")
        .select("id,actor_id,action,target_type,target_id,reason,created_at,details")
        .order("created_at", { ascending: false }).limit(12);
      return {
        stats: {
          pending_review: pending.count ?? 0,
          active_restrictions: bans.count ?? 0,
          actions_24h: todayActions.count ?? 0,
          open_appeals: appeals.count ?? 0,
          risk_events_24h: risk.count ?? 0,
          risk_by_level: byLevel,
          cases: cases.count ?? 0,
        },
        policies: policies.data ?? [],
        recent: recent ?? [],
      };
    }

    if (view === "bans") {
      const page = Math.max(1, Number(p.get("page")) || 1);
      const limit = 20;
      const { data, count } = await db.from("content_restrictions")
        .select("id,target_type,target_id,kind,reason_code,reason_detail,admin_id,created_at,expires_at,batch_id", { count: "exact" })
        .eq("active", true)
        .order("created_at", { ascending: false })
        .range((page - 1) * limit, page * limit - 1);
      return { items: data ?? [], total: count ?? 0, page, limit };
    }

    if (view === "cases") {
      const page = Math.max(1, Number(p.get("page")) || 1);
      const limit = 20;
      const { data, count } = await db.from("moderation_cases")
        .select("id,target_type,target_id,ai_decision,ai_categories,ai_confidence,model_version,policy_version,human_decision,human_reason,created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * limit, page * limit - 1);
      return { items: data ?? [], total: count ?? 0, page, limit };
    }

    if (view === "policies") {
      const { data } = await db.from("review_policy_versions").select("*").order("created_at", { ascending: false }).limit(50);
      return { items: data ?? [] };
    }

    if (view === "audit") {
      const page = Math.max(1, Number(p.get("page")) || 1);
      const limit = 30;
      const target = p.get("target");
      let query = db.from("moderation_audit_logs")
        .select("id,actor_id,action,target_type,target_id,reason,details,created_at", { count: "exact" })
        .order("created_at", { ascending: false });
      if (target) query = query.eq("target_id", target);
      const { data, count } = await query.range((page - 1) * limit, page * limit - 1);
      const actorIds = [...new Set((data ?? []).map((row) => row.actor_id).filter(Boolean))];
      const { data: actors } = actorIds.length ? await db.from("profiles").select("id,nickname").in("id", actorIds as string[]) : { data: [] };
      const nameById = new Map((actors ?? []).map((row) => [row.id, row.nickname]));
      return {
        items: (data ?? []).map((row) => ({ ...row, actor: nameById.get(row.actor_id as string) ?? null })),
        total: count ?? 0, page, limit,
      };
    }

    if (view === "appeals") {
      const status = p.get("status") || "open";
      const { data } = await db.from("moderation_appeals")
        .select("id,appellant_id,target_type,target_id,target_title,reason,status,review_note,handled_at,created_at")
        .eq("status", status).order("created_at", { ascending: false }).limit(50);
      return { items: data ?? [] };
    }

    if (view === "quality") {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const [decisions, cases, usage] = await Promise.all([
        db.from("ai_review_decisions").select("decision,created_at").gte("created_at", since).limit(5000),
        db.from("moderation_cases").select("human_decision,ai_decision").gte("created_at", since).limit(2000),
        db.from("ai_usage_events").select("cost_usd,tokens_in,tokens_out,created_at").gte("created_at", since).limit(5000),
      ]);
      const published = (decisions.data ?? []).filter((row) => row.decision === "published").length;
      const hidden = (decisions.data ?? []).filter((row) => row.decision === "hidden").length;
      const overturned = (cases.data ?? []).filter((row) => row.human_decision === "overturn").length;
      const upheld = (cases.data ?? []).filter((row) => row.human_decision === "uphold").length;
      const cost = (usage.data ?? []).reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
      return {
        window_days: 30,
        ai_published: published,
        ai_hidden: hidden,
        sampled_cases: (cases.data ?? []).length,
        human_overturn: overturned,
        human_uphold: upheld,
        overturn_rate: overturned + upheld > 0 ? overturned / (overturned + upheld) : null,
        ai_cost_usd: Number(cost.toFixed(4)),
        note: "误判率仅在有可靠人工标注的样本内计算，未复审内容不计入。",
      };
    }

    throw new ApiError(400, "未知的视图");
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const action = String(body.action ?? "");

    if (action === "locate") {
      const { db } = await staff(req, "content.read");
      const q = typeof body.q === "string" ? body.q.trim().slice(0, 300) : "";
      if (!q) throw new ApiError(400, "请输入链接、资源 ID 或用户 UID");
      const items = await locate(db, q);
      return { items };
    }

    if (action === "apply") {
      const { db, user } = await staff(req, "content.manage");
      const targetType = String(body.targetType ?? "") as TargetType;
      const targetId = uuid(body.targetId, "处置对象");
      const kind = String(body.kind ?? "");
      const reasonCode = String(body.reasonCode ?? "");
      const reasonDetail = typeof body.reasonDetail === "string" ? body.reasonDetail.trim() : "";
      if (!TARGET_TYPES.has(targetType)) throw new ApiError(400, "处置对象类型无效");
      if (!ACTION_KINDS.has(kind)) throw new ApiError(400, "处置动作无效");
      if (!REASONS.has(reasonCode)) throw new ApiError(400, "处置原因无效");
      if (reasonDetail.length < 2 || reasonDetail.length > 500) throw new ApiError(400, "请填写 2-500 字的具体理由");

      // 永久封禁属于高影响操作，必须二次验证。
      if (kind === "ban") requireReauth(req, user.id);

      const { data, error } = await db.rpc("moderation_apply", {
        p_target_type: targetType,
        p_target_id: targetId,
        p_kind: kind,
        p_reason_code: reasonCode,
        p_reason_detail: reasonDetail,
        p_admin: user.id,
        p_batch: body.batchId ? uuid(body.batchId, "批次") : null,
        p_expires_at: typeof body.expiresAt === "string" && body.expiresAt ? body.expiresAt : null,
        p_meta: { supersede: true, source: "super_center" },
      });
      if (error) throw new ApiError(400, error.message || "处置失败");

      const label = REASON_LABELS[reasonCode] ?? "其他原因";
      const title = typeof body.targetTitle === "string" ? body.targetTitle : "内容";
      const authorId = typeof body.authorId === "string" ? body.authorId : null;
      if (body.notify !== false) {
        await notifyAuthor(db, { authorId, title }, kind, `${label}：${reasonDetail}`, user.id);
      }
      // 缓存与索引：服务端权威状态已生效，这里清理公开缓存键，失败不影响封禁。
      try {
        const { revalidateTag } = await import("next/cache");
        revalidateTag("public-content");
        revalidateTag(`post:${targetId}`);
      } catch { /* 运行时无缓存标签时忽略 */ }

      return {
        restriction: data,
        effective: true,
        note: "权威封禁已生效；搜索索引与客户端缓存将随后刷新。",
      };
    }

    if (action === "revoke") {
      const { db, user } = await staff(req, "content.manage");
      const restrictionId = uuid(body.restrictionId, "处置记录");
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 2) throw new ApiError(400, "请填写恢复理由");
      const { data: restrictionRow } = await db
        .from("content_restrictions")
        .select("target_type,target_id,kind")
        .eq("id", restrictionId)
        .maybeSingle();
      const { data, error } = await db.rpc("moderation_revoke", {
        p_restriction_id: restrictionId, p_admin: user.id, p_reason: reason,
      });
      if (error) throw new ApiError(400, error.message || "恢复失败");
      if (restrictionRow?.target_type === "post" && restrictionRow?.target_id) {
        try {
          const { data: postRow } = await db
            .from("posts")
            .select("author_id,title,client_id")
            .eq("id", restrictionRow.target_id)
            .maybeSingle();
          if (postRow?.author_id) {
            const { dispatchUserInboxNotice } = await import("@/lib/server/inbox-notices");
            await dispatchUserInboxNotice(db, {
              userId: String(postRow.author_id),
              actorId: user.id,
              title: `内容恢复通知：${String(postRow.title || "你的作品").slice(0, 40)}`,
              body: `你的作品已解除限制并恢复正常状态。\n\n恢复说明：${reason}`,
              actionLabel: "查看作品",
              actionUrl: `/p/${postRow.client_id ?? restrictionRow.target_id}`,
            });
          }
        } catch { /* ignore */ }
      }
      try {
        const { revalidateTag } = await import("next/cache");
        revalidateTag("public-content");
      } catch { /* ignore */ }
      return { restriction: data, restored: true };
    }

    if (action === "batch") {
      const { db, user } = await staff(req, "content.manage");
      requireReauth(req, user.id);
      const kind = String(body.kind ?? "");
      const reasonCode = String(body.reasonCode ?? "");
      const reasonDetail = typeof body.reasonDetail === "string" ? body.reasonDetail.trim() : "";
      const targets = Array.isArray(body.targets) ? body.targets.slice(0, 50) : [];
      if (!ACTION_KINDS.has(kind)) throw new ApiError(400, "处置动作无效");
      if (!REASONS.has(reasonCode)) throw new ApiError(400, "处置原因无效");
      if (reasonDetail.length < 2) throw new ApiError(400, "请填写具体理由");
      if (!targets.length) throw new ApiError(400, "请选择处置对象");
      const batchId = crypto.randomUUID();
      const results: Array<{ targetId: string; ok: boolean; error?: string }> = [];
      for (const target of targets) {
        const targetType = String(target?.targetType ?? "");
        const targetId = String(target?.targetId ?? "");
        if (!TARGET_TYPES.has(targetType) || !/^[0-9a-f-]{36}$/i.test(targetId)) {
          results.push({ targetId, ok: false, error: "对象无效" });
          continue;
        }
        const { error } = await db.rpc("moderation_apply", {
          p_target_type: targetType, p_target_id: targetId, p_kind: kind,
          p_reason_code: reasonCode, p_reason_detail: reasonDetail,
          p_admin: user.id, p_batch: batchId, p_expires_at: null,
          p_meta: { supersede: true, source: "super_center_batch" },
        });
        results.push({ targetId, ok: !error, error: error?.message });
      }
      return { batchId, results, succeeded: results.filter((item) => item.ok).length, failed: results.filter((item) => !item.ok).length };
    }

    if (action === "deep-review") {
      const { db, user } = await staff(req, "ai.review");
      const targetId = uuid(body.targetId, "复审对象");
      const { data: post } = await db.from("posts").select("id,title,body,status").eq("id", targetId).maybeSingle();
      if (!post) throw new ApiError(404, "作品不存在");
      // 复用现有审核队列；同一时间只保留一个进行中的 review_pending 批次。
      const { data: active } = await db.from("ai_task_batches")
        .select("id").eq("task_type", "review_pending").in("status", ["queued", "running", "paused"])
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      let batchId = active?.id as string | undefined;
      if (!batchId) {
        const { data: created, error } = await db.from("ai_task_batches").insert({
          task_type: "review_pending", status: "queued", created_by: user.id,
          config_snapshot: { source: "super_center", deep: true }, total_count: 1,
        }).select("id").single();
        if (error || !created) throw new ApiError(503, "复审任务创建失败");
        batchId = created.id;
      }
      const { data: item, error: itemError } = await db.from("ai_task_items").upsert({
        batch_id: batchId, post_id: targetId,
        content_hash: "", status: "pending", attempts: 0,
      }, { onConflict: "batch_id,post_id" }).select("id").single();
      if (itemError) throw new ApiError(503, "复审任务入队失败");
      await db.from("moderation_audit_logs").insert({
        actor_id: user.id, action: "ai_deep_review_queued", target_type: "post", target_id: targetId,
        reason: "管理员发起 AI 深度复审", details: { batch_id: batchId, item_id: item?.id },
      });
      return { queued: true, batchId, itemId: item?.id, note: "已加入 AI 复审队列。封禁等人工处置不依赖模型返回，可随时直接执行。" };
    }

    if (action === "case") {
      const { db, user } = await staff(req, "content.review");
      const humanDecision = String(body.humanDecision ?? "");
      const humanReason = typeof body.humanReason === "string" ? body.humanReason.trim() : "";
      if (!["uphold", "overturn", "partial"].includes(humanDecision)) throw new ApiError(400, "人工结论无效");
      if (humanReason.length < 2) throw new ApiError(400, "请填写具体理由");
      const { data, error } = await db.from("moderation_cases").insert({
        target_type: TARGET_TYPES.has(String(body.targetType)) ? String(body.targetType) : "post",
        target_id: body.targetId ? String(body.targetId) : null,
        ai_decision: typeof body.aiDecision === "string" ? body.aiDecision : null,
        ai_categories: Array.isArray(body.aiCategories) ? body.aiCategories.slice(0, 8).map(String) : [],
        ai_confidence: typeof body.aiConfidence === "number" ? body.aiConfidence : null,
        model_version: typeof body.modelVersion === "string" ? body.modelVersion : null,
        policy_version: typeof body.policyVersion === "string" ? body.policyVersion : null,
        human_decision: humanDecision,
        human_reason: humanReason,
        evidence: typeof body.evidence === "object" && body.evidence ? body.evidence : {},
        redacted: body.redacted !== false,
        created_by: user.id,
      }).select("id").single();
      if (error) throw new ApiError(400, error.message || "案例保存失败");
      return data;
    }

    if (action === "policy") {
      const { db, user } = await staff(req, "policy.manage");
      const version = typeof body.version === "string" ? body.version.trim().slice(0, 40) : "";
      const status = String(body.status ?? "");
      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : "";
      if (!version) throw new ApiError(400, "请填写策略版本号");
      if (!["draft", "canary", "active", "retired"].includes(status)) throw new ApiError(400, "策略状态无效");
      // 激活新版本前，旧版本自动退役；单活跃版本避免规则冲突。
      if (status === "active") {
        await db.from("review_policy_versions").update({ status: "retired", retired_at: new Date().toISOString() }).eq("status", "active");
      }
      const { data, error } = await db.from("review_policy_versions").upsert({
        version, status, notes,
        config: typeof body.config === "object" && body.config ? body.config : {},
        created_by: user.id,
        activated_at: status === "active" ? new Date().toISOString() : null,
      }, { onConflict: "version" }).select().single();
      if (error) throw new ApiError(400, error.message || "策略保存失败");
      await db.from("moderation_audit_logs").insert({
        actor_id: user.id, action: "policy_update", target_type: "policy", target_id: version,
        reason: notes || `策略状态：${status}`, details: { status },
      });
      return data;
    }

    if (action === "appeal") {
      const { db, user } = await staff(req, "appeals.manage");
      const appealId = uuid(body.appealId, "申诉");
      const status = String(body.status ?? "");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
      if (!["accepted", "rejected"].includes(status)) throw new ApiError(400, "申诉处理结果无效");
      if (note.length < 2) throw new ApiError(400, "请填写处理说明");
      const { data, error } = await db.from("moderation_appeals").update({
        status, review_note: note, handled_by: user.id, handled_at: new Date().toISOString(),
      }).eq("id", appealId).eq("status", "open").select("id,target_type,target_id").maybeSingle();
      if (error) throw new ApiError(400, error.message || "申诉处理失败");
      if (!data) throw new ApiError(409, "该申诉已被处理");
      // 申诉通过：只解除对应对象的一条封禁，不无条件公开其他限制。
      if (status === "accepted" && data.target_id) {
        const { data: active } = await db.from("content_restrictions")
          .select("id").eq("target_type", "post").eq("target_id", data.target_id).eq("active", true).limit(1).maybeSingle();
        if (active?.id) {
          await db.rpc("moderation_revoke", { p_restriction_id: active.id, p_admin: user.id, p_reason: `申诉通过：${note}` });
        }
      }
      return { handled: true };
    }

    throw new ApiError(400, "未知的管理操作");
  });
}

export const dynamic = "force-dynamic";
