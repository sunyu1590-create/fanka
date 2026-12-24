import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";

export const dynamic = "force-dynamic";

const EXPORT_STATUS_SET = new Set(["queued", "processing", "done", "rejected"]);

/**
 * 客服后台：工单工作台（认领 / 分配 / 回复 / 关闭）、数据导出申请队列、FAQ 管理、快捷回复模板与运营统计。
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requirePermission(req, "reports.manage");
    const mode = req.nextUrl.searchParams.get("mode") || "tickets";
    const admin = adminClient();

    if (mode === "tickets") {
      const status = req.nextUrl.searchParams.get("status") || "";
      let request = db
        .from("support_tickets")
        .select("id,user_id,category,subject,status,assignee_id,created_at,updated_at,first_response_at,resolved_at,rating,faq_hits")
        .order("created_at", { ascending: false })
        .limit(200);
      if (status && status !== "all") request = request.eq("status", status);
      const { data, error } = await request;
      dbError(error);
      const staffIds = [...new Set((data || []).map((row) => row.assignee_id).filter(Boolean))] as string[];
      const { data: staff } = staffIds.length
        ? await db.from("profiles").select("id,nickname").in("id", staffIds)
        : { data: [] as { id: string; nickname: string }[] };
      const staffNames = Object.fromEntries((staff || []).map((row) => [row.id, row.nickname || "客服"]));
      return {
        items: (data || []).map((row) => ({ ...row, assignee_name: row.assignee_id ? staffNames[row.assignee_id] || "客服" : null })),
      };
    }

    if (mode === "exports") {
      const status = req.nextUrl.searchParams.get("status") || "";
      let request = admin
        .from("data_export_requests")
        .select("id,user_id,kind,status,note,priority,created_at,updated_at")
        .order("priority", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(200);
      if (status && status !== "all" && EXPORT_STATUS_SET.has(status)) {
        request = request.eq("status", status);
      }
      const { data, error } = await request;
      dbError(error);
      const userIds = [...new Set((data || []).map((row) => row.user_id).filter(Boolean))] as string[];
      const { data: profiles } = userIds.length
        ? await admin.from("profiles").select("id,nickname,email,membership_tier").in("id", userIds)
        : { data: [] as { id: string; nickname: string | null; email: string | null; membership_tier: string | null }[] };
      const profileMap = Object.fromEntries((profiles || []).map((row) => [row.id, row]));
      return {
        items: (data || []).map((row) => {
          const profile = profileMap[row.user_id];
          return {
            ...row,
            nickname: profile?.nickname || profile?.email || "用户",
            email: profile?.email || "",
            membership_tier: profile?.membership_tier || "free",
          };
        }),
      };
    }

    if (mode === "messages") {
      const ticketId = req.nextUrl.searchParams.get("ticketId") || "";
      const { data, error } = await db
        .from("support_ticket_messages")
        .select("id,ticket_id,author_id,is_staff,body,created_at")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true });
      dbError(error);
      return { messages: data || [] };
    }

    if (mode === "faqs") {
      const { data, error } = await db
        .from("support_faqs")
        .select("id,category,question,answer,keywords,hits,active,sort_order,updated_at")
        .order("sort_order")
        .limit(300);
      dbError(error);
      return { items: data || [] };
    }

    if (mode === "templates") {
      const { data, error } = await db
        .from("support_ticket_templates")
        .select("id,title,body,category,uses,active,created_at")
        .order("uses", { ascending: false });
      dbError(error);
      return { items: data || [] };
    }

    if (mode === "stats") {
      const [{ data, error }, { data: exportRows }] = await Promise.all([
        db
          .from("support_tickets")
          .select("id,status,created_at,first_response_at,resolved_at,rating,faq_hits,assignee_id")
          .limit(2000),
        admin
          .from("data_export_requests")
          .select("id,status,priority")
          .limit(2000),
      ]);
      dbError(error);
      const rows = data || [];
      const exportsList = exportRows || [];
      const now = Date.now();
      const firstResponseHours = rows
        .filter((row) => row.first_response_at)
        .map((row) => (new Date(row.first_response_at).getTime() - new Date(row.created_at).getTime()) / 3600_000);
      const resolveHours = rows
        .filter((row) => row.resolved_at)
        .map((row) => (new Date(row.resolved_at).getTime() - new Date(row.created_at).getTime()) / 3600_000);
      const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
      const open = rows.filter((row) => row.status === "open" || row.status === "claimed");
      const overdue24h = open.filter((row) => now - new Date(row.created_at).getTime() > 24 * 3600_000);
      const ratings = rows.map((row) => row.rating).filter((value): value is number => typeof value === "number");
      const pendingExports = exportsList.filter((row) => row.status === "queued" || row.status === "processing").length;
      const { data: faqRows } = await db.from("support_faqs").select("id,question,hits,category").order("hits", { ascending: false }).limit(10);
      return {
        total: rows.length,
        open: open.length,
        overdue24h: overdue24h.length,
        resolved: rows.filter((row) => row.status === "resolved" || row.status === "closed").length,
        avgFirstResponseHours: Number(average(firstResponseHours).toFixed(2)),
        avgResolveHours: Number(average(resolveHours).toFixed(2)),
        avgRating: ratings.length ? Number((average(ratings)).toFixed(2)) : 0,
        pendingExports,
        totalExports: exportsList.length,
        topFaqs: faqRows || [],
      };
    }

    throw new ApiError(400, "模式无效");
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await requirePermission(req, "reports.manage");
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();

    if (action === "claim") {
      const ticketId = String(body.ticketId || "");
      if (!ticketId) throw new ApiError(400, "缺少工单编号");
      const { data, error } = await admin
        .from("support_tickets")
        .update({ assignee_id: user.id, status: "claimed", updated_at: new Date().toISOString() })
        .eq("id", ticketId)
        .select("id,status,assignee_id,user_id,subject")
        .maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "工单不存在或状态已变更，请刷新后重试");
      await notifyTicketStatusChanged(data.user_id, data.id, "claimed", data.subject || "");
      return data;
    }

    if (action === "assign") {
      const ticketId = String(body.ticketId || "");
      const assigneeId = String(body.assigneeId || "");
      if (!ticketId) throw new ApiError(400, "缺少工单编号");
      const { data, error } = await admin
        .from("support_tickets")
        .update({ assignee_id: assigneeId || null, status: assigneeId ? "claimed" : "open", updated_at: new Date().toISOString() })
        .eq("id", ticketId)
        .select("id,status,assignee_id")
        .maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "工单不存在或状态已变更，请刷新后重试");
      return data;
    }

    if (action === "reply") {
      const ticketId = String(body.ticketId || "");
      const content = String(body.content || "").trim();
      if (!content) throw new ApiError(400, "请填写回复内容");
      const { data: ticket } = await db.from("support_tickets").select("id,user_id,subject,first_response_at,status,assignee_id").eq("id", ticketId).maybeSingle();
      if (!ticket) throw new ApiError(404, "工单不存在");
      await db.from("support_ticket_messages").insert({
        ticket_id: ticketId,
        author_id: user.id,
        is_staff: true,
        body: content.slice(0, 5000),
      });
      const nowIso = new Date().toISOString();
      await db
        .from("support_tickets")
        .update({
          status: "resolved",
          assignee_id: ticket.assignee_id || user.id,
          first_response_at: ticket.first_response_at || nowIso,
          resolved_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", ticketId);
      // 结果通知：站内通知中心 + 邮件 + APP 推送 + 私聊系统通知一体化
      await notifyTicketResolved(ticketId, content);
      if (ticket.user_id) {
        await dispatchUserInboxNotice(admin, {
          userId: String(ticket.user_id),
          actorId: user.id,
          title: `客服工单已回复：${String(ticket.subject || "你的咨询").slice(0, 40)}`,
          body: `客服已回复你的工单「${String(ticket.subject || "你的咨询")}」：\n\n${content.slice(0, 500)}`,
          actionLabel: "查看工单",
          actionUrl: "/?settings=feedback",
        });
      }
      return { ok: true };
    }

    if (action === "close") {
      const ticketId = String(body.ticketId || "");
      if (!ticketId) throw new ApiError(400, "缺少工单编号");
      const nowIso = new Date().toISOString();
      const { data, error } = await admin
        .from("support_tickets")
        .update({ status: "closed", resolved_at: nowIso, updated_at: nowIso })
        .eq("id", ticketId)
        .select("id,status,user_id,subject")
        .maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "工单不存在或已关闭，请刷新后重试");
      await notifyTicketStatusChanged(data.user_id, data.id, "closed", data.subject || "");
      return data;
    }

    if (action === "export.update") {
      const id = String(body.id || "");
      const nextStatus = String(body.status || "");
      if (!id || !EXPORT_STATUS_SET.has(nextStatus)) throw new ApiError(400, "导出申请 ID 或状态无效");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : undefined;
      const patch: Record<string, unknown> = {
        status: nextStatus,
        updated_at: new Date().toISOString(),
      };
      if (note !== undefined) patch.note = note || null;
      const { data, error } = await admin
        .from("data_export_requests")
        .update(patch)
        .eq("id", id)
        .select("id,user_id,kind,status,note,updated_at")
        .maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "导出申请不存在或状态已变更");
      await admin.from("moderation_audit_logs").insert({
        actor_id: user.id,
        action: "data_export_status_updated",
        target_type: "data_export_request",
        target_id: id,
        reason: `数据导出状态更新为 ${nextStatus}${note ? `：${note.slice(0, 120)}` : ""}`,
      });
      if (data && (nextStatus === "done" || nextStatus === "rejected")) {
        await notifyExportUpdated(data.user_id, data.id, nextStatus, data.note || "");
        await dispatchUserInboxNotice(admin, {
          userId: String(data.user_id),
          actorId: user.id,
          title: nextStatus === "done" ? "个人数据导出申请已完成" : "个人数据导出申请未通过",
          body: `你的数据导出申请状态已更新为「${nextStatus === "done" ? "已完成" : "未通过"}」。${data.note ? `\n\n说明：${data.note}` : ""}`,
          actionLabel: "前往设置",
          actionUrl: "/?settings=privacy",
        });
      }
      return data;
    }

    if (action === "faq.save") {
      const id = String(body.id || "");
      const payload = {
        category: String(body.category || "general"),
        question: String(body.question || "").trim(),
        answer: String(body.answer || "").trim(),
        keywords: Array.isArray(body.keywords) ? body.keywords.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 12) : [],
        active: body.active !== false,
        sort_order: Number(body.sortOrder || 0),
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
      if (!payload.question || !payload.answer) throw new ApiError(400, "问题与答案都要填写");
      if (id) {
        const { data, error } = await db.from("support_faqs").update(payload).eq("id", id).select().single();
        dbError(error);
        return data;
      }
      const { data, error } = await db.from("support_faqs").insert(payload).select().single();
      dbError(error);
      return data;
    }

    if (action === "faq.delete") {
      const id = String(body.id || "");
      const { error } = await db.from("support_faqs").delete().eq("id", id);
      dbError(error);
      return { ok: true };
    }

    if (action === "template.save") {
      const id = String(body.id || "");
      const payload = {
        title: String(body.title || "").trim(),
        body: String(body.body || "").trim(),
        category: String(body.category || "general"),
        active: body.active !== false,
      };
      if (!payload.title || !payload.body) throw new ApiError(400, "模板标题与内容都要填写");
      if (id) {
        const { data, error } = await db.from("support_ticket_templates").update(payload).eq("id", id).select().single();
        dbError(error);
        return data;
      }
      const { data, error } = await db.from("support_ticket_templates").insert(payload).select().single();
      dbError(error);
      return data;
    }

    if (action === "template.delete") {
      const id = String(body.id || "");
      const { error } = await db.from("support_ticket_templates").delete().eq("id", id);
      dbError(error);
      return { ok: true };
    }

    throw new ApiError(400, "操作无效");
  });
}

/** 工单结果通知：站内通知中心 + 邮件 + APP 推送（复用统一通知通道）。 */
async function notifyTicketResolved(ticketId: string, reply: string) {
  const admin = adminClient();
  const { data: ticket } = await admin
    .from("support_tickets")
    .select("id,user_id,subject")
    .eq("id", ticketId)
    .maybeSingle();
  if (!ticket?.user_id) return;
  try {
    const { sendResultNotification } = await import("@/lib/server/result-notification");
    await sendResultNotification({
      userId: ticket.user_id,
      type: "support_reply",
      entityId: ticket.id,
      title: "客服已回复你的工单",
      body: reply.slice(0, 200),
      link: "/support?section=support-ticket&ticket=" + ticket.id,
    });
  } catch {
    /* 通知失败不影响工单本身 */
  }
}

/** 数据导出申请结果通知。 */
async function notifyExportUpdated(userId: string, requestId: string, status: string, note: string) {
  if (!userId) return;
  try {
    const { sendResultNotification } = await import("@/lib/server/result-notification");
    await sendResultNotification({
      userId,
      type: "support_reply",
      entityId: requestId,
      title: status === "done" ? "你的数据导出申请已处理完成" : "你的数据导出申请状态已更新",
      body: note || (status === "done" ? "导出包已准备好，请查收绑定邮箱或前往客服中心查看处理说明。" : "本次数据导出申请未通过，请前往客服中心查看原因。"),
      link: "/support?section=support-self-service",
    });
  } catch {
    /* 通知失败不影响导出状态更新 */
  }
}

/** 工单认领/关闭状态通知，点击直达客服中心对应工单二级页。 */
async function notifyTicketStatusChanged(userId: string | null | undefined, ticketId: string, status: "claimed" | "closed", subject: string) {
  if (!userId) return;
  try {
    const { sendResultNotification } = await import("@/lib/server/result-notification");
    const isClaimed = status === "claimed";
    await sendResultNotification({
      userId,
      type: "support_reply",
      entityId: ticketId,
      title: isClaimed ? "客服已认领你的工单" : "你的工单已处理并关闭",
      body: isClaimed
        ? `工单「${subject || "人工客服"}」已由客服接单处理，有新回复将第一时间通知你。`
        : `工单「${subject || "人工客服"}」已关闭，点击可查看处理记录或发起新咨询。`,
      link: `/support?section=support-ticket&ticket=${ticketId}`,
    });
  } catch {
    /* 通知失败不影响工单操作 */
  }
}
