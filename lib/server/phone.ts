import { ApiError } from "./api";

/**
 * 手机号规范化与脱敏。
 *
 * 数据库统一保存 E.164 形式（+8613800138000），展示时才脱敏成 138****8000。
 * 这里只接受中国大陆手机号（11 位，1 开头，第二位 3-9）。
 */
export function normalizePhone(raw: unknown): string {
  const compact = String(raw ?? "").replace(/[\s\-()]/g, "");
  const match = /^(?:\+?86)?(1[3-9]\d{9})$/.exec(compact);
  if (!match) throw new ApiError(400, "手机号格式不正确，请输入 11 位中国大陆手机号");
  return `+86${match[1]}`;
}

export function tryNormalizePhone(raw: unknown): string | null {
  try {
    return normalizePhone(raw);
  } catch {
    return null;
  }
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/^\+86/, "");
  if (digits.length !== 11) return phone;
  return `${digits.slice(0, 3)}****${digits.slice(7)}`;
}
