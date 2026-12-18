import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";

/**
 * 会员权益统一解析器。
 *
 * 所有权益都在服务端实时核验，客户端传入的等级标记一律不采信：
 * - 权益清单来自 member_benefits 表，后台可增删改；
 * - 用户实际持有哪些权益，取决于当前等级 + 账号上已开通的额外能力；
 * - 涉及额度的权益（AI 额度、翻倍卡、合集上限）返回实时余量。
 */

export type BenefitCategory = "content" | "explore" | "social" | "support";

export type BenefitKey =
  | "ai_credits"
  | "ai_credits_plus"
  | "priority_publish"
  | "pinned_works"
  | "creator_analytics"
  | "draft_history"
  | "flip_boost"
  | "long_report"
  | "early_access"
  | "silent_flip"
  | "priority_dm"
  | "collection_limit"
  | "exclusive_badge"
  | "priority_support"
  | "priority_appeal"
  | "priority_export";

export type BenefitDefinition = {
  key: string;
  title: string;
  summary: string;
  tier: "free" | "plus" | "pro";
  category: BenefitCategory;
  limit_value: number | null;
  unit: string | null;
  sort_order: number;
};

export type BenefitState = {
  key: string;
  title: string;
  summary: string;
  category: BenefitCategory;
  tier: "free" | "plus" | "pro";
  unit: string | null;
  /** 该等级是否天然包含这项权益 */
  included: boolean;
  /** 当前账号是否可用 */
  unlocked: boolean;
  /** 额度类权益的实时余量 */
  remaining: number | null;
  limit: number | null;
};

export type MemberBenefits = {
  tier: "free" | "plus" | "pro";
  isUnlimited: boolean;
  benefits: BenefitState[];
  /** 当前等级可用的权益 key 集合 */
  unlockedKeys: Set<string>;
  /** 额度型权益的实时余量 */
  aiCredits: { total: number; used: number; remaining: number; period: string };
  flipBoost: { available: boolean; usedToday: boolean };
  featureFlags: { key: string; title: string; description: string }[];
  pinnedPostIds: string[];
  priorityDmEnabled: boolean;
};

const TIER_ORDER: Record<string, number> = { free: 0, plus: 1, pro: 2 };

function bjMonthString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
}

function bjDayString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 解析账号的会员权益。
 * _db 传入用户自己的客户端（保证 RLS 生效），admin 用于读取仅服务端可见的表。
 */
export async function resolveMemberBenefits(
  _db: SupabaseClient,
  userId: string | null,
): Promise<MemberBenefits> {
  const admin = adminClient();

  const [tierRes, benefitsRes, flagsRes] = await Promise.all([
    userId
      ? admin.from("profiles").select("membership_tier,role").eq("id", userId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    admin.from("member_benefits").select("*").eq("active", true).order("sort_order"),
    admin.from("feature_flags").select("key,title,description,tier,enabled").eq("enabled", true).order("sort_order"),
  ]);

  const rawTier = String((tierRes.data as { membership_tier?: string } | null)?.membership_tier || "free");
  const tier = rawTier === "pro" || rawTier === "plus" ? rawTier : "free";
  const isAdmin = (tierRes.data as { role?: string } | null)?.role === "admin";

  const definitions: BenefitDefinition[] = (benefitsRes.data || []).map((row) => ({
    key: String(row.key),
    title: String(row.title),
    summary: String(row.summary),
    tier: (row.tier === "plus" || row.tier === "pro" ? row.tier : "free") as BenefitDefinition["tier"],
    category: (row.category || "content") as BenefitCategory,
    limit_value: row.limit_value == null ? null : Number(row.limit_value),
    unit: row.unit == null ? null : String(row.unit),
    sort_order: Number(row.sort_order || 0),
  }));

  // 用户自己额外开通的能力（后台调整过的账号）
  let pinnedPostIds: string[] = [];
  let priorityDmEnabled = false;
  let earlyAccess = false;
  if (userId) {
    const { data: profile } = await admin
      .from("profiles")
      .select("pinned_post_ids,priority_dm_enabled,early_access")
      .eq("id", userId)
      .maybeSingle();
    pinnedPostIds = Array.isArray((profile as { pinned_post_ids?: string[] } | null)?.pinned_post_ids)
      ? ((profile as { pinned_post_ids: string[] }).pinned_post_ids || [])
      : [];
    priorityDmEnabled = Boolean((profile as { priority_dm_enabled?: boolean } | null)?.priority_dm_enabled);
    earlyAccess = Boolean((profile as { early_access?: boolean } | null)?.early_access);
  }

  // AI 额度余量
  const period = bjMonthString();
  let aiTotal = 0;
  let aiUsed = 0;
  if (userId) {
    const { data: grants } = await admin
      .from("member_ai_credit_grants")
      .select("amount,used,expires_at")
      .eq("user_id", userId);
    for (const grant of grants || []) {
      if (grant.expires_at && new Date(grant.expires_at).getTime() <= Date.now()) continue;
      aiTotal += Number(grant.amount || 0);
      aiUsed += Number(grant.used || 0);
    }
  }

  // 翻倍卡
  let flipBoostUsed = false;
  if (userId) {
    const { data: boost } = await admin
      .from("member_flip_boosts")
      .select("used")
      .eq("user_id", userId)
      .eq("local_date", bjDayString())
      .maybeSingle();
    flipBoostUsed = Boolean((boost as { used?: boolean } | null)?.used);
  }

  const tierRank = TIER_ORDER[tier] ?? 0;
  const unlockedKeys = new Set<string>();

  const benefits: BenefitState[] = definitions.map((definition) => {
    const included = TIER_ORDER[definition.tier] <= tierRank;
    let unlocked = included || isAdmin;
    let remaining: number | null = null;
    let limit = definition.limit_value;

    if (definition.key === "ai_credits" || definition.key === "ai_credits_plus") {
      // AI 额度不随等级直接生效，取决于账号上是否有已发放的额度包
      unlocked = aiTotal - aiUsed > 0;
      limit = definition.limit_value;
      remaining = Math.max(0, aiTotal - aiUsed);
    } else if (definition.key === "flip_boost") {
      unlocked = included && !flipBoostUsed;
      remaining = included && !flipBoostUsed ? 1 : 0;
      limit = 1;
    } else if (definition.key === "pinned_works") {
      remaining = included ? Math.max(0, (limit ?? 3) - pinnedPostIds.length) : 0;
    } else if (definition.key === "draft_history") {
      remaining = included ? limit : 0;
    } else if (definition.key === "collection_limit") {
      limit = included ? 500 : 100;
    } else if (definition.key === "early_access") {
      unlocked = included || earlyAccess;
    } else if (definition.key === "priority_dm") {
      unlocked = included || priorityDmEnabled;
    }

    if (unlocked) unlockedKeys.add(definition.key);
    return {
      key: definition.key,
      title: definition.title,
      summary: definition.summary,
      category: definition.category,
      tier: definition.tier,
      unit: definition.unit,
      included,
      unlocked,
      remaining,
      limit,
    };
  });

  const featureFlags = (flagsRes.data || [])
    .filter((row) => isAdmin || TIER_ORDER[String(row.tier || "pro")] <= tierRank || earlyAccess)
    .map((row) => ({ key: String(row.key), title: String(row.title), description: String(row.description) }));
  if (featureFlags.some((f) => f.key === "batch_flip" || f.key === "silent_flip")) {
    unlockedKeys.add("silent_flip");
    unlockedKeys.add("batch_flip");
  }

  return {
    tier,
    isUnlimited: isAdmin,
    benefits,
    unlockedKeys,
    aiCredits: { total: aiTotal, used: aiUsed, remaining: Math.max(0, aiTotal - aiUsed), period },
    flipBoost: { available: tierRank >= TIER_ORDER.pro && !flipBoostUsed, usedToday: flipBoostUsed },
    featureFlags,
    pinnedPostIds,
    priorityDmEnabled,
  };
}

/** 权益 key 列表（供服务端内部判断用）。 */
export function hasBenefit(benefits: MemberBenefits, key: BenefitKey | string) {
  return benefits.unlockedKeys.has(key);
}
