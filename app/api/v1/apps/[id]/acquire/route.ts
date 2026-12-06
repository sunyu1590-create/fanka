import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { getClientIp } from "@/lib/server/client-ip";

export const dynamic = "force-dynamic";

const ALLOWED_KINDS = new Set(["external_click", "wechat_qr_fallback", "transfer_completed"]);

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const eventKind = typeof body.eventKind === "string" ? body.eventKind : "external_click";
    if (!ALLOWED_KINDS.has(eventKind)) throw new ApiError(400, "不支持的获取事件类型");
    const channelId = body.channelId ? uuid(body.channelId, "channelId") : null;
    const versionId = body.versionId ? uuid(body.versionId, "versionId") : null;

    const db = appsAdminDb();
    const { data: app } = await db.from("apps").select("id,status,deleted_at").eq("id", appId).maybeSingle();
    if (!app || app.deleted_at || app.status !== "published") {
      throw new ApiError(404, "应用不存在或未上架");
    }

    const ipHash = createHash("sha256").update(getClientIp(req) || "unknown").digest("hex").slice(0, 16);
    const { data: event, error } = await db
      .from("app_acquisition_events")
      .insert({
        app_id: appId,
        version_id: versionId,
        channel_id: channelId,
        user_id: user?.id ?? null,
        event_kind: eventKind,
        client_ip_hash: ipHash,
        user_agent: (req.headers.get("user-agent") || "").slice(0, 200) || null,
      })
      .select("id,app_id,channel_id,event_kind,created_at")
      .single();
    dbError(error);

    return { event };
  });
}
