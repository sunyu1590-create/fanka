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
