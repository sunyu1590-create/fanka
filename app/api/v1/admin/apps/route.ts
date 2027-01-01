import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { normalizeCampaignConfig } from "@/lib/apps-monthly-campaign";
import { invalidateCachePrefix } from "@/lib/server/ttl-cache";
import { getAppPlatformSettings } from "@/lib/server/apps";
import { syncPromotedGithubCacheByApp } from "@/lib/server/github-live";
import { checkAppTransferEligibility, completeAppTransfer, notifyAppSubscribers, notifyTransferEvent } from "@/lib/server/app-transfers";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import {
  dispatchHotAppPush,
  getEditorialConfig,
  getEditorialMetrics,
  getPushHistory,
  saveEditorialConfig,
} from "@/lib/server/apps-editorial";

export const dynamic = "force-dynamic";

async function notifyAppOwnerInbox(
  admin: ReturnType<typeof adminClient>,
  appId: string,
  actorId: string,
  opts: { title: string; body: string; actionLabel?: string; actionUrl?: string },
) {
  try {
    const { data: appRow } = await admin.from("apps").select("slug,owner_user_id").eq("id", appId).maybeSingle();
    if (!appRow?.owner_user_id) return;
    await dispatchUserInboxNotice(admin, {
      userId: String(appRow.owner_user_id),
      actorId,
      title: opts.title,
      body: opts.body,
      actionLabel: opts.actionLabel ?? "查看应用",
      actionUrl: opts.actionUrl ?? (appRow.slug ? `/apps/${appRow.slug}` : "/apps/developer"),
    });
  } catch (err) {
    console.warn("[admin/apps] inbox notice skipped", err instanceof Error ? err.message : err);
  }
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "content.read");
    const admin = adminClient();
    const fetchAllApps = async () => {
      const pageSize = 500;
      const rows: Array<{
        id: string;
        slug: string;
        status: string;
        featured: boolean;
        pricing_type: string;
        acquisition_count: number;
        created_at: string;
        public_revision_id: string | null;
      }> = [];
      for (let from = 0; from < 3000; from += pageSize) {
        const { data, error } = await admin
          .from("apps")
          .select("id,slug,status,featured,pricing_type,acquisition_count,created_at,public_revision_id")
          .order("updated_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (error) return { data: rows, error };
        const batch = (data || []) as typeof rows;
        rows.push(...batch);
        if (batch.length < pageSize) break;
      }
      return { data: rows, error: null };
    };

    const [pendingRevs, allApps, sections, settings, reports, audits, quarantinedFiles, developers, reviews, verifyReqRow, monthlyCampaignRes, editorialConfig, editorialMetrics, hotPushHistory] = await Promise.all([
      admin.from("app_revisions").select("*,apps!app_revisions_app_id_fkey(id,slug,status,owner_user_id,public_revision_id,source_type,original_author,original_url,repost_commitment_accepted_at,created_at,is_open_source,license,pricing_type,price_coins,platforms,tags,developers(display_name,slug,verified))").eq("status", "pending_review").order("submitted_at", { ascending: true }).limit(100),
      fetchAllApps(),
      admin.from("app_home_sections").select("*").order("sort_order"),
      getAppPlatformSettings(),
      admin.from("app_reports").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(40),
      admin.from("app_audit_events").select("*").order("created_at", { ascending: false }).limit(40),
      admin.from("app_files").select("id,app_id,file_name,size_bytes,sha256,scan_status,scan_summary,created_at").in("scan_status", ["pending", "quarantined"]).eq("recalled", false).order("created_at", { ascending: false }).limit(40),
      admin.from("developers").select("id,slug,display_name,verified,status,created_at").order("created_at", { ascending: false }).limit(200),
      admin.from("app_reviews").select("id,app_id,rating,body,status,created_at,profiles(nickname)").order("created_at", { ascending: false }).limit(30),
      admin.from("app_platform_settings").select("value").eq("key", "dev_verify_requests").maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", "apps_monthly_campaign").maybeSingle(),
      getEditorialConfig(admin),
      getEditorialMetrics(admin),
      getPushHistory(admin),
    ]);
    dbError(pendingRevs.error);
    dbError(allApps.error);
    dbError(sections.error);

    const publicIds = (pendingRevs.data || [])
      .map((r: Record<string, unknown>) => (r.apps as { public_revision_id?: string } | null)?.public_revision_id)
      .filter((id): id is string => Boolean(id));
    const { data: pubRevs } = publicIds.length
      ? await admin.from("app_revisions").select("id,name,tagline,description,icon_url,cover_url,screenshots,privacy_summary").in("id", publicIds)
      : { data: [] };
    const pubMap = new Map((pubRevs || []).map((r) => [r.id, r]));
    const pendingAppIds = Array.from(
      new Set(
        (pendingRevs.data || [])
          .map((r: Record<string, unknown>) => String(r.app_id || ""))
          .filter(Boolean),
      ),
    );
    const { data: pendingChannels } = pendingAppIds.length
      ? await admin.from("app_channels").select("id,app_id,channel_type,label,url,safety_status,is_available,priority").in("app_id", pendingAppIds).order("priority")
      : { data: [] };
    const channelMap = new Map<string, Array<Record<string, unknown>>>();
    for (const ch of pendingChannels || []) {
      const aid = String((ch as Record<string, unknown>).app_id || "");
      const arr = channelMap.get(aid) || [];
      arr.push(ch as Record<string, unknown>);
      channelMap.set(aid, arr);
    }

    let transferDisputes: Record<string, unknown>[] = [];
    try {
      const { data: trRows, error: trErr } = await admin
        .from("app_transfer_requests")
        .select("*")
        .in("status", ["pending_admin", "pending_owner", "completed", "rejected"])
        .order("updated_at", { ascending: false })
        .limit(30);
      if (!trErr && trRows?.length) {
        const trAppIds = [...new Set(trRows.map((r) => String(r.app_id)))];
        const trUserIds = [...new Set(trRows.flatMap((r) => [String(r.from_user_id), String(r.to_user_id)]))];
        const [trRevsRes, trProfilesRes] = await Promise.all([
          admin.from("app_revisions").select("app_id,name").in("app_id", trAppIds).order("revision_number", { ascending: false }),
          admin.from("profiles").select("id,nickname").in("id", trUserIds),
        ]);
        const nameMap = new Map<string, string>();
        for (const rv of trRevsRes.data || []) {
          if (!nameMap.has(String(rv.app_id))) nameMap.set(String(rv.app_id), String(rv.name));
        }
        const nickMap = new Map((trProfilesRes.data || []).map((p) => [String(p.id), String(p.nickname || "用户")]));
        transferDisputes = trRows.map((r) => ({
          ...r,
          appName: nameMap.get(String(r.app_id)) || String(r.app_id).slice(0, 8),
          fromNickname: nickMap.get(String(r.from_user_id)) || String(r.from_user_id).slice(0, 6),
          toNickname: nickMap.get(String(r.to_user_id)) || String(r.to_user_id).slice(0, 6),
        }));
      }
    } catch {
      transferDisputes = [];
    }

    const allAppIds = (allApps.data || []).map((a) => String(a.id)).filter(Boolean);
    const catalogMetaMap = new Map<string, { name: string; icon_url: string | null }>();
    for (let i = 0; i < allAppIds.length; i += 150) {
      const chunk = allAppIds.slice(i, i + 150);
      const { data: catalogRevs } = await admin
        .from("app_revisions")
        .select("app_id,name,icon_url")
        .in("app_id", chunk)
        .order("revision_number", { ascending: false });
      for (const rv of catalogRevs || []) {
        const aid = String(rv.app_id || "");
        if (aid && !catalogMetaMap.has(aid)) {
          catalogMetaMap.set(aid, { name: String(rv.name || ""), icon_url: rv.icon_url ? String(rv.icon_url) : null });
        }
      }
    }

    let githubTodoCount = 0;
    try {
      const { count } = await admin
        .from("github_repo_cache")
        .select("id", { count: "exact", head: true })
        .eq("status", "todo_promote");
      githubTodoCount = Number(count || 0);
    } catch {
      githubTodoCount = 0;
    }

    return {
      pendingRevisions: (pendingRevs.data || []).map((rev: Record<string, unknown>) => {
        const pubId = (rev.apps as { public_revision_id?: string } | null)?.public_revision_id;
        const appId = String(rev.app_id || "");
        return {
          ...rev,
          channels: channelMap.get(appId) || [],
          previousPublic: pubId ? pubMap.get(pubId) || null : null,
        };
      }),
      apps: (allApps.data || []).map((a) => {
        const meta = catalogMetaMap.get(String(a.id));
        return {
          ...a,
          name: meta?.name || a.slug,
          icon_url: meta?.icon_url || null,
        };
      }),
      sections: sections.data || [],
      settings,
      reports: reports.data || [],
      audits: audits.data || [],
      quarantinedFiles: quarantinedFiles.data || [],
      developers: developers.data || [],
      reviews: reviews.data || [],
      transferDisputes,
      monthlyCampaign: normalizeCampaignConfig(monthlyCampaignRes?.data?.value),
      editorialConfig,
      editorialMetrics,
      hotPushHistory,
      verificationRequests: Array.isArray((verifyReqRow.data?.value as { items?: unknown } | null)?.items)
        ? ((verifyReqRow.data?.value as { items: unknown[] }).items)
        : [],
      diagnostics: {
        pendingRevisionCount: (pendingRevs.data || []).length,
        quarantinedFileCount: (quarantinedFiles.data || []).length,
        openReportCount: (reports.data || []).length,
        pendingTransferCount: transferDisputes.filter((t) => t.status === "pending_admin").length,
        githubTodoCount,
      },
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "content.manage");
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();

    if (action === "approve_revision") {
      const revisionId = uuid(body.revisionId, "修订 ID");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;
      const { data, error } = await admin.rpc("approve_app_revision", {
        p_revision_id: revisionId,
        p_reviewer_id: user.id,
        p_note: note,
      });
      if (error?.message.includes("already processed")) {
        throw new ApiError(409, "该修订已被其他审核员处理，请刷新列表");
      }
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_revision",
        target_id: revisionId,
        action: "revision_approved",
        reason: note || "审核通过上架",
      });
      const { data: revInfo } = await admin.from("app_revisions").select("app_id,name,revision_number").eq("id", revisionId).maybeSingle();
      if (revInfo?.app_id) {
        // Always clear soft-delete timestamp so re-submitted/previously deleted apps become publicly visible upon approval.
        await admin.from("apps").update({ deleted_at: null, status: "published", updated_at: new Date().toISOString() }).eq("id", revInfo.app_id);
        const { data: appInfo } = await admin.from("apps").select("id,slug,owner_user_id,source_post_id").eq("id", revInfo.app_id).maybeSingle();
        if (appInfo?.slug) {
          void notifyAppSubscribers(admin, {
            appId: String(appInfo.id),
            slug: String(appInfo.slug),
            appName: String(revInfo.name || appInfo.slug),
            actorId: user.id,
            excludeUserId: appInfo.owner_user_id,
            customNote: Number(revInfo.revision_number || 1) > 1 ? `修订 #${revInfo.revision_number} 已上架` : null,
          });
        }
        if (appInfo?.owner_user_id) {
          void syncPromotedGithubCacheByApp(String(revInfo.app_id));
          await dispatchUserInboxNotice(admin, {
            userId: String(appInfo.owner_user_id),
            actorId: user.id,
            title: `应用审核通过：《${String(revInfo.name || appInfo.slug).slice(0, 40)}》已上架`,
            body: `你提交的应用《${String(revInfo.name || appInfo.slug)}》（修订 #${revInfo.revision_number || 1}）已通过审核并正式上架 HEIKA APPS 应用中心。${note ? `\n\n审核备注：${note}` : ""}`,
            actionLabel: "查看应用",
            actionUrl: appInfo.slug ? `/apps/${appInfo.slug}` : "/apps/developer",
          });
        }
        const sourcePostId = (appInfo as { source_post_id?: string | null } | null)?.source_post_id;
        if (appInfo?.owner_user_id && sourcePostId) {
          try {
            const { data: linkedPost } = await admin.from("posts").select("title").eq("id", sourcePostId).maybeSingle();
            await admin.from("app_notifications").insert({
              recipient_id: appInfo.owner_user_id,
              notification_type: "app_linked",
              entity_id: revisionId,
              post_id: sourcePostId,
              title: `你的应用《${String(revInfo.name || appInfo.slug).slice(0, 40)}》已上架，并已自动关联到帖子《${String(linkedPost?.title || "原帖").slice(0, 40)}》`,
            }).then(({ error: notifyError }) => { if (notifyError) console.warn("[apps] link notification skipped", notifyError.message); });
          } catch (linkNotifyError) {
            console.warn("[apps] link notification failed", linkNotifyError instanceof Error ? linkNotifyError.message : linkNotifyError);
          }
        }
      }
      return data;
    }

    if (action === "batch_approve_revisions") {
      const rawIds = Array.isArray(body.revisionIds) ? body.revisionIds : [];
      const revisionIds = Array.from(new Set(rawIds.map((id) => String(id || "").trim()).filter((id) => /^[0-9a-f-]{36}$/i.test(id)))).slice(0, 60);
      if (!revisionIds.length) throw new ApiError(400, "请选择至少一条待审核修订");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "批量审核通过上架";
      const approvedIds: string[] = [];
      const failed: { revisionId: string; error: string }[] = [];
      for (const revisionId of revisionIds) {
        const { error } = await admin.rpc("approve_app_revision", {
          p_revision_id: revisionId,
          p_reviewer_id: user.id,
          p_note: note,
        });
        if (error) {
          failed.push({ revisionId, error: error.message.includes("already processed") ? "已被处理" : error.message });
          continue;
        }
        const { data: revInfo } = await admin.from("app_revisions").select("app_id,name,revision_number").eq("id", revisionId).maybeSingle();
        if (revInfo?.app_id) {
          await admin.from("apps").update({ deleted_at: null, status: "published", updated_at: new Date().toISOString() }).eq("id", revInfo.app_id);
          void syncPromotedGithubCacheByApp(String(revInfo.app_id));
          await notifyAppOwnerInbox(admin, String(revInfo.app_id), user.id, {
            title: `应用审核通过：《${String(revInfo.name || "你的应用").slice(0, 40)}》已上架`,
            body: `你提交的应用《${String(revInfo.name || "你的应用")}》（修订 #${revInfo.revision_number || 1}）已通过审核并正式上架 HEIKA APPS 应用中心。${note ? `\n\n审核备注：${note}` : ""}`,
          });
        }
        approvedIds.push(revisionId);
      }
      if (approvedIds.length) {
        await admin.from("app_audit_events").insert(
          approvedIds.map((rid) => ({
            actor_id: user.id,
            target_type: "app_revision",
            target_id: rid,
            action: "revision_approved",
            reason: note,
          })),
        );
        invalidateCachePrefix("unified_search:");
      }
      return { approvedIds, approvedCount: approvedIds.length, failed };
    }

    if (action === "reject_revision") {
      const revisionId = uuid(body.revisionId, "修订 ID");
      const reason = textField(body.reason, "驳回原因", 3, 500);
      const { data: rev, error } = await admin
        .from("app_revisions")
        .update({ status: "rejected", review_note: reason, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
        .eq("id", revisionId)
        .eq("status", "pending_review")
        .select("id,app_id,revision_number")
        .maybeSingle();
      dbError(error);
      if (!rev) throw new ApiError(409, "该修订不存在或已被处理");
      const { data: app } = await admin.from("apps").select("public_revision_id").eq("id", rev.app_id).single();
      if (!app?.public_revision_id) {
        await admin.from("apps").update({ status: "draft" }).eq("id", rev.app_id);
      }
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_revision",
        target_id: revisionId,
        action: "revision_rejected",
        reason,
      });
      await notifyAppOwnerInbox(admin, String(rev.app_id), user.id, {
        title: `应用审核未通过（修订 #${rev.revision_number || 1}）`,
        body: `你提交的应用审核未通过，请根据以下说明修改后重新提交。\n\n驳回原因：${reason}`,
        actionLabel: "去修改",
        actionUrl: "/apps/developer",
      });
      return { rejected: true, revisionId };
    }

    if (action === "takedown_app") {
      const appId = uuid(body.appId, "应用 ID");
      const reason = textField(body.reason, "下架原因", 3, 500);
      await admin.from("apps").update({ status: "suspended", updated_at: new Date().toISOString() }).eq("id", appId);
      await admin.from("app_files").update({ recalled: true }).eq("app_id", appId);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app",
        target_id: appId,
        action: "emergency_takedown",
        reason,
      });
      await notifyAppOwnerInbox(admin, appId, user.id, {
        title: "应用下架处置通知",
        body: `你在应用中心发布的应用已被管理员下架处理。\n\n下架原因：${reason}\n\n如有异议，可在「设置 · 帮助与反馈」中提交申诉。`,
        actionLabel: "去申诉",
        actionUrl: "/?settings=feedback",
      });
      return { suspended: true, appId };
    }

    if (action === "update_section") {
      const sectionKey = textField(body.sectionKey, "栏目键", 2, 40);
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
      if (typeof body.title === "string" && body.title.trim()) patch.title = body.title.trim().slice(0, 60);
      if (Number.isInteger(Number(body.sortOrder))) patch.sort_order = Number(body.sortOrder);
      if (Number.isInteger(Number(body.maxItems))) patch.max_items = Math.max(1, Math.min(30, Number(body.maxItems)));
      const { data, error } = await admin.from("app_home_sections").update(patch).eq("section_key", sectionKey).select("*").single();
      dbError(error);
      return { section: data };
    }

    if (action === "save_monthly_campaign") {
      const normalized = normalizeCampaignConfig(body.campaign);
      const { error } = await admin.from("app_platform_settings").upsert({
        key: "apps_monthly_campaign",
        value: normalized,
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      });
      dbError(error);
      return { saved: true, monthlyCampaign: normalized };
    }

    if (action === "update_settings") {
      const updates: { key: string; value: unknown; updated_by: string; updated_at: string }[] = [];
      const now = new Date().toISOString();
      if (typeof body.appsEnabled === "boolean") {
        updates.push({ key: "apps_enabled", value: body.appsEnabled, updated_by: user.id, updated_at: now });
      }
      if (body.maxFileMb !== undefined) {
        const mb = Number(body.maxFileMb);
        if (!Number.isInteger(mb) || mb < 1 || mb > 2048) throw new ApiError(400, "单文件上限需为 1–2048 MB");
        updates.push({ key: "max_file_bytes", value: mb * 1024 * 1024, updated_by: user.id, updated_at: now });
      }
      if (updates.length) {
        const { error } = await admin.from("app_platform_settings").upsert(updates);
        dbError(error);
        await admin.from("app_audit_events").insert({
          actor_id: user.id,
          target_type: "platform_settings",
          target_id: "heika_apps",
          action: "settings_updated",
          reason: "管理员更新 HEIKA APPS 平台配置",
          details: body,
        });
      }
      return { settings: await getAppPlatformSettings() };
    }

    if (action === "approve_file_scan") {
      const fileId = uuid(body.fileId, "文件 ID");
      const note = textField(body.reason ?? body.note, "复核说明", 3, 300);
      const { data, error } = await admin
        .from("app_files")
        .update({ scan_status: "clean", scan_summary: `管理员人工复核放行：${note}` })
        .eq("id", fileId)
        .select("id,scan_status")
        .single();
      dbError(error);
      await admin.from("app_channels").update({ is_available: true, safety_status: "verified" }).eq("file_id", fileId);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_file",
        target_id: fileId,
        action: "file_scan_approved",
        reason: note,
      });
      return { file: data };
    }

    if (action === "resolve_report") {
      const reportId = uuid(body.reportId, "举报 ID");
      const nextStatus = body.resolution === "dismissed" ? "dismissed" : "resolved";
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "管理员已处理";
      const { error } = await admin
        .from("app_reports")
        .update({ status: nextStatus, review_note: note, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
        .eq("id", reportId);
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_report",
        target_id: reportId,
        action: `report_${nextStatus}`,
        reason: note,
      });
      return { reportId, status: nextStatus };
    }

    if (action === "toggle_featured") {
      const appId = uuid(body.appId, "应用 ID");
      const featured = Boolean(body.featured);
      const { error } = await admin.from("apps").update({ featured, updated_at: new Date().toISOString() }).eq("id", appId);
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app",
        target_id: appId,
        action: featured ? "app_featured" : "app_unfeatured",
        reason: featured ? "设为首页精选推荐" : "取消首页精选推荐",
      });
      return { appId, featured };
    }

    if (action === "restore_app") {
      const appId = uuid(body.appId, "应用 ID");
      const reason = textField(body.reason ?? "审核复核通过恢复上架", "恢复原因", 2, 300);
      const { data: app } = await admin.from("apps").select("id,public_revision_id").eq("id", appId).maybeSingle();
      if (!app) throw new ApiError(404, "应用不存在");
      const nextStatus = app.public_revision_id ? "published" : "draft";
      const { error } = await admin.from("apps").update({ status: nextStatus, deleted_at: null, updated_at: new Date().toISOString() }).eq("id", appId);
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app",
        target_id: appId,
        action: "app_restored",
        reason,
      });
      await notifyAppOwnerInbox(admin, appId, user.id, {
        title: "应用已恢复上架",
        body: `你在应用中心发布的应用已复核通过并恢复上架。\n\n恢复说明：${reason}`,
      });
      return { appId, status: nextStatus };
    }

    if (action === "verify_developer") {
      const developerId = uuid(body.developerId, "开发者 ID");
      const verified = Boolean(body.verified);
      const { error } = await admin.from("developers").update({ verified, updated_at: new Date().toISOString() }).eq("id", developerId);
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "developer",
        target_id: developerId,
        action: verified ? "developer_verified" : "developer_unverified",
        reason: verified ? "授予开发者认证标识" : "取消开发者认证标识",
      });
      return { developerId, verified };
    }

    if (action === "reject_file_scan") {
      const fileId = uuid(body.fileId, "文件 ID");
      const reason = textField(body.reason ?? "安全核验未通过", "拒绝原因", 2, 300);
      const { data, error } = await admin
        .from("app_files")
        .update({ scan_status: "infected", recalled: true, scan_summary: `管理员拒绝并召回：${reason}` })
        .eq("id", fileId)
        .select("id,scan_status")
        .single();
      dbError(error);
      await admin.from("app_channels").update({ is_available: false, safety_status: "blocked" }).eq("file_id", fileId);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_file",
        target_id: fileId,
        action: "file_scan_rejected",
        reason,
      });
      return { file: data };
    }

    if (action === "moderate_review") {
      const reviewId = uuid(body.reviewId, "评价 ID");
      const nextStatus = body.status === "visible" ? "visible" : "hidden";
      const { data: revRow, error } = await admin.from("app_reviews").update({ status: nextStatus }).eq("id", reviewId).select("app_id").maybeSingle();
      dbError(error);
      if (revRow?.app_id) {
        const { data: visibleReviews } = await admin.from("app_reviews").select("rating").eq("app_id", revRow.app_id).eq("status", "visible");
        const vList = visibleReviews || [];
        const vSum = vList.reduce((acc, r) => acc + Number(r.rating || 0), 0);
        await admin.from("apps").update({ rating_sum: vSum, rating_count: vList.length }).eq("id", revRow.app_id);
      }
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_review",
        target_id: reviewId,
        action: nextStatus === "hidden" ? "review_hidden" : "review_restored",
        reason: nextStatus === "hidden" ? "管理员隐藏评价" : "管理员恢复评价",
      });
      return { reviewId, status: nextStatus };
    }

    if (action === "request_changes") {
      const revisionId = uuid(body.revisionId, "修订 ID");
      const reason = textField(body.reason, "修改建议", 3, 500);
      const { data: rev, error } = await admin
        .from("app_revisions")
        .update({ status: "changes_requested", review_note: reason, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
        .eq("id", revisionId)
        .eq("status", "pending_review")
        .select("id,app_id")
        .maybeSingle();
      dbError(error);
      if (!rev) throw new ApiError(409, "该修订不存在或已被处理");
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app_revision",
        target_id: revisionId,
        action: "revision_changes_requested",
        reason,
      });
      await notifyAppOwnerInbox(admin, String(rev.app_id), user.id, {
        title: "应用审核需补充修改",
        body: `审核员对你的应用提交了修改建议，请按建议调整后重新提交。\n\n修改建议：${reason}`,
        actionLabel: "去修改",
        actionUrl: "/apps/developer",
      });
      return { changesRequested: true, revisionId };
    }

    if (action === "toggle_developer_status") {
      const developerId = uuid(body.developerId, "开发者 ID");
      const nextStatus = body.status === "suspended" ? "suspended" : "active";
      const reason = textField(body.reason ?? (nextStatus === "suspended" ? "封禁开发者" : "解封开发者"), "操作原因", 2, 300);
      const { error } = await admin.from("developers").update({ status: nextStatus, updated_at: new Date().toISOString() }).eq("id", developerId);
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "developer",
        target_id: developerId,
        action: nextStatus === "suspended" ? "developer_suspended" : "developer_restored",
        reason,
      });
      return { developerId, status: nextStatus };
    }

    if (action === "save_category") {
      const slug = textField(body.slug, "分类标识", 2, 40).toLowerCase().replace(/[^a-z0-9-]/g, "-");
      const name = textField(body.name, "分类名称", 2, 40);
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 200) : "";
      const sortOrder = Number.isInteger(Number(body.sortOrder)) ? Number(body.sortOrder) : 50;
      const active = body.active !== false;
      const { data, error } = await admin
        .from("app_categories")
        .upsert({ slug, name, description, sort_order: sortOrder, active }, { onConflict: "slug" })
        .select("*")
        .single();
      dbError(error);
      return { category: data };
    }

    if (action === "emergency_recall") {
      const appId = uuid(body.appId, "应用 ID");
      const reason = String(body.reason || "发现安全风险，管理员已触发紧急召回").trim().slice(0, 240);
      const now = new Date().toISOString();
      await Promise.all([
        admin.from("apps").update({ status: "suspended", updated_at: now }).eq("id", appId),
        admin.from("app_files").update({ recalled: true }).eq("app_id", appId),
        admin.from("app_versions").update({ status: "recalled" }).eq("app_id", appId).eq("is_latest", true),
      ]);
      const { data: revRow } = await admin
        .from("app_revisions")
        .select("name")
        .eq("app_id", appId)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      const appName = String(revRow?.name || appId.slice(0, 8));
      const { data: existingRecalls } = await admin
        .from("app_platform_settings")
        .select("value")
        .eq("key", "app_emergency_recalls")
        .maybeSingle();
      const prevItems = Array.isArray((existingRecalls?.value as { items?: unknown } | null)?.items)
        ? ((existingRecalls?.value as { items: unknown[] }).items)
        : [];
      const nextItems = [{ appId, appName, reason, createdAt: now, operatorId: user!.id }, ...prevItems].slice(0, 20);
      await admin.from("app_platform_settings").upsert({
        key: "app_emergency_recalls",
        value: { items: nextItems },
        updated_by: user!.id,
        updated_at: now,
      });
      await admin.from("app_audit_events").insert({
        actor_id: user!.id,
        target_type: "app",
        target_id: appId,
        action: "emergency_recall",
        reason,
      });
      await notifyAppOwnerInbox(admin, appId, user.id, {
        title: `应用安全召回通知：《${appName.slice(0, 40)}》`,
        body: `你的应用《${appName}》因安全风险已被管理员触发紧急召回并暂停分发。\n\n召回原因：${reason}`,
        actionLabel: "开发者后台",
        actionUrl: "/apps/developer",
      });
      invalidateCachePrefix("unified_search:");
      return { recalled: true, appId, appName };
    }

    if (action === "resolve_transfer") {
      const transferId = uuid(body.transferId, "转让单 ID");
      const decision = body.decision === "approve" ? "approve" : "reject";
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 400) : "管理员已完成权属核验";
      const { data: tr } = await admin.from("app_transfer_requests").select("*").eq("id", transferId).maybeSingle();
      if (!tr) throw new ApiError(404, "转让/认领申请不存在");
      if (!["pending_admin", "pending_owner", "pending_recipient"].includes(tr.status)) {
        throw new ApiError(409, "该权属申请已完结");
      }
      if (decision === "approve") {
        await checkAppTransferEligibility(admin, tr.app_id);
        return completeAppTransfer(admin, tr, user.id, { isAdmin: true, note });
      }
      const { error } = await admin
        .from("app_transfer_requests")
        .update({
          status: "rejected",
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          response_note: note,
          updated_at: new Date().toISOString(),
        })
        .eq("id", transferId);
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "app",
        target_id: tr.app_id,
        action: "app_transfer_admin_rejected",
        reason: note,
      });
      await notifyTransferEvent(admin, tr.to_user_id, user.id, tr.app_id, `权属认领申请未通过核验：${note}`);
      await dispatchUserInboxNotice(admin, {
        userId: String(tr.to_user_id),
        actorId: user.id,
        title: "应用权属认领结果通知",
        body: `你提交的应用权属认领/转让申请未通过管理员核验。\n\n核验说明：${note}`,
        actionLabel: "开发者后台",
        actionUrl: "/apps/developer",
      });
      return { rejected: true, transferId };
    }

    if (action === "resolve_verification") {
      const developerId = uuid(body.developerId, "开发者 ID");
      const decision = body.decision === "approve" ? "approve" : "reject";
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : decision === "approve" ? "官方认证审核通过" : "认证材料未通过核验";
      const now = new Date().toISOString();
      if (decision === "approve") {
        const { error: devErr } = await admin.from("developers").update({ verified: true, updated_at: now }).eq("id", developerId);
        dbError(devErr);
      }
      const { data: prev } = await admin.from("app_platform_settings").select("value").eq("key", "dev_verify_requests").maybeSingle();
      const items = Array.isArray((prev?.value as { items?: unknown } | null)?.items)
        ? ((prev?.value as { items: Array<Record<string, unknown>> }).items)
        : [];
      let targetUserId = "";
      const nextItems = items.map((item) => {
        if (String(item.developerId || "") !== developerId) return item;
        targetUserId = String(item.userId || "");
        return { ...item, status: decision === "approve" ? "approved" : "rejected", reviewNote: note, reviewedAt: now };
      });
      await admin.from("app_platform_settings").upsert({
        key: "dev_verify_requests",
        value: { items: nextItems },
        updated_by: user.id,
        updated_at: now,
      });
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "developer",
        target_id: developerId,
        action: decision === "approve" ? "developer_verification_approved" : "developer_verification_rejected",
        reason: note,
      });
      if (targetUserId) {
        await notifyTransferEvent(
          admin,
          targetUserId,
          user.id,
          developerId,
          decision === "approve" ? "你的开发者官方认证申请已通过" : `开发者官方认证申请未通过：${note}`,
        );
        await dispatchUserInboxNotice(admin, {
          userId: targetUserId,
          actorId: user.id,
          title: decision === "approve" ? "开发者官方认证已通过" : "开发者官方认证未通过",
          body: decision === "approve"
            ? `恭喜！你的开发者官方认证已通过审核，认证标识已自动展示在开发者主页与应用详情页。`
            : `你的开发者官方认证申请未通过审核。\n\n审核说明：${note}`,
          actionLabel: "开发者后台",
          actionUrl: "/apps/developer",
        });
      }
      return { developerId, status: decision === "approve" ? "approved" : "rejected" };
    }

    if (action === "save_editorial_config") {
      const saved = await saveEditorialConfig(admin, body.config, user.id);
      invalidateCachePrefix("apps:");
      await admin.from("app_audit_events").insert({
        actor_id: user.id,
        target_type: "editorial_config",
        target_id: "heika_apps",
        action: "editorial_config_updated",
        reason: "管理员更新应用中心专题大卡、推荐算法与智能推送策略",
      });
      return { saved: true, editorialConfig: saved };
    }

    if (action === "push_hot_app") {
      const res = await dispatchHotAppPush(admin, {
        actorId: user.id,
        appSlug: typeof body.appSlug === "string" && body.appSlug.trim() ? body.appSlug.trim() : undefined,
        mode: "manual",
        customTitle: typeof body.title === "string" ? body.title : undefined,
        customBody: typeof body.body === "string" ? body.body : undefined,
        audienceOverride: body.audience === "category_subscribers" ? "category_subscribers" : body.audience === "all" ? "all" : undefined,
        bypassCooldown: Boolean(body.bypassCooldown),
      });
      return res;
    }

    if (action === "run_auto_hot_push") {
      const res = await dispatchHotAppPush(admin, {
        actorId: user.id,
        mode: "auto",
      });
      return res;
    }

    throw new ApiError(400, "不支持的管理操作");
  });
}
