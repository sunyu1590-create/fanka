import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, textField, uuid } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { appsAdminDb, appsRespond as respond } from "@/lib/server/apps/db";
import { assertAppTransition, assertVersionTransition, type AppStatus, type VersionStatus } from "@/lib/server/apps/state-machine";
import { recordAppAudit, recordAppModeration } from "@/lib/server/apps/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await requirePermission(req, "apps.review");
    const body = await jsonBody(req);
    const action = textField(body.action, "审核动作", 2, 40);
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) || null : null;

    const db = appsAdminDb();
    const { data: app, error: appErr } = await db.from("apps").select("*").eq("id", appId).maybeSingle();
    dbError(appErr);
    if (!app) throw new ApiError(404, "应用不存在");

    const now = new Date().toISOString();

    if (action === "recall_version") {
      const versionId = uuid(body.versionId, "versionId");
      const { data: ver, error: verErr } = await db.from("app_versions").select("*").eq("id", versionId).eq("app_id", appId).maybeSingle();
      dbError(verErr);
      if (!ver) throw new ApiError(404, "版本不存在");

      assertVersionTransition(ver.status as VersionStatus, "recalled");
      await db.from("app_versions").update({ status: "recalled", recalled_reason: reason, recalled_at: now, updated_at: now }).eq("id", versionId);
      await db.from("app_hosted_files").update({ review_status: "recalled", is_public_ready: false, updated_at: now }).eq("version_id", versionId);

      await Promise.all([
        recordAppModeration({ appId, versionId, targetType: "version", targetId: versionId, decision: "recalled", actorId: user.id, reason }),
        recordAppAudit({ actorId: user.id, action: "apps.version.recall", targetType: "version", targetId: versionId, reason }),
      ]);
      return { action, versionId, status: "recalled" };
    }

    if (action === "approve_revision") {
      const revisionId = uuid(body.revisionId, "revisionId");
      const expectedRevisionNo =
        typeof body.expectedRevisionNo === "number" && Number.isInteger(body.expectedRevisionNo)
          ? body.expectedRevisionNo
          : null;
      const { data: result, error: rpcErr } = await db.rpc("apps_approve_revision", {
        p_app_id: appId,
        p_revision_id: revisionId,
        p_reviewer: user.id,
        p_expected_revision_no: expectedRevisionNo,
      });
      dbError(rpcErr);
      await recordAppAudit({
        actorId: user.id,
        action: "apps.revision.approve",
        targetType: "revision",
        targetId: revisionId,
        reason,
        afterState: result as Record<string, unknown>,
      });
      return { action, result };
    }

    if (action === "reject_revision") {
      const revisionId = uuid(body.revisionId, "revisionId");
      const { error: rejErr } = await db
        .from("app_revisions")
        .update({ status: "rejected", review_note: reason, reviewed_by: user.id, reviewed_at: now, updated_at: now })
        .eq("id", revisionId)
        .eq("app_id", appId)
        .eq("status", "pending_review");
      dbError(rejErr);
      await db.from("apps").update({ pending_revision_id: null, updated_at: now }).eq("id", appId).eq("pending_revision_id", revisionId);
      await Promise.all([
        recordAppModeration({ appId, targetType: "revision", targetId: revisionId, decision: "rejected", actorId: user.id, reason }),
        recordAppAudit({ actorId: user.id, action: "apps.revision.reject", targetType: "revision", targetId: revisionId, reason }),
      ]);
      return { action, revisionId, status: "rejected" };
    }

    const actionToStatus: Record<string, { status: AppStatus; reviewStatus: "approved" | "rejected" | "none"; decision: "approved" | "rejected" | "suspended" }> = {
      approve: { status: "approved", reviewStatus: "approved", decision: "approved" },
      reject: { status: "rejected", reviewStatus: "rejected", decision: "rejected" },
      publish: { status: "published", reviewStatus: "approved", decision: "approved" },
      suspend: { status: "suspended", reviewStatus: "rejected", decision: "suspended" },
      unpublish: { status: "unlisted", reviewStatus: "approved", decision: "approved" },
    };

    const target = actionToStatus[action];
    if (!target) throw new ApiError(400, "不支持的审核动作");
    assertAppTransition(app.status as AppStatus, target.status);

    const updatePatch: Record<string, unknown> = {
      status: target.status,
      review_status: target.reviewStatus,
      updated_at: now,
    };
    if (target.status === "published" && !app.published_at) updatePatch.published_at = now;
    if (target.status === "suspended") updatePatch.suspended_reason = reason;

    const { data: updated, error: updErr } = await db.from("apps").update(updatePatch).eq("id", appId).select("*").single();
    dbError(updErr);

    await Promise.all([
      recordAppModeration({ appId, targetType: "app", targetId: appId, decision: target.decision, actorId: user.id, reason }),
      recordAppAudit({
        actorId: user.id,
        action: `apps.review.${action}`,
        targetType: "app",
        targetId: appId,
        reason,
        beforeState: { status: app.status, review_status: app.review_status },
        afterState: { status: updated?.status, review_status: updated?.review_status },
      }),
    ]);

    return { app: updated };
  });
}
