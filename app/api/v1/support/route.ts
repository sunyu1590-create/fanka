import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";
import { matchFaq, matchFaqMultiTurn, BUILTIN_SUPPORT_FAQS, FAQ_CATEGORIES, FAQ_CATEGORY_LABELS, FAQ_GROUPS, type FaqRow } from "@/lib/support-faq";

const SUPPORT_RATE_WINDOW_MS = 60_000;
const supportRateHolder = globalThis as unknown as { __heikaSupportRate?: Map<string, { at: number; count: number }> };
if (!supportRateHolder.__heikaSupportRate) supportRateHolder.__heikaSupportRate = new Map();

function enforceSupportRate(req: NextRequest, bucket: string, limit: number) {
  const ip = clientIp(req) || "unknown";
  const key = `${bucket}:${ip}`;
  const map = supportRateHolder.__heikaSupportRate!;
  const now = Date.now();
  let entry = map.get(key);
  if (!entry || now - entry.at >= SUPPORT_RATE_WINDOW_MS) {
    entry = { at: now, count: 0 };
    map.set(key, entry);
    if (map.size > 5000) {
      for (const [k, v] of map) if (now - v.at >= SUPPORT_RATE_WINDOW_MS) map.delete(k);
      if (map.size > 5000) map.clear();
    }
  }
  entry.count += 1;
  if (entry.count > limit) {
    throw new ApiError(429, "操作过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      details: { limitType: `support_${bucket}`, retryAfterSeconds: 60 },
      headers: { "Retry-After": "60" },
    });
  }
}

function isSafeAttachmentUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || /[\u0000-\u001f\u007f\s\\]/.test(trimmed)) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function sanitizeAttachments(raw: unknown): unknown[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ApiError(400, "附件格式无效");
  const out: unknown[] = [];
  for (const item of raw.slice(0, 5)) {
    if (typeof item === "string") {
      if (!isSafeAttachmentUrl(item)) throw new ApiError(400, "附件链接无效");
      out.push(item.trim());
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const clean: Record<string, unknown> = {};
      if (typeof rec.url === "string") {
        if (!isSafeAttachmentUrl(rec.url)) throw new ApiError(400, "附件链接无效");
        clean.url = rec.url.trim();
      }
      if (typeof rec.path === "string") {
        const rawPath = rec.path.trim();
        let decodedOnce = rawPath;
        let decodedTwice = rawPath;
        try {
          decodedOnce = decodeURIComponent(rawPath);
          decodedTwice = decodeURIComponent(decodedOnce);
        } catch {
          throw new ApiError(400, "附件路径无效");
        }
        if (
          !rawPath ||
          rawPath.length > 500 ||
          rawPath.startsWith("/") ||
          decodedOnce.startsWith("/") ||
          decodedTwice.startsWith("/") ||
          /[\u0000-\u001f\u007f\\]/.test(rawPath) ||
          /[\u0000-\u001f\u007f\\]/.test(decodedOnce) ||
          /[\u0000-\u001f\u007f\\]/.test(decodedTwice) ||
          rawPath.includes("..") ||
          decodedOnce.includes("..") ||
          decodedTwice.includes("..")
        ) {
          throw new ApiError(400, "附件路径无效");
        }
        clean.path = rawPath;
      }
      if (!clean.url && !clean.path) throw new ApiError(400, "附件缺少有效地址");
      if (typeof rec.name === "string") clean.name = rec.name.trim().slice(0, 160);
      if (typeof rec.mime === "string") clean.mime = rec.mime.trim().slice(0, 100);
      if (rec.size !== undefined) {
        const size = Number(rec.size);
        if (!Number.isFinite(size) || size < 0 || size > 100 * 1024 * 1024) throw new ApiError(400, "附件大小无效");
        clean.size = Math.floor(size);
      }
      out.push(clean);
    } else {
      throw new ApiError(400, "附件格式无效");
    }
  }
  return out;
}

function sanitizeFaqHits(raw: unknown): number {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.min(1000, Math.max(0, Math.floor(num)));
}

function mergeBuiltinFaqs(remote: FaqRow[] | null | undefined): FaqRow[] {
  const list = Array.isArray(remote) ? remote : [];
  const seen = new Set(list.map((item) => item.question.trim()));
  return [
    ...list,
    ...BUILTIN_SUPPORT_FAQS.filter((item) => !seen.has(item.question.trim())),
  ];
}
import { completeAiChat, detectAiSource, type AiSource } from "@/lib/server/ai-provider";

export const dynamic = "force-dynamic";

/**
 * 客服中心用户侧接口。
 *
 * - GET  ?mode=faqs    读取 FAQ 列表（可搜索）
 * - GET  ?mode=ask     单轮 AI 客服：基于数据库 FAQ 检索（不调用外部模型）
 * - POST action=chat   多轮 AI 客服：带上历史轮次做检索增强，有密钥时用 DeepSeek 生成更自然的答复
 * - GET  ?mode=tickets 我的工单列表
 * - GET  ?mode=messages  工单消息
 * - POST              新建工单 / 追加回复 / 关闭工单 / 工单评分
 */

type ChatTurn = { role: "user" | "assistant"; content: string };

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("mode") || "faqs";
  const res = await respond(async () => {
    const { db, user } = await context(req, false);
    const query = (req.nextUrl.searchParams.get("q") || "").trim();

    if (mode === "faqs") {
      let request = db.from("support_faqs").select("id,category,question,answer,keywords,hits,sort_order").eq("active", true);
      const safeQ = query.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").slice(0, 80);
      if (safeQ) request = request.or(`question.ilike.%${safeQ}%,answer.ilike.%${safeQ}%`);
      const { data, error } = await request.order("sort_order").limit(200);
      dbError(error);
      return {
        categories: FAQ_CATEGORIES.map((key) => ({ key, label: FAQ_CATEGORY_LABELS[key] })),
        groups: FAQ_GROUPS,
        items: data || [],
      };
    }

    if (mode === "ask") {
      enforceSupportRate(req, "ask", 20);
      if (!query) throw new ApiError(400, "请输入你想了解的问题");
      const admin = adminClient();
      const { data } = await admin.from("support_faqs").select("id,question,answer,keywords,category,hits").eq("active", true).limit(300);
      const matched = matchFaq(query.slice(0, 500), mergeBuiltinFaqs(data as FaqRow[] | null));
      // 命中统计：用于反向优化产品与 FAQ
      if (matched.length && !matched[0].row.id.startsWith("builtin-")) {
        await admin.from("support_faqs").update({ hits: (matched[0].row.hits || 0) + 1 }).eq("id", matched[0].row.id);
      }
      return {
        answer: matched[0]?.row.answer || "",
        question: matched[0]?.row.question || "",
        score: matched[0]?.score || 0,
        related: matched.slice(1, 4).map((item) => ({ question: item.row.question, answer: item.row.answer })),
        fallback: !matched.length,
      };
    }

    // 黑卡动态时间线：公告与要闻按时间合并。
    if (mode === "timeline") {
      const admin = adminClient();
      const { data } = await admin
        .from("heika_timeline")
        .select("kind,ref_id,title,excerpt,category,published_at")
        .order("published_at", { ascending: false })
        .limit(30);
      return { items: data || [] };
    }

    if (mode === "tickets") {
      if (!user) return { items: [] };
      const { data, error } = await db
        .from("support_tickets")
        .select("id,category,subject,status,created_at,updated_at,first_response_at,resolved_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      dbError(error);
      return { items: data || [] };
    }

    if (mode === "messages") {
      if (!user) throw new ApiError(401, "请先登录");
      const ticketId = req.nextUrl.searchParams.get("ticketId") || "";
      const { data: ticket } = await db.from("support_tickets").select("id,user_id,subject,status,assignee_id").eq("id", ticketId).maybeSingle();
      if (!ticket || ticket.user_id !== user.id) throw new ApiError(404, "工单不存在");
      const { data, error } = await db
        .from("support_ticket_messages")
        .select("id,author_id,is_staff,body,created_at")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true });
      dbError(error);
      return { ticket, messages: data || [] };
    }

    throw new ApiError(400, "模式无效");
  });
  if (mode === "tickets" || mode === "messages") {
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("Vary", "Authorization");
  }
  return res;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const action = String(body.action || "create");
    enforceSupportRate(req, action === "chat" ? "chat" : "mutate", action === "create" || action === "chat.handoff" ? 10 : 15);

    // 多轮 AI 客服：游客也能问，但游客只走数据库检索式答复（不消耗模型额度）。
    if (action === "chat") {
      const { db, user } = await context(req, false);
      return chat(db, user?.id ?? null, body, detectAiSource(req, "web"));
    }

    const { db, user } = await context(req, true);
    const admin = adminClient();

    if (action === "create") {
      const subject = String(body.subject || "").trim();
      const content = String(body.content || "").trim();
      if (subject.length < 4) throw new ApiError(400, "请简要描述你的问题（至少 4 个字）");
      if (content.length < 10) throw new ApiError(400, "请把情况说明写清楚（至少 10 个字）");
      const category = String(body.category || "general").trim().slice(0, 40) || "general";
      const attachments = sanitizeAttachments(body.attachments);
      const faqHits = sanitizeFaqHits(body.faqHits);
      const { data: ticket, error } = await db
        .from("support_tickets")
        .insert({
          user_id: user!.id,
          category,
          subject: subject.slice(0, 120),
          attachments,
          faq_hits: faqHits,
          status: "open",
        })
        .select("id,subject,status,created_at")
        .single();
      dbError(error);
      if (!ticket) throw new ApiError(503, "工单创建失败，请稍后重试");
      await db.from("support_ticket_messages").insert({
        ticket_id: ticket.id,
        author_id: user!.id,
        is_staff: false,
        body: content.slice(0, 5000),
        attachments,
      });
      // 工单创建即进入站内通知中心（用户可在客服中心看到进度）
      return { ticket };
    }

    if (action === "reply") {
      const ticketId = String(body.ticketId || "");
      const content = String(body.content || "").trim();
      if (!content) throw new ApiError(400, "请填写回复内容");
      const { data: ticket } = await db.from("support_tickets").select("id,user_id,status").eq("id", ticketId).maybeSingle();
      if (!ticket || ticket.user_id !== user!.id) throw new ApiError(404, "工单不存在");
      await db.from("support_ticket_messages").insert({
        ticket_id: ticketId,
        author_id: user!.id,
        is_staff: false,
        body: content.slice(0, 5000),
      });
      await db.from("support_tickets").update({ status: ticket.status === "closed" ? "closed" : "claimed", updated_at: new Date().toISOString() }).eq("id", ticketId);
      return { ok: true };
    }

    if (action === "close") {
      const ticketId = String(body.ticketId || "");
      const { data: ticket } = await db.from("support_tickets").select("id,user_id,status").eq("id", ticketId).maybeSingle();
      if (!ticket || ticket.user_id !== user!.id) throw new ApiError(404, "工单不存在");
      await db.from("support_tickets").update({ status: "closed", updated_at: new Date().toISOString() }).eq("id", ticketId);
      return { ok: true };
    }

    if (action === "rate") {
      const ticketId = String(body.ticketId || "");
      const rating = Number(body.rating || 0);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, "评分无效");
      const { data: ticket } = await db.from("support_tickets").select("id,user_id").eq("id", ticketId).maybeSingle();
      if (!ticket || ticket.user_id !== user!.id) throw new ApiError(404, "工单不存在");
      await db.from("support_tickets").update({ rating, rating_note: String(body.note || "").trim().slice(0, 500) || null }).eq("id", ticketId);
      // 低分工单自动提级：客服工作台按 priority 排序，优先处理。
      if (rating <= 2) {
        await db.from("support_tickets").update({ priority: 5 }).eq("id", ticketId);
      }
      return { ok: true };
    }

    // FAQ 有帮助/没帮助反馈：命中数据直接反哺 FAQ 排序。
    if (action === "faq.feedback") {
      const faqId = String(body.faqId || "");
      const helpful = body.helpful === true;
      if (!faqId) throw new ApiError(400, "缺少问题 ID");
      const { error } = await admin.from("support_faq_feedback").insert({ faq_id: faqId, user_id: user!.id, helpful });
      dbError(error);
      // 计数走 RPC 增量更新，避免读改写竞态。
      await admin.rpc("apply_faq_feedback", { p_faq_id: faqId, p_helpful: helpful });
      return { ok: true };
    }

    // 智能路由：按问题描述预判类型并附上相关 FAQ，减少无效工单。
    if (action === "route") {
      const subject = String(body.subject || "").trim();
      const content = String(body.content || "").trim();
      const text = `${subject} ${content}`.trim();
      if (!text) throw new ApiError(400, "请先描述问题");
      const admin = adminClient();
      const { data: faqs } = await admin.from("support_faqs").select("id,question,answer,keywords,category,hits").eq("active", true).limit(200);
      const matched = matchFaqMultiTurn(text, [], faqs || [], 4);
      const category = inferTicketCategory(text);
      return {
        category,
        matched: matched.map((item) => ({ id: item.row.id, question: item.row.question, answer: item.row.answer })),
        relatedFaqIds: matched.map((item) => item.row.id),
      };
    }

    // AI 转人工：把完整对话作为工单正文附带，客服接手时能看到上下文。
    if (action === "chat.handoff") {
      const transcript = Array.isArray(body.messages) ? body.messages : [];
      const subject = String(body.subject || "").trim();
      const lines = transcript
        .flatMap((entry: unknown) => {
          if (!entry || typeof entry !== "object") return [];
          const item = entry as Record<string, unknown>;
          if (item.role !== "user" && item.role !== "assistant") return [];
          const content = typeof item.content === "string" ? item.content.trim().slice(0, 2000) : "";
          return content ? [`${item.role === "user" ? "用户" : "客服"}：${content}`] : [];
        })
        .join("\n");
      if (!lines) throw new ApiError(400, "没有可转交的对话");
      const title = (subject || lines.split("\n")[0] || "AI 客服转人工").slice(0, 100);
      const { data: ticket, error } = await db
        .from("support_tickets")
        .insert({ user_id: user!.id, category: "general", subject: title, faq_hits: sanitizeFaqHits(body.faqHits), status: "open", priority: 3 })
        .select("id,subject,status,created_at")
        .single();
      dbError(error);
      if (!ticket) throw new ApiError(503, "转人工失败，请稍后重试");
      await db.from("support_ticket_messages").insert({
        ticket_id: ticket.id,
        author_id: user!.id,
        is_staff: false,
        body: `由 AI 客服转人工，以下是完整对话：\n${lines}`.slice(0, 5000),
      });
      return { ticket };
    }

    throw new ApiError(400, "操作无效");
  });
}

/**
 * 多轮 AI 客服。
 *
 * 检索层始终以数据库 FAQ 为唯一事实来源（不编造价格、时效与功能）；
 * 命中足够时用 DeepSeek 把检索结果组织成更自然的多轮答复，没配密钥或调用失败时
 * 直接回退到检索式答案，保证任何时候都能得到可用回复。
 */
async function chat(
  db: Awaited<ReturnType<typeof context>>["db"],
  userId: string | null,
  body: Record<string, unknown>,
  source: AiSource = "web",
) {
  const turns = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  const history: ChatTurn[] = [];
  for (const entry of turns) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    if (item.role !== "user" && item.role !== "assistant") continue;
    const content = typeof item.content === "string" ? item.content.trim().slice(0, 1200) : "";
    if (content) history.push({ role: item.role, content });
  }
  const lastUser = [...history].reverse().find((turn) => turn.role === "user");
  if (!lastUser) throw new ApiError(400, "请先描述你的问题");

  const admin = adminClient();
  const { data: rows } = await admin
    .from("support_faqs")
    .select("id,question,answer,keywords,category,hits")
    .eq("active", true)
    .limit(300);

  const userHistory = history.filter((turn) => turn.role === "user").slice(0, -1).map((turn) => turn.content);
  const matched = matchFaqMultiTurn(lastUser.content, userHistory, mergeBuiltinFaqs(rows as FaqRow[] | null), 4);

  if (matched.length && !matched[0].row.id.startsWith("builtin-")) {
    await admin.from("support_faqs").update({ hits: (matched[0].row.hits || 0) + 1 }).eq("id", matched[0].row.id);
  }

  const related = matched.slice(1, 4).map((item) => ({ question: item.row.question, answer: item.row.answer }));
  const sources = matched.map((item) => ({ id: item.row.id, question: item.row.question, answer: item.row.answer, category: item.row.category }));

  // 没有命中：不调模型，直接引导人工工单，避免模型自由发挥。
  if (!matched.length) {
    return {
      answer: "",
      fallback: true,
      related,
      sources,
      mode: "retrieval" as const,
      suggestTicket: true,
    };
  }

  // 游客不消耗模型额度：直接回退到检索式答案。
  if (!userId) {
    return {
      answer: matched[0].row.answer,
      fallback: false,
      related,
      sources,
      mode: "retrieval" as const,
    };
  }

  // 配额：登录用户每分钟 6 次、每天 40 次，超出后仍返回检索式答案。
  const { data: allowed } = await db.rpc("consume_support_ai_slot", { p_user_id: userId });
  if (allowed === false) {
    return {
      answer: matched[0].row.answer,
      fallback: false,
      related,
      sources,
      mode: "retrieval" as const,
      quotaLimited: true,
    };
  }

  try {
    const knowledge = sources
      .map((source, index) => `【资料 ${index + 1}】问题：${source.question}\n答案：${source.answer}`)
      .join("\n\n");
    const dialogue = history
      .slice(-8)
      .map((turn) => `${turn.role === "user" ? "用户" : "客服"}：${turn.content}`)
      .join("\n");
    const completion = await completeAiChat({
      purpose: "support_chat",
      source,
      maxTokens: 900,
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content: [
            "你是黑卡 HEIKA 的中文客服。",
            "只能依据下方「官方资料」回答问题：资料里没有的信息一律说明暂未收录，并建议用户提交人工工单，不要编造价格、时效、功能或联系方式。",
            "回答用简短的中文段落，先直接给结论再补充要点，通常不超过 200 字。",
            "如果用户的问题依赖上文，要结合上文继续回答；不要重复罗列全部资料。",
            "不要输出 Markdown 标题或列表符号，不要自称 AI。",
          ].join(""),
        },
        { role: "user", content: `官方资料：\n${knowledge}\n\n对话记录：\n${dialogue}` },
        { role: "user", content: `请基于官方资料回答最后一句用户提问。只输出答复正文。` },
      ],
    });
    const text = completion.output.trim();
    if (!text) throw new Error("empty");
    return {
      answer: text,
      fallback: false,
      related,
      sources,
      mode: "ai" as const,
    };
  } catch {
    // 模型不可用（未配置密钥 / 超时 / 限流）时回退到检索式答案，客服不能因为模型故障而失声。
    return {
      answer: matched[0].row.answer,
      fallback: false,
      related,
      sources,
      mode: "retrieval" as const,
      modelUnavailable: true,
    };
  }
}

/** 按关键词预判工单类型：命中即归类，猜错也能在表单里手动改。 */
function inferTicketCategory(text: string) {
  const rules: [string, string][] = [
    ["account", "账号|登录|注册|密码|验证码|邮箱|手机号|绑定|注销|封禁|限制|申诉"],
    ["content", "作品|发布|审核|下架|驳回|评论|举报|违规|内容|标题|封面"],
    ["payment", "付款|订单|退款|赞赏|支付|发票|打赏|到账|卡密|激活码|兑换"],
    ["membership", "会员|Pro|Plus|额度|翻卡|存储|广告|要闻|权益|到期|续费"],
    ["student", "学生|学号|学校|见面活动|答题|赠|认证"],
    ["suggestion", "建议|希望|能不能|可以加|想要|功能|优化|体验"],
  ];
  for (const [category, pattern] of rules) {
    if (new RegExp(pattern, "i").test(text)) return category;
  }
  return "general";
}
