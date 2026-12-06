import { appsAdminDb } from "./db";

export async function recordAppAudit(entry: {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
}) {
  const db = appsAdminDb();
  const { error } = await db.from("app_audit_logs").insert({
    actor_id: entry.actorId,
    action: entry.action,
    target_type: entry.targetType,
    target_id: entry.targetId ?? null,
    reason: entry.reason ?? null,
    before_state: entry.beforeState ?? null,
    after_state: entry.afterState ?? null,
  });
  if (error) {
    console.error("[apps-audit] failed to insert audit log:", error.code || error.message);
  }
}

export async function recordAppModeration(entry: {
  appId: string;
  versionId?: string | null;
  targetType: "identity" | "text" | "media" | "link" | "file" | "product" | "app" | "version" | "revision";
  targetId?: string | null;
  decision: "pending" | "approved" | "rejected" | "suspended" | "recalled";
  actorId: string | null;
  actorKind?: "ai" | "human" | "system";
  reason?: string | null;
  evidence?: Record<string, unknown>;
}) {
  const db = appsAdminDb();
  const { error } = await db.from("app_moderation_logs").insert({
    app_id: entry.appId,
    version_id: entry.versionId ?? null,
    target_type: entry.targetType,
    target_id: entry.targetId ?? null,
    decision: entry.decision,
    actor_id: entry.actorId,
    actor_kind: entry.actorKind ?? "human",
    reason: entry.reason ?? null,
    evidence: entry.evidence ?? {},
  });
  if (error) {
    console.error("[apps-moderation] failed to insert moderation log:", error.code || error.message);
  }
}
