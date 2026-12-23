import { randomBytes } from "node:crypto";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, dbError } from "@/lib/server/api";

export const WELFARE_SETTINGS_KEY = "welfare_center_config";

export type WelfareConfig = {
  /** 新人注册送 Pro 会员 */
  newbieProEnabled: boolean;
  newbieProDays: number;
  /** 应用中心每周签到豁免黑卡币额度（签到一次直接领满本周额度） */
  weeklyCheckinEnabled: boolean;
  weeklyCheckinCoins: number;
  /** 连续周签里程碑（例如连续 4 周额外送黑卡币 + Pro 体验天） */
  streakMilestoneEnabled: boolean;
  streakMilestoneWeeks: number;
  streakMilestoneCoins: number;
  streakMilestoneProDays: number;
  /** 邀请好友双赢礼 */
  inviteRewardEnabled: boolean;
  inviteRewardCoins: number;
  inviteRewardProDays: number;
  inviteRewardMaxCount: number;
  /** 周末 / 节假日限时双倍签到黑卡币 */
  doubleEventEnabled: boolean;
  doubleEventLabel: string;
};

export function defaultWelfareConfig(): WelfareConfig {
  return {
    newbieProEnabled: true,
    newbieProDays: 7,
    weeklyCheckinEnabled: true,
    weeklyCheckinCoins: 200,
    streakMilestoneEnabled: true,
    streakMilestoneWeeks: 4,
    streakMilestoneCoins: 100,
    streakMilestoneProDays: 3,
    inviteRewardEnabled: true,
    inviteRewardCoins: 50,
    inviteRewardProDays: 3,
    inviteRewardMaxCount: 20,
    doubleEventEnabled: false,
    doubleEventLabel: "周末 / 节假日限时双倍",
  };
}

export function normalizeWelfareConfig(raw: unknown): WelfareConfig {
  const def = defaultWelfareConfig();
  if (!raw || typeof raw !== "object") return def;
  const o = raw as Record<string, unknown>;
  const clampInt = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
  };
  return {
    newbieProEnabled: o.newbieProEnabled === undefined ? def.newbieProEnabled : Boolean(o.newbieProEnabled),
    newbieProDays: clampInt(o.newbieProDays, def.newbieProDays, 0, 365),
    weeklyCheckinEnabled: o.weeklyCheckinEnabled === undefined ? def.weeklyCheckinEnabled : Boolean(o.weeklyCheckinEnabled),
    weeklyCheckinCoins: clampInt(o.weeklyCheckinCoins, def.weeklyCheckinCoins, 0, 100000),
    streakMilestoneEnabled: o.streakMilestoneEnabled === undefined ? def.streakMilestoneEnabled : Boolean(o.streakMilestoneEnabled),
    streakMilestoneWeeks: clampInt(o.streakMilestoneWeeks, def.streakMilestoneWeeks, 2, 52),
    streakMilestoneCoins: clampInt(o.streakMilestoneCoins, def.streakMilestoneCoins, 0, 50000),
    streakMilestoneProDays: clampInt(o.streakMilestoneProDays, def.streakMilestoneProDays, 0, 90),
    inviteRewardEnabled: o.inviteRewardEnabled === undefined ? def.inviteRewardEnabled : Boolean(o.inviteRewardEnabled),
    inviteRewardCoins: clampInt(o.inviteRewardCoins, def.inviteRewardCoins, 0, 50000),
    inviteRewardProDays: clampInt(o.inviteRewardProDays, def.inviteRewardProDays, 0, 90),
    inviteRewardMaxCount: clampInt(o.inviteRewardMaxCount, def.inviteRewardMaxCount, 1, 500),
    doubleEventEnabled: o.doubleEventEnabled === undefined ? def.doubleEventEnabled : Boolean(o.doubleEventEnabled),
    doubleEventLabel: String(o.doubleEventLabel || def.doubleEventLabel).trim().slice(0, 40) || def.doubleEventLabel,
  };
}

export async function getWelfareConfig(): Promise<WelfareConfig> {
  const admin = adminClient();
  const { data } = await admin
    .from("app_platform_settings")
    .select("value")
    .eq("key", WELFARE_SETTINGS_KEY)
    .maybeSingle();
  return normalizeWelfareConfig(data?.value);
}

/** 计算北京时间 (UTC+8) 的 ISO 周编号，例如 2026-W52 */
export function getBjIsoWeekKey(now = new Date()): string {
  const bj = new Date(now.getTime() + 8 * 3600 * 1000);
  const d = new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function isBjWeekend(now = new Date()): boolean {
  const bj = new Date(now.getTime() + 8 * 3600 * 1000);
  const day = bj.getUTCDay();
  return day === 0 || day === 6;
}

/** 计算前 N 周的 ISO 周编号列表（用于连续周签统计） */
export function getRecentBjWeekKeys(count: number, now = new Date()): string[] {
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    keys.push(getBjIsoWeekKey(new Date(now.getTime() - i * 7 * 86400 * 1000)));
  }
  return keys;
}

/** 发放 Pro 会员天数：优先走数据库原子 RPC，保护永久会员（Pro/Plus）及有效 Plus 不被降级覆盖 */
export async function grantProDays(userId: string, days: number): Promise<string | null> {
  const safeDays = Math.floor(days);
  if (!Number.isFinite(safeDays) || safeDays <= 0) return null;
  const admin = adminClient();

  const rpcRes = await admin.rpc("grant_pro_days_safe", {
    p_user_id: userId,
    p_days: safeDays,
  });
  if (!rpcRes.error) {
    return typeof rpcRes.data === "string" ? rpcRes.data : null;
  }
  // 仅在旧库尚未执行新迁移（42883 undefined_function）时启用兼容路径，其余错误直接抛出
  if (rpcRes.error.code !== "42883") {
    dbError(rpcRes.error);
  }

  const [profileRes, membershipRes] = await Promise.all([
    admin.from("profiles").select("membership_tier").eq("id", userId).maybeSingle(),
    admin
      .from("user_memberships")
      .select("tier,starts_at,expires_at,is_permanent,source")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  dbError(profileRes.error);
  dbError(membershipRes.error);

  const mRow = membershipRes.data as {
    tier?: string | null;
    starts_at?: string | null;
    expires_at?: string | null;
    is_permanent?: boolean | null;
    source?: string | null;
  } | null;

  const nowMs = Date.now();
  const currentExpiresMs = mRow?.expires_at ? Date.parse(mRow.expires_at) : NaN;
  // 任何档位的永久会员，或仍处于有效期内的 Plus 会员均禁止覆盖降级
  if (mRow?.is_permanent) {
    return mRow.expires_at || null;
  }
  if (mRow?.tier === "pro" && !mRow.expires_at) {
    return null;
  }
  if (mRow?.tier === "plus" && (!mRow.expires_at || (Number.isFinite(currentExpiresMs) && currentExpiresMs > nowMs))) {
    return mRow.expires_at || null;
  }

  const nowIso = new Date(nowMs).toISOString();
  const isActivePro =
    mRow?.tier === "pro" && Number.isFinite(currentExpiresMs) && currentExpiresMs > nowMs;
  const baseMs = isActivePro ? currentExpiresMs : nowMs;
  const finalUntil = new Date(baseMs + safeDays * 86400 * 1000).toISOString();

  const safeSource =
    mRow?.source && ["legacy", "admin", "redeem", "afdian"].includes(mRow.source)
      ? mRow.source
      : "redeem";

  const { error: upsertErr } = await admin.from("user_memberships").upsert(
    {
      user_id: userId,
      tier: "pro",
      starts_at: isActivePro && mRow?.starts_at ? mRow.starts_at : nowIso,
      expires_at: finalUntil,
      is_permanent: false,
      source: safeSource,
      updated_at: nowIso,
    },
    { onConflict: "user_id" },
  );
  dbError(upsertErr);

  const { error: updErr } = await admin
    .from("profiles")
    .update({ membership_tier: "pro" })
    .eq("id", userId);
  dbError(updErr);

  return finalUntil;
}

/** 向用户赠送黑卡币池 (gift_points) 原子入账并记录 store_ledger 流水 */
export async function grantGiftCoins(params: {
  userId: string;
  coins: number;
  kind: string;
  refType: string;
  refId: string;
  idempotencyKey: string;
  note: string;
}): Promise<number> {
  const delta = Math.floor(params.coins);
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  const admin = adminClient();
  const { data, error } = await admin.rpc("store_wallet_apply", {
    p_user: params.userId,
    p_bucket: "gift",
    p_delta: delta,
    p_kind: params.kind,
    p_ref_type: params.refType,
    p_ref_id: params.refId,
    p_idem: params.idempotencyKey,
    p_note: params.note,
    p_actor: null,
  });
  dbError(error);
  return Number(data ?? 0);
}

/** 新人注册成功后自动发放配置天数的 Pro 会员（幂等防重） */
export async function grantNewbieProOnSignup(userId: string): Promise<{ granted: boolean; days: number; until: string | null }> {
  try {
    const cfg = await getWelfareConfig();
    if (!cfg.newbieProEnabled || cfg.newbieProDays <= 0) {
      return { granted: false, days: 0, until: null };
    }
    const admin = adminClient();
    const { error: claimErr } = await admin.from("welfare_claims").insert({
      user_id: userId,
      claim_type: "newbie_pro",
      period_key: "once",
      reward_coins: 0,
      reward_pro_days: cfg.newbieProDays,
      meta: { source: "signup_auto" },
    });
    if (claimErr) {
      // 23505 = 已发过，直接跳过
      return { granted: false, days: 0, until: null };
    }
    const until = await grantProDays(userId, cfg.newbieProDays);
    return { granted: true, days: cfg.newbieProDays, until };
  } catch {
    // 不阻断注册主流程
    return { granted: false, days: 0, until: null };
  }
}

const REFERRAL_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateHighEntropyReferralCode(): string {
  const bytes = randomBytes(8);
  let suffix = "";
  for (let i = 0; i < 8; i += 1) {
    suffix += REFERRAL_ALPHABET[bytes[i] % REFERRAL_ALPHABET.length];
  }
  return `HK${suffix}`;
}

/** 确保用户拥有高熵唯一 10 位邀请码（形如 HKXXXXXXXX，禁止回退暴露 UUID） */
export async function ensureReferralCode(userId: string): Promise<string> {
  const admin = adminClient();
  const { data } = await admin
    .from("profiles")
    .select("referral_code")
    .eq("id", userId)
    .maybeSingle();
  const existing = (data as { referral_code?: string | null } | null)?.referral_code;
  if (existing) return existing;

  for (let i = 0; i < 8; i += 1) {
    const code = generateHighEntropyReferralCode();
    const { error } = await admin
      .from("profiles")
      .update({ referral_code: code })
      .eq("id", userId)
      .is("referral_code", null);
    if (!error) {
      const { data: verifyRow } = await admin
        .from("profiles")
        .select("referral_code")
        .eq("id", userId)
        .maybeSingle();
      const confirmed = (verifyRow as { referral_code?: string | null } | null)?.referral_code;
      if (confirmed) return confirmed;
    }
  }
  throw new ApiError(503, "邀请码生成繁忙，请稍后重试");
}
