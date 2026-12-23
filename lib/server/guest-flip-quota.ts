import { NextRequest } from "next/server";
import { ApiError } from "./api";
import { adminClient } from "./admin-client";
import { guestKey } from "./guest-rate";

/**
 * 游客每日翻卡配额（服务端强制）。
 *
 * 前端也会记一次，但本地记录可以被清缓存绕过；这里按「IP + 设备指纹 + 日期」
 * 在数据库里记账，翻到额度上限时服务端直接拒绝，游客无法靠清缓存继续白嫖。
 */

export const guestDailyFlipQuota = {
  /** 每日可翻开的卡片数 */
  flips: 5,
  /** 探索页可见卡片数 */
  exploreCards: 8,
};

export const guestAccessLimits = {
  /** 应用中心每日免费获取次数 */
  appAcquires: 2,
  /** 应用中心游客列表可见条数 */
  appList: 8,
  /** 视频流游客可连续试看条数 */
  videoFeed: 5,
  /** 个人主页游客可见作品数 */
  profilePosts: 6,
  /** 作品/应用评论区游客可见条数 */
  comments: 3,
  /** 搜索结果游客可见条数 */
  search: 5,
};

/** 读取游客今日已获取应用次数（复用 guest_flip_usage 表，key 加 app: 前缀）。 */
export async function guestAppAcquireUsage(req: NextRequest): Promise<number> {
  const key = `app:${guestKey(req)}`;
  const db = adminClient();
  const { data, error } = await db
    .from("guest_flip_usage")
    .select("used")
    .eq("guest_key", key)
    .eq("local_date", guestLocalDate())
    .maybeSingle();
  if (error) return 0;
  return Number((data as { used?: number } | null)?.used || 0);
}

/** 占用一次游客应用获取额度（每日 2 次，网页端与 APP 端共用服务端记账）。 */
export async function enforceGuestAppAcquireQuota(req: NextRequest): Promise<{ used: number; remaining: number; limit: number }> {
  const key = `app:${guestKey(req)}`;
  const date = guestLocalDate();
  const limit = guestAccessLimits.appAcquires;
  const db = adminClient();
  const { data, error } = await db
    .from("guest_flip_usage")
    .select("used")
    .eq("guest_key", key)
    .eq("local_date", date)
    .maybeSingle();
  if (error) {
    return { used: 0, remaining: limit, limit };
  }
  const used = Number((data as { used?: number } | null)?.used || 0);
  if (used >= limit) {
    throw new ApiError(429, `游客今日免费获取应用次数已用完（${limit}/${limit}），登录后可无限获取`, {
      code: "guest_app_quota",
      details: { limitType: "guest_app_daily", used, limit },
    });
  }
  const nextUsed = used + 1;
  await db
    .from("guest_flip_usage")
    .upsert({ guest_key: key, local_date: date, used: nextUsed, updated_at: new Date().toISOString() }, { onConflict: "guest_key,local_date" });
  return { used: nextUsed, remaining: Math.max(0, limit - nextUsed), limit };
}

/** 取服务器当前日期（按 UTC+8，与站内其它「今天」口径一致）。 */
export function guestLocalDate(now = Date.now()): string {
  return new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 读取游客今日已翻数量。 */
export async function guestFlipUsage(req: NextRequest): Promise<number> {
  const key = guestKey(req);
  const db = adminClient();
  const { data, error } = await db
    .from("guest_flip_usage")
    .select("used")
    .eq("guest_key", key)
    .eq("local_date", guestLocalDate())
    .maybeSingle();
  if (error) return 0;
  return Number((data as { used?: number } | null)?.used || 0);
}

/** 占用一次翻卡额度，超额直接拒绝。 */
export async function enforceGuestFlipQuota(req: NextRequest): Promise<void> {
  const key = guestKey(req);
  const date = guestLocalDate();
  const db = adminClient();
  const { data, error } = await db
    .from("guest_flip_usage")
    .select("used")
    .eq("guest_key", key)
    .eq("local_date", date)
    .maybeSingle();
  if (error) {
    // 数据库不可用时不阻断阅读：前端仍有本地额度兜底。
    return;
  }
  const used = Number((data as { used?: number } | null)?.used || 0);
  if (used >= guestDailyFlipQuota.flips) {
    throw new ApiError(429, `今天的 ${guestDailyFlipQuota.flips} 张卡片已经看完，登录后可以无限翻卡`, {
      code: "guest_flip_quota",
      details: { limitType: "guest_flip_daily", used, limit: guestDailyFlipQuota.flips },
    });
  }
  const { error: upsertError } = await db
    .from("guest_flip_usage")
    .upsert({ guest_key: key, local_date: date, used: used + 1, updated_at: new Date().toISOString() }, { onConflict: "guest_key,local_date" });
  if (upsertError) {
    // 记账失败不阻断本次翻卡，下一次再试。
    return;
  }
}
