/**
 * 安全提醒开关 → 风险类别过滤
 *
 * 5 个开关来自安全中心（browsing_preferences）。每个开关只控制自己对应的类别，
 * 未列出的类别（诈骗、钓鱼、危险附件、站外交易、冒充官方、凭证泄露、账号异常、
 * 垃圾推广、未成年人保护）属于核心防护，始终提示，不能通过开关关闭。
 *
 * - external_contact_notice → 站外联系方式、境外平台提及/引导
 * - privacy_notice          → 隐私信息泄露、索要证件/验证码等敏感凭证
 * - harassment_filter       → 辱骂骚扰、威胁勒索
 * - enhanced_privacy        → 轻提醒（L1）提升为中风险（L2）并提前弹窗，分享卡片隐藏摘要
 * - link_protection         → 打开站外链接前的外链提示页（由客户端与 /link-warning 读取）
 */

import type { RiskSignal, SafetyPrefs } from "./types";
import { SAFETY_PREF_DEFAULTS } from "./types";

export const SAFETY_SWITCH_CATEGORIES: Readonly<Record<keyof SafetyPrefs, readonly string[]>> = {
  external_contact_notice: ["offsite_contact"],
  privacy_notice: ["privacy_leak", "credential_request"],
  link_protection: [],
  harassment_filter: ["harassment", "extortion"],
  enhanced_privacy: [],
};

export function normalizeSafetyPrefs(input?: Partial<SafetyPrefs> | null): SafetyPrefs {
  return {
    external_contact_notice: input?.external_contact_notice !== false,
    privacy_notice: input?.privacy_notice !== false,
    link_protection: input?.link_protection !== false,
    harassment_filter: input?.harassment_filter !== false,
    enhanced_privacy: input?.enhanced_privacy === true,
  };
}

/** 类别是否对当前用户可见：映射到开关的按开关过滤，其余类别属于核心防护始终可见。 */
export function isRiskCategoryEnabled(category: string, prefs?: Partial<SafetyPrefs> | null): boolean {
  const normalized = normalizeSafetyPrefs(prefs);
  for (const [key, categories] of Object.entries(SAFETY_SWITCH_CATEGORIES) as Array<[keyof SafetyPrefs, readonly string[]]>) {
    if (categories.includes(category)) return normalized[key];
  }
  return true;
}

export function filterSignalsByPrefs(signals: RiskSignal[], prefs?: Partial<SafetyPrefs> | null): RiskSignal[] {
  const normalized = normalizeSafetyPrefs(prefs);
  return signals.filter((signal) => isRiskCategoryEnabled(signal.category, normalized));
}

export function isEnhancedPrivacy(prefs?: Partial<SafetyPrefs> | null): boolean {
  return normalizeSafetyPrefs(prefs).enhanced_privacy;
}

// Supabase 客户端的链式泛型很深，这里只约束用到的最小形态，避免 TS 深层类型实例化。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PrefReader = { from: (table: string) => any };

/** 读取用户的 5 个安全提醒开关；读取失败按默认值（全部开启提醒，加强隐私关闭）。 */
export async function loadSafetyPrefs(db: PrefReader, userId: string): Promise<SafetyPrefs> {
  try {
    const { data } = await db
      .from("browsing_preferences")
      .select("external_contact_notice,privacy_notice,link_protection,harassment_filter,enhanced_privacy")
      .eq("user_id", userId)
      .maybeSingle();
    return normalizeSafetyPrefs((data ?? {}) as Partial<SafetyPrefs>);
  } catch {
    return { ...SAFETY_PREF_DEFAULTS };
  }
}
