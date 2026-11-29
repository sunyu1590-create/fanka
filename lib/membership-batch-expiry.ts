/**
 * 卡密批次兑换截止时间的时区显式处理。
 *
 * 背景：datetime-local 表单值是「本地墙钟时间」（无时区），直接
 * new Date(str).toISOString() 依赖运行环境的隐式时区解释，曾在生产造成
 * 批次创建后几分钟即过期。这里把「本地解释 → 带偏移 ISO」显式化，便于测试与审阅。
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** 计算某天数后的本地截止时间（固定 23:59），返回 datetime-local 值。 */
export function quickExpiryInputValue(now: Date, days: number): string {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59, 0, 0);
  return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
}

/** 表单默认截止时间：今天 +30 天 23:59（本地时区）。 */
export function defaultBatchExpiryInputValue(now: Date): string {
  return quickExpiryInputValue(now, 30);
}

/** 常用快捷天数。 */
export const QUICK_EXPIRY_DAYS = [7, 30, 90] as const;

/**
 * 把 datetime-local 值按本地时区显式解释为「带本地偏移」的 ISO 字符串，
 * 例如 2026-11-14T14:32:00+08:00。不依赖 toISOString() 的 UTC 隐式转换。
 * 非法输入返回 null。
 */
export function localInputToISO(localValue: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localValue.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(date.getTime())) return null;
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** 校验：本地截止时间必须晚于当前时刻。 */
export function isFutureExpiry(localValue: string, now: Date): boolean {
  const iso = localInputToISO(localValue);
  if (!iso) return false;
  return Date.parse(iso) > now.getTime();
}
