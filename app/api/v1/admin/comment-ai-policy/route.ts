import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import {
  invalidateCommentAiPolicyCache,
  loadCommentAiPolicy,
  type CommentAiMode,
} from "@/lib/server/comment-ai-screen";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "comments.manage");
    return await loadCommentAiPolicy(adminClient());
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "policy.manage");
    const admin = adminClient();
    const body = await jsonBody(req);
    const before = await loadCommentAiPolicy(admin);

    const enabled = typeof body.enabled === "boolean" ? body.enabled : before.enabled;
    const rawMode = body.mode !== undefined ? String(body.mode) : before.mode;
    if (rawMode !== "auto_delete" && rawMode !== "auto_hide" && rawMode !== "flag_only") {
      throw new ApiError(400, "AI 评论处置模式无效");
    }
    const mode = rawMode as CommentAiMode;
    const rawThreshold = body.abuse_threshold !== undefined ? Number(body.abuse_threshold) : before.abuse_threshold;
    if (!Number.isFinite(rawThreshold) || rawThreshold < 0.3 || rawThreshold > 0.99) {
      throw new ApiError(400, "判定阈值须在 0.30 - 0.99 之间");
    }
    const abuse_threshold = Number(rawThreshold.toFixed(2));
    const keywords_block = typeof body.keywords_block === "boolean" ? body.keywords_block : before.keywords_block;

    const next = { enabled, mode, abuse_threshold, keywords_block };
    const { error } = await admin.from("system_flags").upsert(
      {
        key: "comment_ai_policy",
        value: next,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" },
    );
    if (error) throw new ApiError(500, "保存评论 AI 策略失败");

    invalidateCommentAiPolicyCache();
    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "comment_ai_policy_updated",
      targetType: "policy",
      targetId: "comment_ai_policy",
      reason: `评论 AI 策略更新为 ${mode}（启用：${enabled ? "是" : "否"}，阈值：${abuse_threshold}）`,
      details: { before, after: next },
    });
    return next;
  });
}
