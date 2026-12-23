import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { ApiError } from "./api";
import { clientIp } from "./client-ip";

/**
 * 游客（未登录用户）限流与配额。
 *
 * 登录用户不受这里的限制，只有未登录请求才计数。
 * 计数键为「IP + 设备指纹摘要」：既挡住同 IP 下的批量脚本，也不误伤同一办公室
 * 里的多台设备（指纹不同）。
 */

export type GuestBucket = "detail" | "feed" | "search" | "flip" | "apps" | "total";

type Rule = { limit: number; windowMs: number; message: string };

/** 游客限流阈值（收紧后的口径：一小时窗口）。 */
export const GUEST_RULES: Record<GuestBucket, Rule> = {
  /** 内容详情 / 揭示类请求 */
  detail: { limit: 60, windowMs: 60 * 60_000, message: "看得有点多了，休息一下再来" },
  /** 探索页分页 */
  feed: { limit: 15, windowMs: 60 * 60_000, message: "浏览速度有点快，休息一下" },
  /** 搜索 */
  search: { limit: 6, windowMs: 60 * 60_000, message: "搜索太频繁，稍后再试" },
  /** 翻卡揭示 */
  flip: { limit: 20, windowMs: 60 * 60_000, message: "翻卡次数有点多，稍后再试" },
  /** 应用中心列表与详情 */
  apps: { limit: 30, windowMs: 60 * 60_000, message: "应用中心浏览有点频繁，登录后可畅享全部应用" },
  /** 游客总请求量 */
  total: { limit: 200, windowMs: 60 * 60_000, message: "操作太频繁，请稍后再试" },
};

/** 登录防撞库：10 分钟内失败 10 次即锁定 15 分钟。 */
export const LOGIN_FAIL_LIMIT = 10;
export const LOGIN_FAIL_WINDOW_MS = 10 * 60_000;
export const LOGIN_LOCK_MS = 15 * 60_000;

type Entry = { at: number; count: number; lockedUntil?: number };

const holder = globalThis as unknown as {
  __heikaGuestRate?: Map<string, Entry>;
  __heikaLoginFail?: Map<string, Entry>;
};
if (!holder.__heikaGuestRate) holder.__heikaGuestRate = new Map();
if (!holder.__heikaLoginFail) holder.__heikaLoginFail = new Map();

/** 设备指纹：UA + 语言 + 屏幕宽度的摘要，不含任何可识别信息。 */
export function guestFingerprint(req: NextRequest): string {
  const ua = req.headers.get("user-agent") || "";
  const lang = req.headers.get("accept-language") || "";
  const width = req.headers.get("sec-ch-viewport-width") || req.headers.get("x-viewport-width") || "";
  return createHash("sha256").update(`${ua}|${lang}|${width}`).digest("base64url").slice(0, 16);
}

/** 游客计数键：IP + 指纹摘要。取不到 IP 时退化为仅指纹。 */
export function guestKey(req: NextRequest): string {
  const ip = clientIp(req) || "noip";
  return `${ip}:${guestFingerprint(req)}`;
}

function prune(map: Map<string, Entry>, now: number, windowMs: number) {
  for (const [key, entry] of map) {
    if (now - entry.at >= windowMs && !(entry.lockedUntil && entry.lockedUntil > now)) map.delete(key);
  }
  if (map.size > 50_000) map.clear();
}

/** 命中即抛 429；未命中则计数。 */
export function enforceGuestRate(req: NextRequest, bucket: GuestBucket): void {
  const rule = GUEST_RULES[bucket];
  const map = holder.__heikaGuestRate!;
  const now = Date.now();
  prune(map, now, Math.max(rule.windowMs, 60_000));
  const key = `${bucket}:${guestKey(req)}`;
  let entry = map.get(key);
  if (!entry || now - entry.at >= rule.windowMs) {
    entry = { at: now, count: 0 };
    map.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > rule.limit) {
    throw new ApiError(429, rule.message, {
      code: "guest_rate_limited",
      details: { limitType: "guest_" + bucket, retryAfterSeconds: Math.ceil(rule.windowMs / 1000) },
      headers: { "Retry-After": String(Math.ceil(rule.windowMs / 1000)) },
    });
  }
}

/** 游客总请求量（所有游客接口都调用一次）。 */
export function enforceGuestTotal(req: NextRequest): void {
  enforceGuestRate(req, "total");
}

/** 登录失败计数：超过阈值即锁定。 */
export function recordLoginFailure(req: NextRequest): void {
  const map = holder.__heikaLoginFail!;
  const now = Date.now();
  prune(map, now, LOGIN_FAIL_WINDOW_MS);
  const key = guestKey(req);
  let entry = map.get(key);
  if (!entry || now - entry.at >= LOGIN_FAIL_WINDOW_MS) {
    entry = { at: now, count: 0 };
    map.set(key, entry);
  }
  entry.count += 1;
  if (entry.count >= LOGIN_FAIL_LIMIT) {
    entry.lockedUntil = now + LOGIN_LOCK_MS;
    throw new ApiError(429, `尝试次数过多，请 ${Math.round(LOGIN_LOCK_MS / 60_000)} 分钟后再试`, {
      code: "login_locked",
      details: { limitType: "login_attempt", retryAfterSeconds: Math.round(LOGIN_LOCK_MS / 1000) },
      headers: { "Retry-After": String(Math.round(LOGIN_LOCK_MS / 1000)) },
    });
  }
}

/** 登录成功清零。 */
export function clearLoginFailures(req: NextRequest): void {
  holder.__heikaLoginFail!.delete(guestKey(req));
}

/** 登录前检查是否处于锁定期。 */
export function assertLoginNotLocked(req: NextRequest): void {
  const entry = holder.__heikaLoginFail!.get(guestKey(req));
  if (entry?.lockedUntil && entry.lockedUntil > Date.now()) {
    throw new ApiError(429, `尝试次数过多，请 ${Math.ceil((entry.lockedUntil - Date.now()) / 60_000)} 分钟后再试`, {
      code: "login_locked",
      details: { limitType: "login_attempt", retryAfterSeconds: Math.ceil((entry.lockedUntil - Date.now()) / 1000) },
      headers: { "Retry-After": String(Math.ceil((entry.lockedUntil - Date.now()) / 1000)) },
    });
  }
}
