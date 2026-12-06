import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, textField, uuid } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { assertAppTransition, type AppStatus } from "@/lib/server/apps/state-machine";
import { recordAppAudit, recordAppModeration } from "@/lib/server/apps/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return appsRespond(async () => {
    await requirePermission(req, "apps.read");
    const db = appsAdminDb();
    const view = req.nextUrl.searchParams.get("view") || "apps";

    if (view === "sections") {
      const { data, error } = await db.from("app_home_sections").select("*").order("sort_order");
      dbError(error);
      return { sections: data || [] };
    }

    if (view === "reports") {
      const { data, error } = await db.from("app_reports").select("*").order("created_at", { ascending: false }).limit(50);
      dbError(error);
      return { reports: data || [] };
    }

    if (view === "developers") {
      const { data, error } = await db.from("app_developers").select("*").order("updated_at", { ascending: false }).limit(50);
      dbError(error);
      return { developers: data || [] };
    }

    if (view === "files") {
      const { data, error } = await db
        .from("app_hosted_files")
        .select("id,app_id,version_id,original_filename,actual_size_bytes,upload_status,scan_status,review_status,is_public_ready,created_at")
        .order("created_at", { ascending: false })
        .limit(50);
      dbError(error);
      return { files: data || [] };
    }

    const status = req.nextUrl.searchParams.get("status") || "";
    const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 60);
    let query = db
      .from("apps")
      .select("id,slug,name,status,review_status,pricing_mode,developer_id,owner_user_id,created_at,updated_at,published_at")
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(60);
    if (status) query = query.eq("status", status);
    if (q) query = query.or(`name.ilike.%${q}%,slug.ilike.%${q}%`);
    const { data, error } = await query;
    dbError(error);

    return { apps: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return appsRespond(async () => {
    const body = await jsonBody(req);
    const op = textField(body.op, "操作类型", 2, 40);
    const db = appsAdminDb();

    if (op === "batch_review") {
      const { user } = await requirePermission(req, "apps.manage");
      const ids = Array.isArray(body.appIds) ? body.appIds.map((x) => uuid(x, "appId")) : [];
      if (!ids.length || ids.length > 50) throw new ApiError(400, "请选择 1-50 个应用");
      const targetStatus = textField(body.targetStatus, "目标状态", 2, 30) as AppStatus;
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) || null : null;

      const results: Array<{ id: string; ok: boolean; error?: string }> = [];
      for (const appId of ids) {
        try {
          const { data: app } = await db.from("apps").select("id,status").eq("id", appId).maybeSingle();
          if (!app) throw new Error("应用不存在");
          assertAppTransition(app.status as AppStatus, targetStatus);
          const patch: Record<string, unknown> = { status: targetStatus, updated_at: new Date().toISOString() };
          if (targetStatus === "published") {
            patch.review_status = "approved";
            patch.published_at = new Date().toISOString();
          } else if (targetStatus === "suspended") {
            patch.review_status = "rejected";
            patch.suspended_reason = reason;
          }
          await db.from("apps").update(patch).eq("id", appId);
          await recordAppModeration({
            appId,
            targetType: "app",
            targetId: appId,
            decision: targetStatus === "published" ? "approved" : targetStatus === "suspended" ? "suspended" : "pending",
            actorId: user.id,
            reason,
          });
          results.push({ id: appId, ok: true });
        } catch (err) {
          results.push({ id: appId, ok: false, error: err instanceof Error ? err.message : "操作失败" });
        }
      }

      await recordAppAudit({
        actorId: user.id,
        action: "apps.admin.batch_review",
        targetType: "apps",
        reason,
        afterState: { targetStatus, results },
      });
      return { results };
    }

    if (op === "update_section") {
      const { user } = await requirePermission(req, "apps.manage");
      const sectionKey = textField(body.sectionKey, "栏目键", 2, 50);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: user.id };
      if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
      if (typeof body.sortOrder === "number" && Number.isInteger(body.sortOrder)) patch.sort_order = body.sortOrder;
      if (typeof body.limitCount === "number" && Number.isInteger(body.limitCount)) patch.limit_count = body.limitCount;
      if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 60);

      const { data: section, error } = await db
        .from("app_home_sections")
        .update(patch)
        .eq("section_key", sectionKey)
        .select("*")
        .single();
      dbError(error);
      await recordAppAudit({
        actorId: user.id,
        action: "apps.admin.section_update",
        targetType: "app_home_sections",
        targetId: sectionKey,
        afterState: patch,
      });
      return { section };
    }

    if (op === "verify_developer") {
      const { user } = await requirePermission(req, "apps.review");
      const developerId = uuid(body.developerId, "developerId");
      const status = body.status === "verified" ? "verified" : body.status === "rejected" ? "rejected" : "suspended";
      const { data: dev, error } = await db
        .from("app_developers")
        .update({
          verification_status: status,
          verified_at: status === "verified" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", developerId)
        .select("*")
        .single();
      dbError(error);
      await recordAppAudit({
        actorId: user.id,
        action: "apps.admin.verify_developer",
        targetType: "app_developers",
        targetId: developerId,
        afterState: { status },
      });
      return { developer: dev };
    }

    if (op === "resolve_report") {
      const { user } = await requirePermission(req, "apps.review");
      const reportId = uuid(body.reportId, "reportId");
      const status = body.status === "resolved" ? "resolved" : "dismissed";
      const { data: report, error } = await db
        .from("app_reports")
        .update({ status, resolved_by: user.id, resolved_at: new Date().toISOString() })
        .eq("id", reportId)
        .select("*")
        .single();
      dbError(error);
      return { report };
    }

    throw new ApiError(400, "不支持的管理操作");
  });
}
