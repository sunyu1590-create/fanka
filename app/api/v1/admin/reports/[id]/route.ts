import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReportAction = "delete_target" | "hide_target" | "resolve_only" | "dismiss" | "downweight_reporter";

function defaultNoteForAction(action: ReportAction, preset?: string): string {
  if (preset && preset.trim()) return preset.trim().slice(0, 500);
  switch (action) {
    case "delete_target":
      return "经核查举报属实，违规内容已删除";
    case "hide_target":
      return "经核查举报属实，内容已隐藏处置";
    case "resolve_only":
      return "经核查已记录并完成处理";
    case "dismiss":
      return "经核查暂未发现明确违规，举报驳回";
    case "downweight_reporter":
      return "经核查属于低质或恶意举报，已降低该举报人权重并驳回";
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requirePermission(req, "reports.manage");
    const admin = adminClient();
    const id = uuid((await params).id);
    const body = await jsonBody(req);

    // Derive action from explicit action field or legacy status field
    let action: ReportAction;
    if (typeof body.action === "string") {
      if (!["delete_target", "hide_target", "resolve_only", "dismiss", "downweight_reporter"].includes(body.action)) {
        throw new ApiError(400, "不支持的举报处置动作");
      }
      action = body.action as ReportAction;
    } else if (body.status === "resolved") {
      action = "resolve_only";
    } else if (body.status === "dismissed") {
      action = "dismiss";
    } else {
      throw new ApiError(400, "处理状态或动作无效");
    }

    const reviewNote = typeof body.review_note === "string" && body.review_note.trim().length > 0
      ? body.review_note.trim().slice(0, 500)
      : defaultNoteForAction(action, typeof body.preset === "string" ? body.preset : undefined);

    const extraIds = Array.isArray(body.report_ids)
      ? body.report_ids.map((x) => String(x || "").trim()).filter((x) => UUID_RE.test(x))
      : [];
    const targetIds = [...new Set([id, ...extraIds])].slice(0, 100);
    const muteHours = Math.max(0, Math.min(24 * 365, Number(body.mute_hours) || 0));

    const { data: reports, error: repErr } = await admin
      .from("reports")
      .select("id,post_id,comment_id,reporter_id,status")
      .in("id", targetIds);
    dbError(repErr);
    if (!reports || !reports.length) throw new ApiError(404, "举报不存在或已处理");
    const primary = reports.find((r) => r.id === id) || reports[0];

    const nextReportStatus: "resolved" | "dismissed" =
      action === "dismiss" || action === "downweight_reporter" ? "dismissed" : "resolved";

    let offenderId: string | null = null;
    let targetBefore: Record<string, unknown> | null = null;
    let targetTypeForAudit = "report";
    let targetIdForAudit = primary.id;

    // Act on underlying content when requested
    if ((action === "delete_target" || action === "hide_target") && primary.comment_id) {
      targetTypeForAudit = "comment";
      targetIdForAudit = primary.comment_id;
      const { data: comment } = await admin
        .from("comments")
        .select("id,author_id,body,status,deleted_at")
        .eq("id", primary.comment_id)
        .maybeSingle();
      if (comment) {
        offenderId = comment.author_id;
        targetBefore = { status: comment.status, body: comment.body, deleted_at: comment.deleted_at };
        if (action === "delete_target" && !comment.deleted_at) {
          const nowIso = new Date().toISOString();
          const upd = await admin
            .from("comments")
            .update({
              body: "",
              deleted_at: nowIso,
              pinned: false,
              pinned_at: null,
              deleted_by: user.id,
              deletion_source: "admin",
              deleted_body_backup: comment.body || "",
            })
            .eq("id", comment.id);
          if (upd.error && isMissingColumnError(upd.error)) {
            await admin
              .from("comments")
              .update({ body: "", deleted_at: nowIso, pinned: false, pinned_at: null })
              .eq("id", comment.id);
          }
        } else if (action === "hide_target") {
          await admin.from("comments").update({ status: "hidden" }).eq("id", comment.id);
        }
      }
    } else if ((action === "delete_target" || action === "hide_target") && primary.post_id) {
      targetTypeForAudit = "post";
      targetIdForAudit = primary.post_id;
      const { data: post } = await admin
        .from("posts")
        .select("id,author_id,status")
        .eq("id", primary.post_id)
        .maybeSingle();
      if (post) {
        offenderId = post.author_id;
        targetBefore = { status: post.status };
        await admin.from("posts").update({ status: "hidden" }).eq("id", post.id);
      }
    } else if (primary.comment_id) {
      const { data: c } = await admin.from("comments").select("author_id").eq("id", primary.comment_id).maybeSingle();
      offenderId = c?.author_id || null;
    } else if (primary.post_id) {
      const { data: p } = await admin.from("posts").select("author_id").eq("id", primary.post_id).maybeSingle();
      offenderId = p?.author_id || null;
    }

    // Optional reporter downweight
    if (action === "downweight_reporter" && primary.reporter_id) {
      const dw = await admin
        .from("profiles")
        .update({ reporter_downweighted: true, reporter_downweight_reason: reviewNote })
        .eq("id", primary.reporter_id);
      if (dw.error && !isMissingColumnError(dw.error)) {
        console.warn("[reports] downweight_reporter skipped:", dw.error.message);
      }
    }

    // Optional mute offender
    let mutedUntil: string | null = null;
    if (muteHours > 0 && offenderId && (action === "delete_target" || action === "hide_target")) {
      mutedUntil = new Date(Date.now() + muteHours * 3600_000).toISOString();
      const ability = primary.comment_id ? "comment" : "publish";
      await admin.from("account_ability_restrictions").upsert(
        {
          user_id: offenderId,
          ability,
          active: true,
          until: mutedUntil,
          reason: reviewNote,
          set_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,ability" },
      );
    }

    const nowIso = new Date().toISOString();
    const { error: updRepErr } = await admin
      .from("reports")
      .update({
        status: nextReportStatus,
        review_note: reviewNote,
        reviewed_at: nowIso,
        reviewed_by: user.id,
      })
      .in("id", targetIds);
    dbError(updRepErr);

    await recordModerationAudit(admin, {
      actorId: user.id,
      action: action === "downweight_reporter"
        ? "reporter_downweighted"
        : nextReportStatus === "resolved"
          ? "report_resolved"
          : "report_dismissed",
      targetType: targetTypeForAudit,
      targetId: targetIdForAudit,
      reason: reviewNote,
      details: {
        action,
        report_ids: targetIds,
        report_count: targetIds.length,
        author_id: offenderId,
        muted_until: mutedUntil,
        before: targetBefore,
        after: { status: nextReportStatus, action },
        rollback_available: Boolean(targetBefore && (targetTypeForAudit === "comment" || targetTypeForAudit === "post")),
      },
    });

    // Notify all unique reporters
    const reporterIds = [...new Set(reports.map((r) => r.reporter_id).filter((x): x is string => Boolean(x)))];
    await Promise.all(
      reporterIds.map((uid) =>
        dispatchUserInboxNotice(admin, {
          userId: uid,
          actorId: user.id,
          title: `举报处理结果通知（${nextReportStatus === "resolved" ? "已核实处理" : "已核查驳回"}）`,
          body: `你提交的社区内容举报已完成核查。\n\n处理结果：${nextReportStatus === "resolved" ? "举报成立并已对违规内容采取处置措施" : "经核查暂未发现明确违规"}\n处理说明：${reviewNote}`,
        }),
      ),
    );

    // Notify offending user on content removal/hide
    if (offenderId && (action === "delete_target" || action === "hide_target")) {
      await dispatchUserInboxNotice(admin, {
        userId: offenderId,
        actorId: user.id,
        title: primary.comment_id ? "评论处置通知" : "内容处置通知",
        body: `你发布的${primary.comment_id ? "评论" : "作品"}因收到核实举报已被管理员${action === "delete_target" && primary.comment_id ? "删除" : "隐藏"}${mutedUntil ? `，并限制相关能力至 ${mutedUntil.slice(0, 16).replace("T", " ")}` : ""}。\n\n处理说明：${reviewNote}`,
        actionLabel: "去申诉",
        actionUrl: "/?settings=feedback",
      });
    }

    return {
      id: primary.id,
      report_ids: targetIds,
      status: nextReportStatus,
      action,
      review_note: reviewNote,
      reviewed_at: nowIso,
      muted_until: mutedUntil,
    };
  });
}
