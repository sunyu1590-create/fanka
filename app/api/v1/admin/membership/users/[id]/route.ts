import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { recordModerationAudit } from "@/lib/server/moderation-audit";

const VALID_GRANT_MODES = new Set([
  "immediate", "renew", "reopen", "upgrade", "downgrade_immediate", "downgrade_after_expiry", "revoke",
]);
const VALID_DURATION_TYPES = new Set(["days", "until", "permanent", "none"]);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const userId = uuid((await params).id, "用户 ID");
    const tier = String(body.tier || "");
    if (!["free", "plus", "pro"].includes(tier)) throw new ApiError(400, "会员等级无效");
    const reason = textField(body.reason, "授权原因", 3, 500);

    // 兼容旧版简单调用（仅传 tier + days）以及新版 v3 授权参数。
    const isV3 = body.grantMode !== undefined || body.durationType !== undefined || body.expiresAt !== undefined || body.idempotencyKey !== undefined;
    if (!isV3) {
      const days = tier === "free" || body.days === null ? null : Number(body.days);
      if (days !== null && (!Number.isInteger(days) || days < 1 || days > 36500)) {
        throw new ApiError(400, "有效天数需为正整数");
      }
      const result = await db.rpc("admin_set_membership", { p_user_id: userId, p_tier: tier, p_days: days, p_reason: reason });
      dbError(result.error);
      await recordModerationAudit(db, {
        actorId: user.id,
        action: tier === "free" ? "membership_revoked" : "membership_granted",
        targetType: "user",
        targetId: userId,
        reason,
        details: { tier, days },
      });
      return result.data;
    }

    const grantMode = String(body.grantMode || (tier === "free" ? "revoke" : "immediate"));
    if (!VALID_GRANT_MODES.has(grantMode)) throw new ApiError(400, "授权方式无效");

    const durationType = String(body.durationType || (tier === "free" || grantMode === "revoke" ? "none" : "days"));
    if (!VALID_DURATION_TYPES.has(durationType)) throw new ApiError(400, "时长类型无效");

    let days: number | null = null;
    if (durationType === "days") {
      days = Number(body.days);
      if (!Number.isInteger(days) || days < 1 || days > 36500) {
        throw new ApiError(400, "有效天数需为 1–36500 的正整数");
      }
    }

    let expiresAt: string | null = null;
    if (durationType === "until") {
      if (typeof body.expiresAt !== "string" || !Number.isFinite(Date.parse(body.expiresAt))) {
        throw new ApiError(400, "指定到期时间无效");
      }
      if (Date.parse(body.expiresAt) <= Date.now()) {
        throw new ApiError(400, "指定到期时间必须晚于当前时间");
      }
      expiresAt = new Date(body.expiresAt).toISOString();
    }

    const idempotencyKey = typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()
      ? body.idempotencyKey.trim().slice(0, 120)
      : null;

    const result = await db.rpc("admin_grant_membership_v3", {
      p_user_id: userId,
      p_tier: tier,
      p_grant_mode: grantMode,
      p_duration_type: durationType,
      p_days: days,
      p_expires_at: expiresAt,
      p_reason: reason,
      p_idempotency_key: idempotencyKey,
    });
    if (result.error?.message.includes("permanent membership")) {
      throw new ApiError(409, "当前为永久会员，不能安排到期后降级，请直接调整或撤销");
    }
    if (result.error?.message.includes("membership_events_event_type_check")) {
      throw new ApiError(500, "数据库会员事件约束尚未更新，请先执行最新迁移 20261218190000_fix_membership_events_event_type_check.sql");
    }
    dbError(result.error);

    await recordModerationAudit(db, {
      actorId: user.id,
      action: tier === "free" || grantMode === "revoke" ? "membership_revoked" : "membership_granted",
      targetType: "user",
      targetId: userId,
      reason,
      details: { tier, grantMode, durationType, days, expiresAt, idempotencyKey },
    });

    return result.data;
  });
}
