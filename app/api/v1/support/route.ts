import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { matchFaq, matchFaqMultiTurn, FAQ_CATEGORIES, FAQ_CATEGORY_LABELS, FAQ_GROUPS } from "@/lib/support-faq";
import { completeAiChat } from "@/lib/server/ai-provider";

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
  return respond(async () => {
    const { db, user } = await context(req, false);
    const mode = req.nextUrl.searchParams.get("mode") || "faqs";
    const query = (req.nextUrl.searchParams.get("q") || "").trim();

    if (mode === "faqs") {
      let request = db.from("support_faqs").select("id,category,question,answer,keywords,hits,sort_order").eq("active", true);
      if (query) request = request.or(`question.ilike.%${query}%,answer.ilike.%${query}%`);
      const { data, error } = await request.order("sort_order").limit(200);
      dbError(error);
      return {
        categories: FAQ_CATEGORIES.map((key) => ({ key, label: FAQ_CATEGORY_LABELS[key] })),
        groups: FAQ_GROUPS,
        items: data || [],
      };
    }

    if (mode === "ask") {
      if (!query) throw new ApiError(400, "请输入你想了解的问题");
      const admin = adminClient();
      const { data } = await admin.from("support_faqs").select("id,question,answer,keywords,category").eq("active", true).limit(300);
      const matched = matchFaq(query, data || []);
      // 命中统计：用于反向优化产品与 FAQ
      if (matched.length) {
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
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const action = String(body.action || "create");

    // 多轮 AI 客服：游客也能问，但游客只走数据库检索式答复（不消耗模型额度）。
    if (action === "chat") {
      const { db, user } = await context(req, false);
      return chat(db, user?.id ?? null, body);
    }

    const { db, user } = await context(req, true);

    if (action === "create") {
      const subject = String(body.subject || "").trim();
      const content = String(body.content || "").trim();
      if (subject.length < 4) throw new ApiError(400, "请简要描述你的问题（至少 4 个字）");
      if (content.length < 10) throw new ApiError(400, "请把情况说明写清楚（至少 10 个字）");
      const category = String(body.category || "general");
      const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 5) : [];
      const { data: ticket, error } = await db
        .from("support_tickets")
        .insert({
          user_id: user!.id,
          category,
          subject: subject.slice(0, 120),
          attachments,
          faq_hits: Number(body.faqHits || 0),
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
      await db.from("support_tickets").update({ rating }).eq("id", ticketId);
      return { ok: true };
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
) {
  const turns = Array.isArray(body.messages) ? body.messages : [];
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
  const matched = matchFaqMultiTurn(lastUser.content, userHistory, rows || [], 4);

  if (matched.length) {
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
      purpose: "other",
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
