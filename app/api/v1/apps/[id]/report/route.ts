import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, textField, uuid } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";

export const dynamic = "force-dynamic";

const REASON_CODES = new Set(["broken_link", "malware", "copyright", "misleading", "privacy", "illegal", "other"]);

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const appId = uuid(id, "appId");
    const { user } = await context(req);
    const body = await jsonBody(req);
    const reasonCode = textField(body.reasonCode, "举报原因", 2, 40);
    if (!REASON_CODES.has(reasonCode)) throw new ApiError(400, "不支持的举报原因");
    const details = typeof body.details === "string" ? body.details.trim().slice(0, 2000) || null : null;

    const db = appsAdminDb();
    const { data: report, error } = await db
      .from("app_reports")
      .insert({
        app_id: appId,
        version_id: body.versionId ? uuid(body.versionId, "versionId") : null,
        channel_id: body.channelId ? uuid(body.channelId, "channelId") : null,
        reporter_id: user!.id,
        reason_code: reasonCode,
        details,
        status: "open",
      })
      .select("id,status,reason_code,created_at")
      .single();
    dbError(error);

    return { report };
  });
}
