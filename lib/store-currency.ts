/**
 * Currency conversion helpers for HEIKA Store.
 *
 * `points` is kept as the persisted field name for old clients and rows. The
 * user-facing unit is 黑卡币. All calculations use integer fen and integer
 * coins; no floating-point rounding is allowed to silently under-credit a
 * recharge.
 */

export class StoreCurrencyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreCurrencyError";
  }
}

export function parseYuanToCents(value: string | number): number {
  const raw = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    throw new StoreCurrencyError("金额最多保留两位小数");
  }
  const [yuan, fraction = ""] = raw.split(".");
  const cents = Number(yuan) * 100 + Number(fraction.padEnd(2, "0") || 0);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new StoreCurrencyError("请输入有效金额");
  }
  return cents;
}

export function pointsToYuanCents(points: number, pointsPerYuan: number): number {
  if (!Number.isSafeInteger(points) || points < 0 || !Number.isSafeInteger(pointsPerYuan) || pointsPerYuan <= 0) {
    throw new StoreCurrencyError("黑卡币金额无效");
  }
  const numerator = points * 100;
  if (!Number.isSafeInteger(numerator)) throw new StoreCurrencyError("金额超出可处理范围");
  const rate = pointsPerYuan;
  // Keep the old API’s fen representation for older configured rates while
  // using integer arithmetic; the new 1:1 contract is always exact.
  const whole = Math.floor(numerator / rate);
  const remainder = numerator % rate;
  const cents = whole + (remainder >= Math.ceil(rate / 2) ? 1 : 0);
  if (!Number.isSafeInteger(cents)) throw new StoreCurrencyError("金额超出可处理范围");
  return cents;
}

export function yuanCentsToPoints(cents: number, pointsPerYuan: number): number {
  if (!Number.isSafeInteger(cents) || cents <= 0 || !Number.isSafeInteger(pointsPerYuan) || pointsPerYuan <= 0) {
    throw new StoreCurrencyError("充值金额或兑换比例无效");
  }
  const numerator = cents * pointsPerYuan;
  if (!Number.isSafeInteger(numerator)) throw new StoreCurrencyError("充值金额超出可处理范围");
  if (numerator % 100 !== 0) {
    throw new StoreCurrencyError("该金额无法按当前规则兑换为整枚黑卡币，请调整充值金额");
  }
  return numerator / 100;
}
