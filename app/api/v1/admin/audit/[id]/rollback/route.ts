import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { roleHasPermission, type StaffPermission } from "@/lib/server/require-permission";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

type BeforeItem = {
  id: string;
  status?: string;
  body?: string;
  deleted_at?: string | null;
  deletion_source?: string | null;
};

function requiredPermissionForTarget(targetType: string): StaffPermission {
  switch (targetType) {
    case "comment":
    case "user":
      return "comments.manage";
    case "keyword_rule":
      return "keywords.manage";
    case "network_notice":
      return "network.manage";
    case "post":
      return "content.manage";
    default:
      return "policy.manage";
  }
}

async function restoreSingleComment(
  admin: ReturnType<typeof adminClient>,
  id: string,
  before: BeforeItem,
) {
  const { data: current } = await admin
    .from("comments")
    .select("id,body,status,deleted_at,deleted_body_backup")
    .eq("id", id)
    .maybeSingle();
  if (!current) return false;

  const restoredBody = typeof before.body === "string" && before.body.length > 0
    ? before.body
    : (typeof current.deleted_body_backup === "string" && current.deleted_body_backup.length > 0
      ? current.deleted_body_backup
      : current.body);
  const nextStatus = before.status === "hidden" ? "hidden" : "visible";
  const patch: Record<string, unknown> = { status: nextStatus };
  if (current.deleted_at || before.deleted_at === null) {
    patch.deleted_at = null;
    patch.deletion_source = null;
    patch.deleted_by = null;
    patch.deleted_body_backup = null;
    if (typeof restoredBody === "string") patch.body = restoredBody;
  }

  const { error } = await admin.from("comments").update(patch).eq("id", id);
  if (error && isMissingColumnError(error)) {
    const legacyPatch: Record<string, unknown> = { status: nextStatus };
    if (current.deleted_at) {
      legacyPatch.deleted_at = null;
      if (typeof restoredBody === "string") legacyPatch.body = restoredBody;
    }
    const fb = await admin.from("comments").update(legacyPatch).eq("id", id);
    if (fb.error) throw new ApiError(500, "回滚评论失败");
    return true;
  }
  if (error) throw new ApiError(500, "回滚评论失败");
  return true;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data: profile, error: profErr } = await db.from("profiles").select("role").eq("id", user!.id).single();
    dbError(profErr);

    const rawId = String((await params).id || "").trim();
    if (!/^\d+$/.test(rawId)) throw new ApiError(400, "审计记录编号无效");
    const logId = Number(rawId);

    const admin = adminClient();
    type AuditLogRow = {
      id: number;
      actor_id: string | null;
      action: string;
      target_type: string;
      target_id: string | null;
      reason: string | null;
      details: Record<string, unknown> | null;
      rolled_back_at?: string | null;
    };

    const primary = await admin
      .from("moderation_audit_logs")
      .select("id,actor_id,action,target_type,target_id,reason,details,rolled_back_at")
      .eq("id", logId)
      .maybeSingle();
    let log: AuditLogRow | null;
    if (primary.error && isMissingColumnError(primary.error)) {
      const fb = await admin
        .from("moderation_audit_logs")
        .select("id,actor_id,action,target_type,target_id,reason,details")
        .eq("id", logId)
        .maybeSingle();
      dbError(fb.error);
      log = fb.data as AuditLogRow | null;
    } else {
      dbError(primary.error);
      log = primary.data as AuditLogRow | null;
    }

    if (!log) throw new ApiError(404, "审计记录不存在");
    if (log.rolled_back_at) throw new ApiError(409, "该操作已经回滚过");

    const neededPerm = requiredPermissionForTarget(log.target_type);
    if (!roleHasPermission(profile?.role, neededPerm) && !roleHasPermission(profile?.role, "policy.manage")) {
      throw new ApiError(403, "没有回滚此操作的权限");
    }

    const details = (log.details && typeof log.details === "object") ? log.details : {};
    const before = details.before && typeof details.before === "object" ? (details.before as Record<string, unknown>) : null;
    const beforeItems = Array.isArray(details.before_items) ? (details.before_items as BeforeItem[]) : null;
    let restoredCount = 0;

    if (beforeItems && beforeItems.length > 0 && (log.target_type === "comment" || log.target_type === "user")) {
      for (const item of beforeItems) {
        if (!item?.id) continue;
        const ok = await restoreSingleComment(admin, String(item.id), item);
        if (ok) restoredCount += 1;
      }
    } else if (log.target_type === "comment" && log.target_id) {
      const ok = await restoreSingleComment(admin, log.target_id, (before || { id: log.target_id, status: "visible" }) as BeforeItem);
      if (ok) restoredCount = 1;
    } else if (log.target_type === "post" && log.target_id && before?.status) {
      const { error } = await admin.from("posts").update({ status: String(before.status) }).eq("id", log.target_id);
      dbError(error);
      restoredCount = 1;
    } else if (log.target_type === "keyword_rule" && log.target_id) {
      if (log.action === "keyword_rule_created") {
        const { error } = await admin.from("moderation_keyword_rules").delete().eq("id", log.target_id);
        dbError(error);
        restoredCount = 1;
      } else if (before) {
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: user!.id };
        if (typeof before.keyword === "string") patch.keyword = before.keyword;
        if (Array.isArray(before.scopes)) patch.scopes = before.scopes;
        if (typeof before.enabled === "boolean") patch.enabled = before.enabled;
        const { error } = await admin
          .from("moderation_keyword_rules")
          .upsert({ id: log.target_id, ...patch }, { onConflict: "id" });
        dbError(error);
        restoredCount = 1;
      } else {
        throw new ApiError(400, "该规则操作缺少回滚快照");
      }
    } else if (log.target_type === "network_notice" && before) {
      const { error } = await admin
        .from("network_notice_settings")
        .upsert({ id: "global", ...before, updated_at: new Date().toISOString(), updated_by: user!.id }, { onConflict: "id" });
      dbError(error);
      restoredCount = 1;
    } else {
      throw new ApiError(400, "该操作类型暂不支持一键回滚或缺少原始快照");
    }

    const rolledBackAt = new Date().toISOString();
    const markRes = await admin
      .from("moderation_audit_logs")
      .update({ rolled_back_at: rolledBackAt, rolled_back_by: user!.id })
      .eq("id", logId);
    if (markRes.error && !isMissingColumnError(markRes.error)) {
      console.warn("[audit-rollback] failed to mark rolled_back_at", markRes.error.message);
    }

    await recordModerationAudit(admin, {
      actorId: user!.id,
      action: "audit_rollback",
      targetType: log.target_type,
      targetId: log.target_id,
      reason: `回滚审计记录 #${logId}（${log.action}）`,
      details: { rolled_back_log_id: logId, restored_count: restoredCount },
    });

    return { ok: true, id: logId, rolled_back_at: rolledBackAt, restored_count: restoredCount };
  });
}
