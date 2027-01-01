import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

type ReplyEntry = {
  body: string;
  actor_id: string;
  actor_name: string;
  created_at: string;
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user, profile } = await requirePermission(req, "reports.manage");
    const admin = adminClient();
    const id = uuid((await params).id, "反馈");
    const body = await jsonBody(req);
    const nowIso = new Date().toISOString();

    type FeedbackRow = {
      id: string;
      user_id: string | null;
      category: string;
      status: string;
      review_note: string | null;
      tags?: string[] | null;
      linked_version?: string | null;
      reply_history?: ReplyEntry[] | null;
    };
    const primary = await admin
      .from("user_feedback")
      .select("id,user_id,category,status,review_note,tags,linked_version,reply_history")
      .eq("id", id)
      .maybeSingle();
    let current: FeedbackRow | null;
    if (primary.error && isMissingColumnError(primary.error)) {
      const fb = await admin
        .from("user_feedback")
        .select("id,user_id,category,status,review_note")
        .eq("id", id)
        .maybeSingle();
      dbError(fb.error);
      current = fb.data as FeedbackRow | null;
    } else {
      dbError(primary.error);
      current = primary.data as FeedbackRow | null;
    }
    if (!current) throw new ApiError(404, "反馈不存在");

    const explicitAction = typeof body.action === "string" ? body.action : "";

    if (explicitAction === "tags") {
      const rawTags = Array.isArray(body.tags) ? body.tags : [];
      const tags = [...new Set(rawTags.map((t) => String(t || "").trim().slice(0, 24)).filter(Boolean))].slice(0, 10);
      const { error } = await admin.from("user_feedback").update({ tags }).eq("id", id);
      if (error && isMissingColumnError(error)) {
        throw new ApiError(503, "数据库尚未迁移反馈标签字段");
      }
      dbError(error);
      return { id, tags };
    }

    if (explicitAction === "link_version") {
      const linkedVersion = body.linked_version === null || body.linked_version === ""
        ? null
        : String(body.linked_version || "").trim().slice(0, 40);
      const { error } = await admin
        .from("user_feedback")
        .update({ linked_version: linkedVersion })
        .eq("id", id);
      if (error && isMissingColumnError(error)) {
        throw new ApiError(503, "数据库尚未迁移反馈关联版本字段");
      }
      dbError(error);
      return { id, linked_version: linkedVersion };
    }

    if (explicitAction === "reply") {
      const replyBody = textField(body.reply ?? body.review_note, "回复内容", 1, 1000);
      const nextStatus = body.status && ["open", "in_progress", "resolved", "dismissed"].includes(String(body.status))
        ? String(body.status)
        : current.status === "open"
          ? "in_progress"
          : current.status;
      const prevHistory = Array.isArray(current.reply_history) ? current.reply_history : [];
      const entry: ReplyEntry = {
        body: replyBody,
        actor_id: user.id,
        actor_name: profile.nickname || "管理员",
        created_at: nowIso,
      };
      const replyHistory = [...prevHistory, entry];
      const upd = await admin
        .from("user_feedback")
        .update({
          status: nextStatus,
          review_note: replyBody,
          reply_history: replyHistory,
          handled_by: user.id,
          handled_at: nowIso,
        })
        .eq("id", id)
        .select("id,user_id,status,review_note,handled_at")
        .single();
      if (upd.error && isMissingColumnError(upd.error)) {
        const fb = await admin
          .from("user_feedback")
          .update({ status: nextStatus, review_note: replyBody, handled_by: user.id, handled_at: nowIso })
          .eq("id", id)
          .select("id,user_id,status,review_note,handled_at")
          .single();
        dbError(fb.error);
      } else {
        dbError(upd.error);
      }
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "user_feedback_replied",
        targetType: "user_feedback",
        targetId: id,
        reason: replyBody,
        details: { status: nextStatus },
      });
      if (current.user_id) {
        await dispatchUserInboxNotice(admin, {
          userId: String(current.user_id),
          actorId: user.id,
          title: "你的意见反馈有新回复",
          body: replyBody,
          actionLabel: "查看反馈",
          actionUrl: "/?settings=feedback",
        });
        try {
          const { sendResultNotification } = await import("@/lib/server/result-notification");
          await sendResultNotification({
            userId: String(current.user_id),
            type: "support_reply",
            entityId: id,
            title: `意见反馈回复 · ${replyBody.replace(/\s+/g, " ").slice(0, 90)}`.slice(0, 180),
            body: replyBody,
            link: "/?settings=feedback",
          });
        } catch (notifyErr) {
          console.warn("[user-feedback] reply notification skipped", notifyErr instanceof Error ? notifyErr.message : notifyErr);
        }
      }
      return { id, status: nextStatus, review_note: replyBody, handled_at: nowIso, reply_history: replyHistory };
    }

    // status action (or legacy payload)
    if (!["open", "in_progress", "resolved", "dismissed"].includes(String(body.status))) {
      throw new ApiError(400, "处理状态无效");
    }
    const note = body.review_note === "" || body.review_note == null ? null : textField(body.review_note, "处理说明", 1, 1000);
    const patch: Record<string, unknown> = {
      status: body.status,
      review_note: note,
      handled_by: user.id,
      handled_at: nowIso,
    };
    const prevHistory = Array.isArray(current.reply_history) ? current.reply_history : [];
    let nextHistory = prevHistory;
    if (note) {
      nextHistory = [...prevHistory, { body: note, actor_id: user.id, actor_name: profile.nickname || "管理员", created_at: nowIso }];
      patch.reply_history = nextHistory;
    }

    const upd = await admin
      .from("user_feedback")
      .update(patch)
      .eq("id", id)
      .select("id,user_id,category,status,review_note,handled_at")
      .maybeSingle();
    if (upd.error && isMissingColumnError(upd.error)) {
      const { reply_history: _dropHist, ...legacyPatch } = patch;
      void _dropHist;
      const fb = await admin
        .from("user_feedback")
        .update(legacyPatch)
        .eq("id", id)
        .select("id,user_id,category,status,review_note,handled_at")
        .maybeSingle();
      dbError(fb.error);
      if (!fb.data) throw new ApiError(404, "反馈不存在");
    } else {
      dbError(upd.error);
      if (!upd.data) throw new ApiError(404, "反馈不存在");
    }

    await recordModerationAudit(admin, {
      actorId: user.id,
      action: `user_feedback_${String(body.status)}`,
      targetType: "user_feedback",
      targetId: id,
      reason: note || "更新反馈处理状态",
    });

    if (current.user_id) {
      const statusLabel =
        body.status === "resolved" ? "已处理" : body.status === "in_progress" ? "处理中" : body.status === "dismissed" ? "已关闭" : "已重新打开";
      const noticeBody = note || `你提交的意见反馈状态已更新为「${statusLabel}」。感谢你的支持与建议！`;
      await dispatchUserInboxNotice(admin, {
        userId: String(current.user_id),
        actorId: user.id,
        title: `意见反馈${statusLabel}`,
        body: noticeBody,
        actionLabel: "查看反馈",
        actionUrl: "/?settings=feedback",
      });
      try {
        const { sendResultNotification } = await import("@/lib/server/result-notification");
        const snippet = note ? ` · ${note.replace(/\s+/g, " ").trim().slice(0, 90)}` : "";
        await sendResultNotification({
          userId: String(current.user_id),
          type: "support_reply",
          entityId: id,
          title: `意见反馈${statusLabel}${snippet}`.slice(0, 180),
          body: noticeBody,
          link: "/?settings=feedback",
        });
      } catch (notifyErr) {
        console.warn("[user-feedback] reply notification skipped", notifyErr instanceof Error ? notifyErr.message : notifyErr);
      }
    }
    return {
      id,
      status: String(body.status),
      review_note: note,
      handled_at: nowIso,
      reply_history: nextHistory,
    };
  });
}
