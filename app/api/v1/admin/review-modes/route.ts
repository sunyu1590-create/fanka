import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { getPlatformReviewModes, type ReviewMode, type ReviewScope } from "@/lib/server/review-modes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requireAdmin(req);
    const admin = adminClient();
    return await getPlatformReviewModes(admin);
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const scope = body.scope === "article" || body.scope === "video" ? (body.scope as ReviewScope) : null;
    const mode = body.mode === "auto" || body.mode === "manual" ? (body.mode as ReviewMode) : null;
    if (!scope) throw new ApiError(400, "审核范围须为 article 或 video");
    if (!mode) throw new ApiError(400, "审核模式须为 auto 或 manual");

    const admin = adminClient();
    const now = new Date().toISOString();
    const { error } = await admin
      .from("platform_review_modes")
      .upsert(
        { scope, mode, updated_by: user.id, updated_at: now },
        { onConflict: "scope" },
      );
    dbError(error);

    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "review_mode_updated",
      targetType: "platform_review_modes",
      targetId: scope,
      reason: `将${scope === "video" ? "视频" : "图文"}审核模式切换为${mode === "manual" ? "人工审核" : "自动审核"}`,
      details: { scope, mode },
    });

    return await getPlatformReviewModes(admin);
  });
}
