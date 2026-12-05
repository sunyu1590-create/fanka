import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";

export type MembershipTier = "free" | "plus" | "pro";
export type AccountRole = "member" | "reviewer" | "content_manager" | "admin";

export type QuotaItem = {
  key: string;
  label: string;
  unit: string;
  limit: number | null;
  used: number;
  remaining: number | null;
  isUnlimited: boolean;
  resetPeriod: string;
};

export type UserEntitlements = {
  userId: string;
  role: AccountRole;
  isSuperAdmin: boolean;
  isUnlimited: boolean;
  membership: {
    tier: MembershipTier;
    startsAt: string | null;
    expiresAt: string | null;
    isPermanent: boolean;
    pendingTier: string | null;
    pendingDays: number;
    source: string;
  };
  quotas: {
    dailyFlips: QuotaItem;
    dailyAttachments: QuotaItem;
    communityPublishHourly: QuotaItem;
    aiPublishHourly: QuotaItem;
    accountStorageMb: QuotaItem;
  };
};

function bjDayString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 统一服务端权益解析器：
 * - 所有角色与会员权益均在服务端实时核验，不依赖客户端传入标记。
 * - 超级管理员（profiles.role === 'admin'）直接拥有无限每日翻卡、无限社区/AI 发布、
 *   无限常规附件/图片上传次数，并豁免普通发布频率与账户级存储配额。
 * - 仍保留安全审核、鉴权、单文件体积/类型校验、幂等、并发与基础设施保护。
 */
export async function resolveUserEntitlements(
  _db: SupabaseClient,
  userId: string,
): Promise<UserEntitlements> {
  const admin = adminClient();
  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const today = bjDayString();

  const [profileRes, membershipRes, plansRes, overridesRes, communityHourlyRes, aiHourlyRes] = await Promise.all([
    admin.from("profiles").select("role,membership_tier").eq("id", userId).maybeSingle(),
    admin.from("user_memberships").select("tier,starts_at,expires_at,is_permanent,pending_tier,pending_days,source").eq("user_id", userId).maybeSingle(),
    admin.from("membership_plans").select("tier,daily_flip_allowance,daily_attachment_allowance"),
    admin.from("user_quota_overrides").select("policy_key,custom_limit,expires_at").eq("user_id", userId).eq("active", true),
    admin.from("posts").select("id", { count: "exact", head: true }).eq("author_id", userId).eq("is_demo", false).eq("channel", "community").neq("status", "draft").gte("created_at", oneHourAgo),
    admin.from("posts").select("id", { count: "exact", head: true }).eq("author_id", userId).eq("is_demo", false).eq("channel", "ai").neq("status", "draft").gte("created_at", oneHourAgo),
  ]);

  const rawRole = profileRes.data?.role || "member";
  const role: AccountRole = (["member", "reviewer", "content_manager", "admin"].includes(rawRole) ? rawRole : "member") as AccountRole;
  const isSuperAdmin = role === "admin";
  const isUnlimited = isSuperAdmin;

  const mRow = membershipRes.data;
  const nowMs = Date.now();
  let effectiveTier: string = mRow?.tier || profileRes.data?.membership_tier || "free";
  if (mRow?.expires_at && Date.parse(mRow.expires_at) <= nowMs && !mRow.is_permanent) {
    effectiveTier = mRow.pending_tier && mRow.pending_days > 0 ? mRow.pending_tier : "free";
  }
  const tier: MembershipTier = effectiveTier === "plus" || effectiveTier === "pro" ? effectiveTier : "free";
  const isPermanent = tier !== "free" && Boolean(mRow?.is_permanent || !mRow?.expires_at);

  const planMap = new Map((plansRes.data || []).map((p) => [p.tier, p]));
  const plan = planMap.get(tier) || planMap.get("free") || { daily_flip_allowance: 3, daily_attachment_allowance: 20 };

  const activeOverrides = new Map<string, number>();
  for (const ov of overridesRes.data || []) {
    if (!ov.expires_at || Date.parse(ov.expires_at) > nowMs) {
      activeOverrides.set(ov.policy_key, Number(ov.custom_limit));
    }
  }

  let dailyAttachUsed = 0;
  try {
    const { data: usageData } = await admin.storage.from("post-attachments").list(today, { limit: 1000, search: userId });
    dailyAttachUsed = (usageData || []).filter((item) => item.name?.startsWith(`${userId}__`)).length;
  } catch {
    dailyAttachUsed = 0;
  }

  const flipLimit = isUnlimited ? null : (activeOverrides.get("daily_flip") ?? Number(plan.daily_flip_allowance || 3));
  const attachLimit = isUnlimited ? null : (activeOverrides.get("daily_attachment") ?? Number(plan.daily_attachment_allowance || 20));
  const communityLimit = isUnlimited ? null : (activeOverrides.get("community_publish_hourly") ?? 10);
  const aiLimit = isUnlimited ? null : (activeOverrides.get("ai_publish_hourly") ?? 10);
  const storageLimit = isUnlimited ? null : (activeOverrides.get("account_storage_mb") ?? (tier === "pro" ? 5120 : tier === "plus" ? 2048 : 512));

  const communityUsed = communityHourlyRes.count || 0;
  const aiUsed = aiHourlyRes.count || 0;

  return {
    userId,
    role,
    isSuperAdmin,
    isUnlimited,
    membership: {
      tier,
      startsAt: mRow?.starts_at || null,
      expiresAt: mRow?.expires_at || null,
      isPermanent,
      pendingTier: mRow?.pending_tier || null,
      pendingDays: Number(mRow?.pending_days || 0),
      source: mRow?.source || "legacy",
    },
    quotas: {
      dailyFlips: {
        key: "daily_flip",
        label: "每日翻卡次数",
        unit: "次",
        limit: flipLimit,
        used: 0,
        remaining: flipLimit,
        isUnlimited,
        resetPeriod: "daily_bj",
      },
      dailyAttachments: {
        key: "daily_attachment",
        label: "每日附件上传",
        unit: "个",
        limit: attachLimit,
        used: dailyAttachUsed,
        remaining: attachLimit === null ? null : Math.max(0, attachLimit - dailyAttachUsed),
        isUnlimited,
        resetPeriod: "daily_bj",
      },
      communityPublishHourly: {
        key: "community_publish_hourly",
        label: "社区每小时发布",
        unit: "篇",
        limit: communityLimit,
        used: communityUsed,
        remaining: communityLimit === null ? null : Math.max(0, communityLimit - communityUsed),
        isUnlimited,
        resetPeriod: "rolling_1h",
      },
      aiPublishHourly: {
        key: "ai_publish_hourly",
        label: "AI 专区每小时发布",
        unit: "篇",
        limit: aiLimit,
        used: aiUsed,
        remaining: aiLimit === null ? null : Math.max(0, aiLimit - aiUsed),
        isUnlimited,
        resetPeriod: "rolling_1h",
      },
      accountStorageMb: {
        key: "account_storage_mb",
        label: "账户存储空间",
        unit: "MB",
        limit: storageLimit,
        used: 0,
        remaining: storageLimit,
        isUnlimited,
        resetPeriod: "total",
      },
    },
  };
}
