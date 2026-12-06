import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, textField, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond as respond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { selectDistributionChannel, type ChannelRecord } from "@/lib/server/apps/distribution";
import { ensureCanViewApp, getUserStaffRole, requireAppEditorAccess } from "@/lib/server/apps/permissions";
import { validateExternalChannelUrl, verifyExternalUrlRedirects } from "@/lib/server/apps/security";
import { toPublicChannelDto } from "@/lib/server/apps/dto";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CHANNEL_TYPES = new Set([
  "hosted_file",
  "web_app",
  "wechat_mini",
  "github_repo",
  "github_release",
  "third_party_store",
  "agent_platform",
  "external_download",
]);

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    const { data: app, error: appErr } = await db.from("apps").select("*").eq("id", appId).maybeSingle();
    dbError(appErr);
    if (!app) throw new ApiError(404, "应用不存在");
    await ensureCanViewApp(app, user?.id ?? null);

    const { data: channels, error } = await db
      .from("app_channels")
      .select("id,channel_type,os,arch,label,url,hosted_file_id,wechat_appid,wechat_path,priority,availability,review_status,fallback_channel_id")
      .eq("app_id", appId)
      .order("priority", { ascending: false });
    dbError(error);

    const os = req.nextUrl.searchParams.get("os") || "web";
    const arch = req.nextUrl.searchParams.get("arch") || "universal";
    const approvedChannels = (channels || []).filter((c) => c.review_status === "approved");
    const selection = selectDistributionChannel(approvedChannels as ChannelRecord[], { os, arch });

    return {
      channels: approvedChannels.map((c) => toPublicChannelDto(c as Record<string, unknown>)),
      recommendation: {
        recommended: selection.recommended ? toPublicChannelDto(selection.recommended as unknown as Record<string, unknown>) : null,
        reason: selection.reason,
        alternatives: selection.alternatives.map((c) => toPublicChannelDto(c as unknown as Record<string, unknown>)),
      },
    };
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });
    await requireAppEditorAccess(user!.id, appId);

    const body = await jsonBody(req);
    const channelType = textField(body.channelType, "渠道类型", 2, 40);
    if (!CHANNEL_TYPES.has(channelType)) throw new ApiError(400, "不支持的渠道类型");
    const label = textField(body.label, "渠道名称", 1, 80);
    const os = typeof body.os === "string" ? body.os : "web";
    const arch = typeof body.arch === "string" ? body.arch : "universal";
    const priority = typeof body.priority === "number" && Number.isInteger(body.priority) ? body.priority : 100;

    let safeUrl: string | null = null;
    let hostedFileId: string | null = null;
    let wechatAppid: string | null = null;
    let wechatPath: string | null = null;

    if (channelType === "hosted_file") {
      hostedFileId = uuid(body.hostedFileId, "hostedFileId");
    } else if (channelType === "wechat_mini") {
      wechatAppid = textField(body.wechatAppid, "微信小程序 AppID", 6, 40);
      if (!/^wx[0-9a-f]{10,24}$/i.test(wechatAppid)) {
        throw new ApiError(400, "微信小程序 AppID 格式无效");
      }
      wechatPath = typeof body.wechatPath === "string" ? body.wechatPath.trim().slice(0, 300) || null : null;
    } else {
      safeUrl = validateExternalChannelUrl(body.url, channelType);
      const redirectCheck = await verifyExternalUrlRedirects(safeUrl, channelType);
      if (!redirectCheck.safe) {
        throw new ApiError(400, redirectCheck.reason || "外部渠道重定向目标存在安全风险");
      }
      safeUrl = redirectCheck.finalUrl;
    }

    const db = appsAdminDb();
    const { data: created, error } = await db
      .from("app_channels")
      .insert({
        app_id: appId,
        version_id: body.versionId ? uuid(body.versionId, "versionId") : null,
        channel_type: channelType,
        os,
        arch,
        label,
        url: safeUrl,
        hosted_file_id: hostedFileId,
        wechat_appid: wechatAppid,
        wechat_path: wechatPath,
        priority,
        availability: "active",
        review_status: "pending",
      })
      .select("*")
      .single();
    dbError(error);

    return { channel: created };
  });
}
