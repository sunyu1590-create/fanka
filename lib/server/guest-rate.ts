import { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { ApiError } from "./api";
import { clientIp } from "./client-ip";

/**
 * 游客（未登录用户）限流与配额。
 *
 * 登录用户不受这里的限制，只有未登录请求才计数。
 * 计数键严格以 `clientIp(req)` 为主键，防止伪造或轮换 User-Agent / Accept-Language / viewport 头绕过限流。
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

const MAX_ENTRIES = 20_000;
const PRUNE_INTERVAL_MS = 30_000;

type Entry = { at: number; count: number; lockedUntil?: number };

const holder = globalThis as unknown as {
  __heikaGuestRate?: Map<string, Entry>;
  __heikaGuestRatePrunedAt?: number;
  __heikaLoginFail?: Map<string, Entry>;
  __heikaLoginFailPrunedAt?: number;
};
if (!holder.__heikaGuestRate) holder.__heikaGuestRate = new Map();
if (!holder.__heikaLoginFail) holder.__heikaLoginFail = new Map();

/** 设备指纹摘要（保留供非限流诊断用途；不再拼入限流/锁定键，防止轮换请求头绕过）。 */
export function guestFingerprint(req: NextRequest): string {
  const ua = req.headers.get("user-agent") || "";
  const lang = req.headers.get("accept-language") || "";
  const width = req.headers.get("sec-ch-viewport-width") || req.headers.get("x-viewport-width") || "";
  return createHash("sha256").update(`${ua}|${lang}|${width}`).digest("base64url").slice(0, 16);
}

/** 游客计数键：严格按客户端真实 IP 聚合，避免轮换 UA/语言/视口绕过限制。 */
export function guestKey(req: NextRequest): string {
  return clientIp(req) || "noip";
}

function pruneMap(
  map: Map<string, Entry>,
  now: number,
  windowMs: number,
  lastPruneKey: "__heikaGuestRatePrunedAt" | "__heikaLoginFailPrunedAt",
) {
  const lastPruned = holder[lastPruneKey] ?? 0;
  if (now - lastPruned >= PRUNE_INTERVAL_MS || map.size >= MAX_ENTRIES) {
    holder[lastPruneKey] = now;
    for (const [key, entry] of map) {
      if (now - entry.at >= windowMs && !(entry.lockedUntil && entry.lockedUntil > now)) {
        map.delete(key);
      }
    }
  }
  if (map.size >= MAX_ENTRIES) {
    // 优先按最旧顺序驱逐未处于锁定期的条目，严禁整表 clear() 导致锁定状态被重置。
    for (const [key, entry] of map) {
      if (map.size < MAX_ENTRIES) break;
      if (!(entry.lockedUntil && entry.lockedUntil > now)) {
        map.delete(key);
      }
    }
    while (map.size >= MAX_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
}

function bumpRate(
  map: Map<string, Entry>,
  key: string,
  limit: number,
  windowMs: number,
  message: string,
  code: string,
  limitType: string,
  lastPruneKey: "__heikaGuestRatePrunedAt" | "__heikaLoginFailPrunedAt",
): void {
  const now = Date.now();
  pruneMap(map, now, Math.max(windowMs, 60_000), lastPruneKey);
  let entry = map.get(key);
  if (!entry || now - entry.at >= windowMs) {
    entry = { at: now, count: 0 };
    map.delete(key);
    map.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > limit) {
    const retryAfterSeconds = Math.ceil(windowMs / 1000);
    throw new ApiError(429, message, {
      code,
      details: { limitType, retryAfterSeconds },
      headers: { "Retry-After": String(retryAfterSeconds) },
    });
  }
}

/** 通用按 IP 滑动窗口限流（与游客限流共享有界 Map 与惰性清理）。 */
export function enforceCustomRate(
  req: NextRequest,
  bucket: string,
  limit: number,
  windowMs: number,
  message = "请求过于频繁，请稍后再试",
): void {
  const ip = guestKey(req);
  bumpRate(
    holder.__heikaGuestRate!,
    `custom:${bucket}:${ip}`,
    limit,
    windowMs,
    message,
    "rate_limit_exceeded",
    bucket,
    "__heikaGuestRatePrunedAt",
  );
}

/** 命中即抛 429；未命中则计数。 */
export function enforceGuestRate(req: NextRequest, bucket: GuestBucket): void {
  const rule = GUEST_RULES[bucket];
  bumpRate(
    holder.__heikaGuestRate!,
    `${bucket}:${guestKey(req)}`,
    rule.limit,
    rule.windowMs,
    rule.message,
    "guest_rate_limited",
    "guest_" + bucket,
    "__heikaGuestRatePrunedAt",
  );
}

/** 游客总请求量（所有游客接口都调用一次）。 */
export function enforceGuestTotal(req: NextRequest): void {
  enforceGuestRate(req, "total");
}

function loginFailKeys(req: NextRequest, identifier?: string): string[] {
  const ipKey = `ip:${clientIp(req) || "noip"}`;
  const normalized = typeof identifier === "string" ? identifier.trim().toLowerCase().slice(0, 254) : "";
  return normalized ? [ipKey, `id:${normalized}`] : [ipKey];
}

/** 登录失败计数：严格按 IP 聚合（可选附加归一化账号标识），超过阈值即锁定。 */
export function recordLoginFailure(req: NextRequest, identifier?: string): void {
  const map = holder.__heikaLoginFail!;
  const now = Date.now();
  pruneMap(map, now, LOGIN_FAIL_WINDOW_MS, "__heikaLoginFailPrunedAt");
  let locked = false;
  for (const key of loginFailKeys(req, identifier)) {
    let entry = map.get(key);
    if (!entry || now - entry.at >= LOGIN_FAIL_WINDOW_MS) {
      entry = { at: now, count: 0 };
      map.delete(key);
      map.set(key, entry);
    }
    entry.count += 1;
    if (entry.count >= LOGIN_FAIL_LIMIT) {
      entry.lockedUntil = now + LOGIN_LOCK_MS;
      locked = true;
    }
  }
  if (locked) {
    throw new ApiError(429, `尝试次数过多，请 ${Math.round(LOGIN_LOCK_MS / 60_000)} 分钟后再试`, {
      code: "login_locked",
      details: { limitType: "login_attempt", retryAfterSeconds: Math.round(LOGIN_LOCK_MS / 1000) },
      headers: { "Retry-After": String(Math.round(LOGIN_LOCK_MS / 1000)) },
    });
  }
}

/** 登录成功清零。 */
export function clearLoginFailures(req: NextRequest, identifier?: string): void {
  const map = holder.__heikaLoginFail!;
  for (const key of loginFailKeys(req, identifier)) {
    map.delete(key);
  }
}

/** 登录前检查是否处于锁定期。 */
export function assertLoginNotLocked(req: NextRequest, identifier?: string): void {
  const map = holder.__heikaLoginFail!;
  const now = Date.now();
  for (const key of loginFailKeys(req, identifier)) {
    const entry = map.get(key);
    if (entry?.lockedUntil && entry.lockedUntil > now) {
      throw new ApiError(429, `尝试次数过多，请 ${Math.ceil((entry.lockedUntil - now) / 60_000)} 分钟后再试`, {
        code: "login_locked",
        details: { limitType: "login_attempt", retryAfterSeconds: Math.ceil((entry.lockedUntil - now) / 1000) },
        headers: { "Retry-After": String(Math.ceil((entry.lockedUntil - now) / 1000)) },
      });
    }
  }
}
