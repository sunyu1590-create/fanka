import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { adminClient } from "@/lib/server/admin-client";
import { resolveUserEntitlements } from "@/lib/server/entitlements";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const admin = adminClient();
    const userIdParam = req.nextUrl.searchParams.get("userId");

    const [policiesRes, overridesRes, auditsRes] = await Promise.all([
      admin.from("quota_policies").select("*").order("scope").order("policy_key"),
      admin.from("user_quota_overrides").select("*").eq("active", true).order("updated_at", { ascending: false }).limit(50),
      admin.from("quota_policy_audit").select("*").order("created_at", { ascending: false }).limit(40),
    ]);
    dbError(policiesRes.error);
    dbError(overridesRes.error);
    dbError(auditsRes.error);

    let queriedUser: unknown = null;
    if (userIdParam) {
      const targetId = uuid(userIdParam, "用户 ID");
      queriedUser = await resolveUserEntitlements(db, targetId);
    }

    return {
      policies: policiesRes.data || [],
      overrides: overridesRes.data || [],
      audits: auditsRes.data || [],
      queriedUser,
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const admin = adminClient();

    const policyKey = textField(body.policyKey, "策略键", 2, 64);
    const reason = textField(body.reason, "变更原因", 3, 500);

    const { data: existing, error: existingErr } = await admin
      .from("quota_policies")
      .select("*")
      .eq("policy_key", policyKey)
      .maybeSingle();
    dbError(existingErr);
    if (!existing) throw new ApiError(404, "额度策略不存在");

    const parseOptInt = (val: unknown, label: string) => {
      if (val === null || val === undefined || val === "") return null;
      const num = Number(val);
      if (!Number.isInteger(num) || num < 0 || num > 1_000_000) throw new ApiError(400, `${label}需为 0–1000000 的整数`);
      return num;
    };

    const nextFree = body.default_free !== undefined ? parseOptInt(body.default_free, "Free 默认值") : existing.default_free;
    const nextPlus = body.default_plus !== undefined ? parseOptInt(body.default_plus, "Plus 默认值") : existing.default_plus;
    const nextPro = body.default_pro !== undefined ? parseOptInt(body.default_pro, "Pro 默认值") : existing.default_pro;
    const nextAdminExempt = typeof body.admin_exempt === "boolean" ? body.admin_exempt : existing.admin_exempt;

    const { data: updated, error: updateErr } = await admin
      .from("quota_policies")
      .update({
        default_free: nextFree,
        default_plus: nextPlus,
        default_pro: nextPro,
        admin_exempt: nextAdminExempt,
        version: Number(existing.version || 1) + 1,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("policy_key", policyKey)
      .select("*")
      .single();
    dbError(updateErr);

    await admin.from("quota_policy_audit").insert({
      actor_id: user.id,
      policy_key: policyKey,
      previous_value: {
        default_free: existing.default_free,
        default_plus: existing.default_plus,
        default_pro: existing.default_pro,
        admin_exempt: existing.admin_exempt,
        version: existing.version,
      },
      next_value: {
        default_free: nextFree,
        default_plus: nextPlus,
        default_pro: nextPro,
        admin_exempt: nextAdminExempt,
        version: updated.version,
      },
      reason,
    });

    return { policy: updated };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const admin = adminClient();

    const targetUserId = uuid(body.userId, "用户 ID");
    const policyKey = textField(body.policyKey, "策略键", 2, 64);
    const reason = textField(body.reason, "调整原因", 3, 500);
    const customLimit = Number(body.customLimit);
    if (!Number.isInteger(customLimit) || customLimit < 0 || customLimit > 1_000_000) {
      throw new ApiError(400, "自定义额度需为 0–1000000 的整数");
    }

    let expiresAt: string | null = null;
    if (typeof body.expiresAt === "string" && body.expiresAt.trim()) {
      if (!Number.isFinite(Date.parse(body.expiresAt)) || Date.parse(body.expiresAt) <= Date.now()) {
        throw new ApiError(400, "有效期必须晚于当前时间");
      }
      expiresAt = new Date(body.expiresAt).toISOString();
    }

    await admin.from("user_quota_overrides")
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq("user_id", targetUserId)
      .eq("policy_key", policyKey)
      .eq("active", true);

    const { data, error } = await admin
      .from("user_quota_overrides")
      .insert({
        user_id: targetUserId,
        policy_key: policyKey,
        custom_limit: customLimit,
        expires_at: expiresAt,
        reason,
        active: true,
        created_by: user.id,
      })
      .select("*")
      .single();
    dbError(error);

    await admin.from("quota_policy_audit").insert({
      actor_id: user.id,
      policy_key: policyKey,
      target_user_id: targetUserId,
      previous_value: null,
      next_value: { custom_limit: customLimit, expires_at: expiresAt },
      reason,
    });

    return { override: data };
  });
}

export async function DELETE(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const admin = adminClient();
    const id = uuid(req.nextUrl.searchParams.get("id"), "调整记录 ID");
    const { data, error } = await admin
      .from("user_quota_overrides")
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    dbError(error);
    if (!data) throw new ApiError(404, "调整记录不存在");

    await admin.from("quota_policy_audit").insert({
      actor_id: user.id,
      policy_key: data.policy_key,
      target_user_id: data.user_id,
      previous_value: { custom_limit: data.custom_limit, expires_at: data.expires_at },
      next_value: { active: false },
      reason: "管理员撤销自定义额度调整",
    });

    return { removed: true };
  });
}
