import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { appsAdminDb } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { getClientIp } from "@/lib/server/client-ip";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    const config = await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req).catch(() => ({} as Record<string, unknown>));
    const channelId = body.channelId ? uuid(body.channelId, "channelId") : null;

    const db = appsAdminDb();
    const { data: app, error: appErr } = await db
      .from("apps")
      .select("id,status,pricing_mode,current_version_id,deleted_at")
      .eq("id", appId)
      .maybeSingle();
    dbError(appErr);

    if (!app || app.deleted_at || app.status !== "published") {
      throw new ApiError(404, "应用未上架或已下架，暂不提供下载");
    }

    // 付费应用必须核验有效权益
    if (app.pricing_mode === "paid_once") {
      if (!user) throw new ApiError(401, "请先登录并购买后下载");
      const { data: entitlement } = await db
        .from("app_user_entitlements")
        .select("id,status,valid_until")
        .eq("user_id", user.id)
        .eq("app_id", appId)
        .eq("status", "active")
        .maybeSingle();
      const valid =
        entitlement &&
        (!entitlement.valid_until || Date.parse(entitlement.valid_until) > Date.now());
      if (!valid) {
        throw new ApiError(403, "尚未获得该付费应用的有效授权权益");
      }
    }

    let channelQuery = db
      .from("app_channels")
      .select("id,version_id,channel_type,hosted_file_id,review_status,availability")
      .eq("app_id", appId)
      .eq("channel_type", "hosted_file")
      .eq("review_status", "approved")
      .eq("availability", "active");
    if (channelId) channelQuery = channelQuery.eq("id", channelId);

    const { data: channel } = await channelQuery.limit(1).maybeSingle();
    if (!channel || !channel.hosted_file_id) {
      throw new ApiError(404, "当前没有可用的已审核托管安装包");
    }

    const versionId = channel.version_id || app.current_version_id;
    if (versionId) {
      const { data: ver } = await db.from("app_versions").select("status").eq("id", versionId).maybeSingle();
      if (!ver || ver.status === "recalled" || ver.status !== "published") {
        throw new ApiError(410, "该版本已撤回或未发布，已停止签发下载链接");
      }
    }

    const { data: hosted } = await db
      .from("app_hosted_files")
      .select("id,bucket,object_path,original_filename,actual_size_bytes,sha256,scan_status,review_status,is_public_ready")
      .eq("id", channel.hosted_file_id)
      .maybeSingle();

    if (
      !hosted ||
      hosted.scan_status !== "clean" ||
      hosted.review_status !== "approved" ||
      !hosted.is_public_ready
    ) {
      throw new ApiError(403, "文件尚未通过安全扫描与审核，禁止公开下载");
    }

    const { data: signed, error: signErr } = await db.storage
      .from(hosted.bucket)
      .createSignedUrl(hosted.object_path, config.downloadUrlTtlSeconds);
    if (signErr || !signed?.signedUrl) {
      throw new ApiError(503, "签名下载地址生成失败");
    }

    const ipHash = createHash("sha256").update(getClientIp(req) || "unknown").digest("hex").slice(0, 16);
    await db.from("app_acquisition_events").insert({
      app_id: appId,
      version_id: versionId || null,
      channel_id: channel.id,
      user_id: user?.id ?? null,
      event_kind: "download_authorized",
      client_ip_hash: ipHash,
      user_agent: (req.headers.get("user-agent") || "").slice(0, 200) || null,
    });

    return {
      downloadUrl: signed.signedUrl,
      expiresInSeconds: config.downloadUrlTtlSeconds,
      filename: hosted.original_filename,
      sizeBytes: hosted.actual_size_bytes,
      sha256: hosted.sha256,
    };
  });
}
