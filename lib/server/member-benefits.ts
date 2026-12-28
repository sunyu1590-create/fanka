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

function nextBjMonthStartIso() {
  const bj = new Date(Date.now() + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = bj.getUTCMonth();
  const nextY = m === 11 ? y + 1 : y;
  const nextM = (m + 1) % 12;
  return new Date(Date.UTC(nextY, nextM, 1, -8, 0, 0, 0)).toISOString();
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

  const [tierRes, membershipRes, benefitsRes, flagsRes] = await Promise.all([
    userId
      ? admin.from("profiles").select("membership_tier,role").eq("id", userId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    userId
      ? admin.from("user_memberships").select("tier,expires_at,is_permanent").eq("user_id", userId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    admin.from("member_benefits").select("*").eq("active", true).order("sort_order"),
    admin.from("feature_flags").select("key,title,description,tier,enabled").eq("enabled", true).order("sort_order"),
  ]);

  const mRow = membershipRes.data as { tier?: string | null; expires_at?: string | null; is_permanent?: boolean | null } | null;
  const mTier = String(mRow?.tier || "");
  const mActive = (mTier === "pro" || mTier === "plus") && (Boolean(mRow?.is_permanent) || !mRow?.expires_at || Date.parse(mRow.expires_at) > Date.now());
  const rawProfileTier = String((tierRes.data as { membership_tier?: string } | null)?.membership_tier || "free");
  const tier: "free" | "plus" | "pro" = mActive
    ? (mTier as "plus" | "pro")
    : rawProfileTier === "pro" || rawProfileTier === "plus"
      ? rawProfileTier
      : "free";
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

  // AI 创作额度：单源真相（会员月度基础额度自动发放并与后台 member_benefits 实时同步 + 额外加油包叠加）
  const period = bjMonthString();
  const proBaseLimit = definitions.find((d) => d.key === "ai_credits")?.limit_value ?? 0;
  const plusBaseLimit = definitions.find((d) => d.key === "ai_credits_plus")?.limit_value ?? 0;
  const tierBaseLimit = tier === "pro" ? Math.max(0, proBaseLimit) : tier === "plus" ? Math.max(0, plusBaseLimit) : 0;

  let aiTotal = 0;
  let aiUsed = 0;
  if (userId) {
    const { data: grantsRaw } = await admin
      .from("member_ai_credit_grants")
      .select("id,period,amount,used,source,expires_at")
      .eq("user_id", userId);
    const grants = (grantsRaw || []) as Array<{
      id: string;
      period: string;
      amount: number;
      used: number;
      source: string;
      expires_at: string | null;
    }>;

    // 当期会员基础额度自动下发 / 与后台配置保持同步
    if (tierBaseLimit > 0) {
      const existingBase = grants.find((g) => g.period === period && g.source === "membership");
      if (!existingBase) {
        const expiresAt = nextBjMonthStartIso();
        const { data: inserted, error: insertError } = await admin
          .from("member_ai_credit_grants")
          .insert({
            user_id: userId,
            period,
            amount: tierBaseLimit,
            source: "membership",
            used: 0,
            expires_at: expiresAt,
          })
          .select("id,period,amount,used,source,expires_at")
          .maybeSingle();
        if (inserted) {
          grants.push(inserted as (typeof grants)[number]);
        } else if (insertError?.code === "23505") {
          const { data: raced } = await admin
            .from("member_ai_credit_grants")
            .select("id,period,amount,used,source,expires_at")
            .eq("user_id", userId)
            .eq("period", period)
            .eq("source", "membership")
            .maybeSingle();
          if (raced) {
            grants.push(raced as (typeof grants)[number]);
          }
        }
      } else {
        const syncedAmount = Math.max(Number(existingBase.used || 0), tierBaseLimit);
        if (Number(existingBase.amount || 0) !== syncedAmount) {
          await admin
            .from("member_ai_credit_grants")
            .update({ amount: syncedAmount })
            .eq("id", existingBase.id);
          existingBase.amount = syncedAmount;
        }
      }
    }

    const nowMs = Date.now();
    for (const grant of grants) {
      if (grant.expires_at && new Date(grant.expires_at).getTime() <= nowMs) continue;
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
      // 会员等级包含或账号有有效额度包即解锁，展示实时余量/总额度
      unlocked = included || isAdmin || aiTotal - aiUsed > 0;
      limit = aiTotal > 0 ? aiTotal : definition.limit_value;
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

/**
 * 原子扣减 AI 创作额度（调用真实 AI 模型前执行）。
 * 先通过 resolveMemberBenefits 同步当期会员基础额度，再逐次调用 consume_member_ai_credit RPC 扣减。
 */
export async function consumeMemberAiCredits(
  db: SupabaseClient,
  userId: string,
  amount = 1,
): Promise<{ ok: boolean; aiCredits: MemberBenefits["aiCredits"] }> {
  const cost = Math.max(1, Math.floor(amount));
  const benefits = await resolveMemberBenefits(db, userId);
  if (benefits.aiCredits.remaining < cost) {
    return { ok: false, aiCredits: benefits.aiCredits };
  }

  let consumed = 0;
  for (let i = 0; i < cost; i += 1) {
    const { data: ok, error } = await db.rpc("consume_member_ai_credit", {
      p_user_id: userId,
      p_amount: 1,
    });
    if (error || !ok) {
      if (consumed > 0) {
        await refundMemberAiCredits(userId, consumed);
      }
      const latest = await resolveMemberBenefits(db, userId);
      return { ok: false, aiCredits: latest.aiCredits };
    }
    consumed += 1;
  }

  return {
    ok: true,
    aiCredits: {
      ...benefits.aiCredits,
      used: benefits.aiCredits.used + cost,
      remaining: Math.max(0, benefits.aiCredits.remaining - cost),
    },
  };
}

/**
 * 上游 AI 模型调用失败时退回已扣减的额度。
 */
export async function refundMemberAiCredits(userId: string, amount = 1): Promise<void> {
  let left = Math.max(0, Math.floor(amount));
  if (!left) return;
  const admin = adminClient();
  const { data: grants } = await admin
    .from("member_ai_credit_grants")
    .select("id,used,expires_at")
    .eq("user_id", userId)
    .gt("used", 0)
    .order("created_at", { ascending: false });

  const nowMs = Date.now();
  for (const g of grants || []) {
    if (left <= 0) break;
    if (g.expires_at && new Date(g.expires_at).getTime() <= nowMs) continue;
    let currentUsed = Number(g.used || 0);
    for (let attempt = 0; attempt < 5 && left > 0 && currentUsed > 0; attempt += 1) {
      const dec = Math.min(currentUsed, left);
      const { data: updated } = await admin
        .from("member_ai_credit_grants")
        .update({ used: currentUsed - dec })
        .eq("id", g.id)
        .eq("used", currentUsed)
        .gte("used", dec)
        .select("id")
        .maybeSingle();
      if (updated) {
        left -= dec;
        break;
      }
      const { data: fresh } = await admin
        .from("member_ai_credit_grants")
        .select("used")
        .eq("id", g.id)
        .maybeSingle();
      currentUsed = Number(fresh?.used || 0);
    }
  }
}
