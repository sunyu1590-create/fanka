import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody } from "@/lib/server/api";
import { appsAdminDb, appsRespond as respond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { ensureCanViewApp, getUserStaffRole, requireAppEditorAccess } from "@/lib/server/apps/permissions";
import { validateExternalChannelUrl } from "@/lib/server/apps/security";
import { recordAppAudit } from "@/lib/server/apps/audit";
import { toDeveloperAppDto, toPublicAppDto } from "@/lib/server/apps/dto";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveAppByIdOrSlug(idOrSlug: string) {
  const db = appsAdminDb();
  if (UUID_RE.test(idOrSlug)) {
    const { data, error } = await db.from("apps").select("*").eq("id", idOrSlug).maybeSingle();
    dbError(error);
    return { app: data, redirectedFrom: null as string | null };
  }

  const { data: bySlug, error } = await db.from("apps").select("*").eq("slug", idOrSlug).maybeSingle();
  dbError(error);
  if (bySlug) return { app: bySlug, redirectedFrom: null };

  const { data: redir } = await db.from("app_slug_redirects").select("app_id").eq("old_slug", idOrSlug).maybeSingle();
  if (!redir?.app_id) return { app: null, redirectedFrom: null };

  const { data: target, error: targetErr } = await db.from("apps").select("*").eq("id", redir.app_id).maybeSingle();
  dbError(targetErr);
  return { app: target, redirectedFrom: target ? idOrSlug : null };
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const { app, redirectedFrom } = await resolveAppByIdOrSlug(id);
    if (!app) throw new ApiError(404, "应用不存在");
    await ensureCanViewApp(app, user?.id ?? null);

    const isOwnerOrStaff = Boolean(
      user && (app.owner_user_id === user.id || staffRole === "admin" || staffRole === "reviewer" || staffRole === "content_manager"),
    );

    return {
      app: isOwnerOrStaff
        ? toDeveloperAppDto(app as Record<string, unknown>)
        : toPublicAppDto(app as Record<string, unknown>),
      redirectedFrom,
    };
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });

    const { app } = await resolveAppByIdOrSlug(id);
    if (!app) throw new ApiError(404, "应用不存在");
    await requireAppEditorAccess(user!.id, app.id);

    const body = await jsonBody(req);
    const patch: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim().slice(0, 80);
    if (typeof body.subtitle === "string") patch.subtitle = body.subtitle.trim().slice(0, 160) || null;
    if (typeof body.description === "string") patch.description = body.description.trim().slice(0, 20000) || null;
    if (typeof body.isOpenSource === "boolean") patch.is_open_source = body.isOpenSource;
    if (body.repoUrl !== undefined) {
      patch.repo_url = body.repoUrl ? validateExternalChannelUrl(body.repoUrl, "github_repo") : null;
    }
    if (body.officialWebsiteUrl !== undefined) {
      patch.official_website_url = body.officialWebsiteUrl ? validateExternalChannelUrl(body.officialWebsiteUrl, "web_app") : null;
    }
    if (body.privacyPolicyUrl !== undefined) {
      patch.privacy_policy_url = body.privacyPolicyUrl ? validateExternalChannelUrl(body.privacyPolicyUrl, "web_app") : null;
    }
    if (typeof body.permissionsSummary === "string") {
      patch.permissions_summary = body.permissionsSummary.trim().slice(0, 4000) || null;
    }
    if (typeof body.draftStep === "number" && Number.isInteger(body.draftStep) && body.draftStep >= 0) {
      patch.draft_step = body.draftStep;
    }

    const db = appsAdminDb();
    // 已上架应用不允许直接覆写线上字段，必须写入待审修订快照 (app_revisions)
    if (app.status === "published" || app.status === "approved") {
      const { data: rev, error: revErr } = await db
        .from("app_revisions")
        .insert({
          app_id: app.id,
          author_id: user!.id,
          snapshot: patch,
          base_revision_no: Number(app.revision_no || 1),
          status: "pending_review",
        })
        .select("*")
        .single();
      dbError(revErr);

      await db.from("apps").update({ pending_revision_id: rev?.id, updated_at: new Date().toISOString() }).eq("id", app.id);
      await recordAppAudit({
        actorId: user!.id,
        action: "app.revision.submit",
        targetType: "revision",
        targetId: rev?.id,
        afterState: patch,
      });
      return { mode: "pending_revision", revision: rev };
    }

    const { data: updated, error } = await db
      .from("apps")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", app.id)
      .select("*")
      .single();
    dbError(error);

    await recordAppAudit({
      actorId: user!.id,
      action: "app.draft.update",
      targetType: "app",
      targetId: app.id,
      afterState: patch,
    });

    return { mode: "direct_draft", app: updated };
  });
}
