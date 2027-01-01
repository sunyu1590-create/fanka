export type MembershipTier = "free" | "plus" | "pro";

/**
 * 过渡期前端临时停用开关：仅锁定网页端交互（弹窗提示 + 按钮置灰锁死），后端接口保持不变。
 * 新日报 APP 接入完成后，将此常量改回 false 即可恢复全部前端入口。
 */
export const MEMBERSHIP_SERVICE_PAUSED = false;
/** 支付宝网页直付独立开放开关（优先于过渡期旧渠道暂停提示）。 */
export const ALIPAY_CHECKOUT_ENABLED = true;
export const MEMBERSHIP_PAUSE_TITLE = "部分会员入口暂停开放";
export const MEMBERSHIP_PAUSE_MESSAGE =
  "支付宝官方直付、激活码兑换、认证码兑换与学生专享活动均已开放。";
export const MEMBERSHIP_PAUSE_SHORT = "会员中心各项功能已全面开放";

export const MEMBERSHIP_PLANS = [
  { id: "free", name: "Free", dailyFlips: 5, previewPrice: "免费" },
  { id: "plus", name: "Plus", dailyFlips: 9, previewPrice: "¥12", note: "每月预览价" },
  { id: "pro", name: "Pro", dailyFlips: 13, previewPrice: "¥16", note: "每月预览价" },
] as const;

/** Base allowance only. Existing bonuses must continue to be added by their existing logic. */
export function baseDailyFlipAllowance(tier: MembershipTier): number {
  return MEMBERSHIP_PLANS.find((plan) => plan.id === tier)?.dailyFlips ?? MEMBERSHIP_PLANS[0].dailyFlips;
}
