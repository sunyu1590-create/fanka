import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { matchFaq, FAQ_CATEGORIES, FAQ_CATEGORY_LABELS } from "@/lib/support-faq";

export const dynamic = "force-dynamic";

/**
 * 客服中心用户侧接口。
 *
 * - GET  ?mode=faqs    读取 FAQ 列表（可搜索）
 * - GET  ?mode=ask     AI 客服：基于数据库 FAQ 做匹配（不调用外部模型 API）
 * - GET  ?mode=tickets 我的工单列表
 * - POST              新建工单 / 追加回复 / 关闭工单
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const mode = req.nextUrl.searchParams.get("mode") || "faqs";
    const query = (req.nextUrl.searchParams.get("q") || "").trim();

    if (mode === "faqs") {
      let request = db.from("support_faqs").select("id,category,question,answer,keywords,hits,sort_order").eq("active", true);
      if (query) request = request.or(`question.ilike.%${query}%,answer.ilike.%${query}%`);
      const { data, error } = await request.order("sort_order").limit(60);
      dbError(error);
      return {
        categories: FAQ_CATEGORIES.map((key) => ({ key, label: FAQ_CATEGORY_LABELS[key] })),
        items: data || [],
      };
    }

    if (mode === "ask") {
      if (!query) throw new ApiError(400, "请输入你想了解的问题");
      const admin = adminClient();
      const { data } = await admin.from("support_faqs").select("id,question,answer,keywords,category").eq("active", true).limit(200);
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
    const { db, user } = await context(req, true);
    const body = await jsonBody(req);
    const action = String(body.action || "create");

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
