import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { adminClient } from "./admin-client";
import { ApiError, config as apiConfig } from "./api";
import { clientIp } from "./client-ip";

export type SessionMode = "daily" | "persistent";
export type ClientType = "app" | "web";

export type UserSessionRecord = {
  id: string;
  tokenHash: string;
  clientType: ClientType;
  clientLabel: string;
  deviceLabel: string;
  alias?: string | null;
  ip: string;
  sessionMode: SessionMode;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  revokedAt?: string | null;
};

type UserSessionsBlob = {
  sessions: UserSessionRecord[];
  revokedAllBefore?: string | null;
};

export type SecurityQuestionEntry = {
  question: string;
  salt: string;
  hash: string;
};

export type UserMfaConfig = {
  enabled: boolean;
  betaRiskAcceptedAt: string | null;
  recoveryConfirmedAt: string | null;
  methods: {
    email: boolean;
    totp: boolean;
    securityQuestions: boolean;
  };
  totpSecret: string | null;
  totpPendingSecret: string | null;
  lastTotpStep?: number | null;
  securityQuestions: SecurityQuestionEntry[];
  loginAlertEmail?: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  updatedAt: string;
};

export type MfaTicketPayload = {
  ticketId: string;
  userId: string;
  email: string;
  hasPendingSession: true;
  mode: SessionMode;
  sessionMode: SessionMode;
  clientType: ClientType;
  clientLabel: string;
  deviceLabel: string;
  ip: string;
  createdAt: string;
  expiresAt: string;
  failedAttempts: number;
};

export const PRESET_SECURITY_QUESTIONS = [
  "你第一台手机或电脑的品牌型号是什么？",
  "你最喜欢的一本书或电影叫什么名字？",
  "你出生或成长的城市是哪里？",
  "你印象最深刻的一位老师姓什么？",
  "你童年最好的朋友叫什么名字？",
  "你第一次独立旅行去的城市是哪里？",
] as const;

const SESSION_CACHE_TTL_MS = 15_000;
const SESSION_CACHE_MAX_ENTRIES = 2_000;
const MFA_MAX_FAILED_ATTEMPTS = 5;
export const MFA_LOCK_MS = 10 * 60 * 1000;
const sessionCacheHolder = globalThis as unknown as {
  __heikaSecSessionCache?: Map<string, { blob: UserSessionsBlob; at: number }>;
  __heikaMfaTicketLocks?: Map<string, Promise<unknown>>;
};
if (!sessionCacheHolder.__heikaSecSessionCache) {
  sessionCacheHolder.__heikaSecSessionCache = new Map();
}
if (!sessionCacheHolder.__heikaMfaTicketLocks) {
  sessionCacheHolder.__heikaMfaTicketLocks = new Map();
}

function setSessionCache(userId: string, blob: UserSessionsBlob, at = Date.now()) {
  const cache = sessionCacheHolder.__heikaSecSessionCache!;
  cache.delete(userId);
  cache.set(userId, { blob, at });
  if (cache.size > SESSION_CACHE_MAX_ENTRIES) {
    for (const [key, entry] of cache) {
      if (at - entry.at >= SESSION_CACHE_TTL_MS) cache.delete(key);
    }
    while (cache.size > SESSION_CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
}

async function withMfaTicketLock<T>(ticketId: string, fn: () => Promise<T>): Promise<T> {
  const locks = sessionCacheHolder.__heikaMfaTicketLocks!;
  const prev = locks.get(ticketId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate);
  locks.set(ticketId, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(ticketId) === chained) {
      locks.delete(ticketId);
    }
  }
}

export function hashAccessToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex").slice(0, 24);
}

/** 计算普通会话过期时间：东八区（UTC+8）当天 23:59:59.999；持久会话：30 天后。 */
export function computeSessionExpiresAt(mode: SessionMode, nowMs = Date.now()): string {
  if (mode === "persistent") {
    return new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  const offsetMs = 8 * 60 * 60 * 1000;
  const local = new Date(nowMs + offsetMs);
  const endOfDayUtcMs = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
    23,
    59,
    59,
    999,
  ) - offsetMs;
  return new Date(endOfDayUtcMs).toISOString();
}

export function parseClientInfo(req: NextRequest, explicitClientType?: unknown): {
  clientType: ClientType;
  clientLabel: string;
  deviceLabel: string;
  ip: string;
} {
  const ip = clientIp(req) || "未知 IP";
  const headerClient = (req.headers.get("x-heika-client") || "").toLowerCase();
  const ua = req.headers.get("user-agent") || "";
  const normalizedExplicit = typeof explicitClientType === "string" ? explicitClientType.trim().toLowerCase() : "";
  const isApp =
    normalizedExplicit === "web"
      ? false
      : normalizedExplicit === "app"
        ? true
        : headerClient.includes("android") ||
          headerClient.includes("ios") ||
          headerClient.includes("app") ||
          /HeikaAndroid|HeikaApp|okhttp/i.test(ua);

  const clientType: ClientType = isApp ? "app" : "web";
  const clientLabel = isApp ? "应用端" : "浏览器";

  let deviceLabel = clientLabel;
  if (isApp) {
    const model = (req.headers.get("x-heika-device") || "").trim().slice(0, 48);
    deviceLabel = model ? `Android · ${model}` : "黑卡 Android 应用端";
  } else {
    const browser = /Edg\//i.test(ua)
      ? "Edge"
      : /Chrome\//i.test(ua)
        ? "Chrome"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : /Firefox\//i.test(ua)
            ? "Firefox"
            : "浏览器";
    const os = /iPhone|iPad/i.test(ua)
      ? "iOS"
      : /Android/i.test(ua)
        ? "Android"
        : /Mac OS X/i.test(ua)
          ? "macOS"
          : /Windows/i.test(ua)
            ? "Windows"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Web";
    deviceLabel = `${browser} · ${os}`;
  }
  return { clientType, clientLabel, deviceLabel, ip };
}

function sessionsKey(userId: string) {
  return `user_sec_sessions:${userId}`;
}

function mfaKey(userId: string) {
  return `user_sec_mfa:${userId}`;
}

function ticketKey(ticketId: string) {
  return `user_sec_mfa_ticket:${ticketId}`;
}

export function invalidateSessionCache(userId: string) {
  sessionCacheHolder.__heikaSecSessionCache?.delete(userId);
}

async function readSessionsBlob(userId: string, useCache = true): Promise<UserSessionsBlob> {
  const cache = sessionCacheHolder.__heikaSecSessionCache!;
  const now = Date.now();
  if (useCache) {
    const hit = cache.get(userId);
    if (hit && now - hit.at < SESSION_CACHE_TTL_MS) return hit.blob;
  }
  try {
    const admin = adminClient();
    const { data } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", sessionsKey(userId))
      .maybeSingle();
    const val = (data?.value || {}) as Partial<UserSessionsBlob>;
    const blob: UserSessionsBlob = {
      sessions: Array.isArray(val.sessions) ? val.sessions : [],
      revokedAllBefore: typeof val.revokedAllBefore === "string" ? val.revokedAllBefore : null,
    };
    setSessionCache(userId, blob, now);
    return blob;
  } catch {
    return { sessions: [], revokedAllBefore: null };
  }
}

async function writeSessionsBlob(userId: string, blob: UserSessionsBlob): Promise<void> {
  const admin = adminClient();
  const now = Date.now();
  const minExpiresAt = now - 7 * 24 * 3600 * 1000;
  const fresh = blob.sessions.filter((s) => {
    const exp = Date.parse(s.expiresAt || "");
    return !Number.isFinite(exp) || exp > minExpiresAt;
  });
  const pruned = fresh.slice(0, 24);
  const evicted = fresh.slice(24);
  let maxRevokedMs = blob.revokedAllBefore ? Date.parse(blob.revokedAllBefore) : NaN;
  for (const s of evicted) {
    if (s.revokedAt) {
      const revokedMs = Date.parse(s.revokedAt);
      if (Number.isFinite(revokedMs) && (!Number.isFinite(maxRevokedMs) || revokedMs > maxRevokedMs)) {
        maxRevokedMs = revokedMs;
      }
    }
  }
  const nextBlob: UserSessionsBlob = {
    sessions: pruned,
    revokedAllBefore: Number.isFinite(maxRevokedMs) ? new Date(maxRevokedMs).toISOString() : null,
  };
  await admin.from("app_platform_settings").upsert({
    key: sessionsKey(userId),
    value: nextBlob,
    updated_at: new Date().toISOString(),
  });
  setSessionCache(userId, nextBlob, Date.now());
}

/** 登录成功后登记设备与 IP 会话。 */
export async function recordUserSession({
  userId,
  accessToken,
  req,
  sessionMode,
  explicitClientType,
}: {
  userId: string;
  accessToken: string;
  req: NextRequest;
  sessionMode?: unknown;
  explicitClientType?: unknown;
}): Promise<UserSessionRecord> {
  const info = parseClientInfo(req, explicitClientType);
  const mode: SessionMode =
    sessionMode === "persistent"
      ? "persistent"
      : sessionMode === "daily"
        ? "daily"
        : info.clientType === "app"
          ? "persistent"
          : "daily";
  const nowIso = new Date().toISOString();
  const expiresAt = computeSessionExpiresAt(mode);
  const tokenHash = hashAccessToken(accessToken);
  const record: UserSessionRecord = {
    id: crypto.randomUUID(),
    tokenHash,
    clientType: info.clientType,
    clientLabel: info.clientLabel,
    deviceLabel: info.deviceLabel,
    ip: info.ip,
    sessionMode: mode,
    createdAt: nowIso,
    lastActiveAt: nowIso,
    expiresAt,
    revokedAt: null,
  };
  try {
    const blob = await readSessionsBlob(userId, false);
    const filtered = blob.sessions.filter((s) => s.tokenHash !== tokenHash);
    await writeSessionsBlob(userId, {
      ...blob,
      sessions: [record, ...filtered],
    });
    await recordSecurityEvent(
      userId,
      "login",
      `${info.clientLabel}登录`,
      `${info.deviceLabel} · ${mode === "persistent" ? "持久会话" : "普通会话"}`,
      info.ip,
    );
  } catch {
    // 登记失败不阻塞主登录链路
  }
  return record;
}

function decodeJwtIatMs(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { iat?: number };
    return typeof payload.iat === "number" ? payload.iat * 1000 : null;
  } catch {
    return null;
  }
}

/** 服务端强校验：拦截已被踢出或已过期的普通会话。 */
export async function verifyActiveSession(userId: string, accessToken: string): Promise<void> {
  const blob = await readSessionsBlob(userId, true);
  if (!blob.sessions.length && !blob.revokedAllBefore) return;
  const tokenHash = hashAccessToken(accessToken);
  const matched = blob.sessions.find((s) => s.tokenHash === tokenHash);
  const now = Date.now();
  if (matched) {
    if (matched.revokedAt) {
      throw new ApiError(401, "当前设备登录已被移除，请重新登录");
    }
    const exp = Date.parse(matched.expiresAt);
    if (Number.isFinite(exp) && exp <= now) {
      throw new ApiError(401, matched.sessionMode === "daily" ? "普通会话已于次日过期，请重新登录" : "登录会话已过期，请重新登录");
    }
    return;
  }
  if (blob.revokedAllBefore) {
    const cutoff = Date.parse(blob.revokedAllBefore);
    const iat = decodeJwtIatMs(accessToken);
    if (Number.isFinite(cutoff) && iat !== null && Math.floor(iat / 1000) < Math.floor(cutoff / 1000)) {
      throw new ApiError(401, "当前设备登录已被其他设备下线，请重新登录");
    }
  }
}

export async function listUserSessions(userId: string, currentToken?: string, req?: NextRequest) {
  let blob = await readSessionsBlob(userId, false);
  const currentHash = currentToken ? hashAccessToken(currentToken) : "";
  const now = Date.now();

  // 若当前访问设备的会话尚未登记（如旧会话升级），自动补录一条当前设备记录
  if (currentToken && req && !blob.sessions.some((s) => s.tokenHash === currentHash)) {
    const rec = await recordUserSession({ userId, accessToken: currentToken, req });
    blob = { ...blob, sessions: [rec, ...blob.sessions] };
  }

  return blob.sessions
    .filter((s) => {
      if (s.revokedAt) return false;
      const exp = Date.parse(s.expiresAt);
      return !Number.isFinite(exp) || exp > now;
    })
    .map((s) => ({
      id: s.id,
      clientType: s.clientType,
      clientLabel: s.clientLabel,
      deviceLabel: s.deviceLabel,
      alias: s.alias || null,
      ip: s.ip,
      sessionMode: s.sessionMode,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      expiresAt: s.expiresAt,
      isCurrent: Boolean(currentHash && s.tokenHash === currentHash),
    }));
}

export async function revokeUserSession(userId: string, sessionId: string, currentToken?: string): Promise<boolean> {
  const blob = await readSessionsBlob(userId, false);
  const currentHash = currentToken ? hashAccessToken(currentToken) : "";
  let changed = false;
  const nowIso = new Date().toISOString();
  const next = blob.sessions.map((s) => {
    if (s.id === sessionId && s.tokenHash !== currentHash && !s.revokedAt) {
      changed = true;
      return { ...s, revokedAt: nowIso };
    }
    return s;
  });
  if (changed) {
    await writeSessionsBlob(userId, { ...blob, sessions: next });
  }
  return changed;
}

export async function revokeOtherUserSessions(userId: string, currentToken: string): Promise<number> {
  const blob = await readSessionsBlob(userId, false);
  const currentHash = hashAccessToken(currentToken);
  const nowIso = new Date().toISOString();
  let count = 0;
  const next = blob.sessions.map((s) => {
    if (s.tokenHash !== currentHash && !s.revokedAt) {
      count += 1;
      return { ...s, revokedAt: nowIso };
    }
    return s;
  });
  await writeSessionsBlob(userId, {
    sessions: next,
    revokedAllBefore: nowIso,
  });
  return count;
}

/** 改密或找回账号后吊销该用户的全部历史会话并清除进程内缓存。 */
export async function revokeAllUserSessions(userId: string): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const blob = await readSessionsBlob(userId, false);
  const next = blob.sessions.map((s) => (s.revokedAt ? s : { ...s, revokedAt: nowIso }));
  await writeSessionsBlob(userId, {
    sessions: next,
    revokedAllBefore: nowIso,
  });
  invalidateSessionCache(userId);
}

export async function renameUserSession(userId: string, sessionId: string, alias: string): Promise<boolean> {
  const blob = await readSessionsBlob(userId, false);
  const cleanAlias = alias.trim().slice(0, 32) || null;
  let changed = false;
  const next = blob.sessions.map((s) => {
    if (s.id === sessionId && !s.revokedAt) {
      changed = true;
      return { ...s, alias: cleanAlias };
    }
    return s;
  });
  if (changed) {
    await writeSessionsBlob(userId, { ...blob, sessions: next });
  }
  return changed;
}

export type SecurityEventRecord = {
  id: string;
  type: string;
  title: string;
  detail: string;
  ip: string;
  createdAt: string;
};

function eventsKey(userId: string) {
  return `user_sec_events:${userId}`;
}

export async function listSecurityEvents(userId: string): Promise<SecurityEventRecord[]> {
  try {
    const admin = adminClient();
    const { data } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", eventsKey(userId))
      .maybeSingle();
    const raw = (data?.value || {}) as { items?: SecurityEventRecord[] };
    return Array.isArray(raw.items) ? raw.items.slice(0, 20) : [];
  } catch {
    return [];
  }
}

export async function recordSecurityEvent(
  userId: string,
  type: string,
  title: string,
  detail: string,
  ip?: string,
): Promise<void> {
  try {
    const admin = adminClient();
    const existing = await listSecurityEvents(userId);
    const entry: SecurityEventRecord = {
      id: crypto.randomUUID(),
      type,
      title,
      detail: detail.slice(0, 120),
      ip: (ip || "").trim().slice(0, 64) || "—",
      createdAt: new Date().toISOString(),
    };
    await admin.from("app_platform_settings").upsert({
      key: eventsKey(userId),
      value: { items: [entry, ...existing].slice(0, 20) },
      updated_at: entry.createdAt,
    });
  } catch {
    // 日志写入失败不阻塞主安全操作
  }
}

/* ==================== RFC 6238 TOTP（纯 node:crypto） ==================== */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(accountLabel: string, secret: string): string {
  const issuer = "HEIKA";
  const label = encodeURIComponent(`${issuer}:${accountLabel || "account"}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpCode(secret: string, timeMs = Date.now(), stepSeconds = 30): string {
  const key = base32Decode(secret);
  const counter = Math.floor(timeMs / 1000 / stepSeconds);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

/**
 * 校验 TOTP 动态码并返回命中的 30s 时间步长，拒绝小于等于 `lastUsedStep` 的重放码。
 */
export function matchTotpStep(
  secret: string,
  code: string,
  timeMs = Date.now(),
  lastUsedStep?: number | null,
): number | null {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean) || !secret) return null;
  const baseCounter = Math.floor(timeMs / 1000 / 30);
  let matchedStep: number | null = null;
  for (const drift of [-1, 0, 1]) {
    const step = baseCounter + drift;
    const expected = generateTotpCode(secret, step * 30_000);
    const a = Buffer.from(clean);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      matchedStep = step;
    }
  }
  if (matchedStep === null) return null;
  if (typeof lastUsedStep === "number" && matchedStep <= lastUsedStep) return null;
  return matchedStep;
}

export function verifyTotpCode(secret: string, code: string, timeMs = Date.now()): boolean {
  return matchTotpStep(secret, code, timeMs) !== null;
}

/* ==================== 密保问题加盐哈希（2 道题） ==================== */

function normalizeAnswer(answer: string): string {
  return answer.trim().replace(/\s+/g, " ").toLowerCase();
}

export function hashSecurityAnswer(answer: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const normalized = normalizeAnswer(answer);
  const hash = crypto.scryptSync(normalized, actualSalt, 32).toString("hex");
  return { salt: actualSalt, hash };
}

export function verifySecurityAnswer(answer: string, entry: SecurityQuestionEntry): boolean {
  const { hash } = hashSecurityAnswer(answer, entry.salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(entry.hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ==================== 二级验证（Beta）配置与登录票据 ==================== */

export function defaultMfaConfig(): UserMfaConfig {
  return {
    enabled: false,
    betaRiskAcceptedAt: null,
    recoveryConfirmedAt: null,
    methods: {
      email: true,
      totp: false,
      securityQuestions: false,
    },
    totpSecret: null,
    totpPendingSecret: null,
    lastTotpStep: null,
    securityQuestions: [],
    loginAlertEmail: true,
    failedAttempts: 0,
    lockedUntil: null,
    updatedAt: new Date().toISOString(),
  };
}

function nextIsoTimestamp(prev?: string | null): string {
  const now = Date.now();
  const prevMs = prev ? Date.parse(prev) : NaN;
  return new Date(Number.isFinite(prevMs) && prevMs >= now ? prevMs + 1 : now).toISOString();
}

function normalizeMfaConfig(raw: unknown): UserMfaConfig {
  if (!raw || typeof raw !== "object") return defaultMfaConfig();
  const typed = raw as Partial<UserMfaConfig>;
  return {
    ...defaultMfaConfig(),
    ...typed,
    failedAttempts: Number.isFinite(Number(typed.failedAttempts)) ? Math.max(0, Number(typed.failedAttempts)) : 0,
    lockedUntil: typeof typed.lockedUntil === "string" ? typed.lockedUntil : null,
    methods: {
      email: typed.methods?.email ?? true,
      totp: Boolean(typed.methods?.totp && typed.totpSecret),
      securityQuestions: Boolean(typed.methods?.securityQuestions && Array.isArray(typed.securityQuestions) && typed.securityQuestions.length === 2),
    },
    securityQuestions: Array.isArray(typed.securityQuestions) ? typed.securityQuestions : [],
  };
}

export async function readUserMfaConfigVersioned(userId: string): Promise<{
  config: UserMfaConfig;
  rowUpdatedAt: string | null;
}> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("app_platform_settings")
    .select("value, updated_at")
    .eq("key", mfaKey(userId))
    .maybeSingle();
  if (error) {
    throw new ApiError(503, "安全配置暂不可用，请稍后重试");
  }
  if (!data) {
    return { config: defaultMfaConfig(), rowUpdatedAt: null };
  }
  return {
    config: normalizeMfaConfig(data.value),
    rowUpdatedAt: typeof data.updated_at === "string" ? data.updated_at : null,
  };
}

export async function getUserMfaConfig(userId: string): Promise<UserMfaConfig> {
  const { config } = await readUserMfaConfigVersioned(userId);
  return config;
}

/** 乐观 CAS 写入 MFA 配置：基于 app_platform_settings.updated_at 防止并发覆盖 lastTotpStep 与锁定计数。 */
export async function saveUserMfaConfig(
  userId: string,
  config: UserMfaConfig,
  expectedUpdatedAt?: string | null,
): Promise<string> {
  const admin = adminClient();
  const key = mfaKey(userId);
  let targetVersion: string | null;

  if (expectedUpdatedAt !== undefined) {
    targetVersion = expectedUpdatedAt;
  } else {
    const { data, error } = await admin
      .from("app_platform_settings")
      .select("value, updated_at")
      .eq("key", key)
      .maybeSingle();
    if (error) throw new ApiError(503, "安全配置暂不可用，请稍后重试");
    const currentValue = data?.value && typeof data.value === "object" ? (data.value as Partial<UserMfaConfig>) : null;
    if (currentValue?.updatedAt && config.updatedAt && currentValue.updatedAt !== config.updatedAt) {
      throw new ApiError(409, "安全配置已变更，请重试");
    }
    targetVersion = typeof data?.updated_at === "string" ? data.updated_at : null;
  }

  const nextUpdatedAt = nextIsoTimestamp(targetVersion);
  const nextValue: UserMfaConfig = { ...config, updatedAt: nextUpdatedAt };

  if (targetVersion === null) {
    const { data: inserted, error } = await admin
      .from("app_platform_settings")
      .insert({
        key,
        value: nextValue,
        updated_at: nextUpdatedAt,
      })
      .select("key")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") {
        throw new ApiError(409, "安全配置已变更，请重试");
      }
      throw new ApiError(503, "安全配置保存失败，请稍后重试");
    }
    if (!inserted) {
      throw new ApiError(409, "安全配置已变更，请重试");
    }
    return nextUpdatedAt;
  }

  const { data: updated, error } = await admin
    .from("app_platform_settings")
    .update({
      value: nextValue,
      updated_at: nextUpdatedAt,
    })
    .eq("key", key)
    .eq("updated_at", targetVersion)
    .select("key")
    .maybeSingle();
  if (error) {
    throw new ApiError(503, "安全配置保存失败，请稍后重试");
  }
  if (!updated) {
    throw new ApiError(409, "安全配置已变更，请重试");
  }
  return nextUpdatedAt;
}

/** 带 CAS 重试的原子 MFA 配置变更。 */
export async function mutateUserMfaConfig<T>(
  userId: string,
  updater: (
    cfg: UserMfaConfig,
  ) =>
    | { next: UserMfaConfig; result: T; skipWrite?: boolean }
    | Promise<{ next: UserMfaConfig; result: T; skipWrite?: boolean }>,
  maxRetries = 5,
): Promise<{ config: UserMfaConfig; result: T }> {
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const { config: current, rowUpdatedAt } = await readUserMfaConfigVersioned(userId);
    const { next, result, skipWrite } = await updater(current);
    if (skipWrite) {
      return { config: current, result };
    }
    try {
      const nextUpdatedAt = await saveUserMfaConfig(userId, next, rowUpdatedAt);
      return { config: { ...next, updatedAt: nextUpdatedAt }, result };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && attempt + 1 < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 5 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw new ApiError(409, "安全配置发生并发更新，请重试");
}

/** 按用户检查二级验证（MFA / Step-up）是否处于锁定期。 */
export function assertMfaNotLocked(cfg: UserMfaConfig): void {
  const lockedUntilMs = cfg.lockedUntil ? Date.parse(cfg.lockedUntil) : NaN;
  if (Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now()) {
    const remainMs = lockedUntilMs - Date.now();
    const remainMinutes = Math.max(1, Math.ceil(remainMs / 60_000));
    const retryAfterSeconds = Math.max(1, Math.ceil(remainMs / 1000));
    throw new ApiError(429, `二级验证失败次数过多，请 ${remainMinutes} 分钟后再试`, {
      code: "mfa_locked",
      details: { limitType: "mfa_attempt", retryAfterSeconds },
      headers: { "Retry-After": String(retryAfterSeconds) },
    });
  }
}

/** 原子累加用户 MFA 失败次数：连续失败 5 次锁定 10 分钟。 */
export async function recordMfaFailure(userId: string): Promise<{ failedAttempts: number; lockedUntil: string | null }> {
  const { result } = await mutateUserMfaConfig(userId, (cfg) => {
    const now = Date.now();
    const prevLockedMs = cfg.lockedUntil ? Date.parse(cfg.lockedUntil) : NaN;
    const lockActive = Number.isFinite(prevLockedMs) && prevLockedMs > now;
    const lockExpired = Number.isFinite(prevLockedMs) && prevLockedMs <= now;
    const baseAttempts = lockExpired ? 0 : (Number(cfg.failedAttempts) || 0);
    const nextAttempts = baseAttempts + 1;
    const lockedUntil =
      nextAttempts >= MFA_MAX_FAILED_ATTEMPTS
        ? new Date(now + MFA_LOCK_MS).toISOString()
        : lockActive
          ? cfg.lockedUntil
          : null;
    return {
      next: { ...cfg, failedAttempts: nextAttempts, lockedUntil },
      result: { failedAttempts: nextAttempts, lockedUntil, justLocked: nextAttempts >= MFA_MAX_FAILED_ATTEMPTS },
    };
  });
  if (result.justLocked) {
    const retryAfterSeconds = Math.round(MFA_LOCK_MS / 1000);
    throw new ApiError(429, `二级验证失败次数过多，请 ${Math.round(MFA_LOCK_MS / 60_000)} 分钟后再试`, {
      code: "mfa_locked",
      details: { limitType: "mfa_attempt", retryAfterSeconds },
      headers: { "Retry-After": String(retryAfterSeconds) },
    });
  }
  return { failedAttempts: result.failedAttempts, lockedUntil: result.lockedUntil };
}

/** 仅在 MFA / Step-up 核验成功后清零失败计数与锁定状态。 */
export async function clearMfaFailures(userId: string): Promise<void> {
  await mutateUserMfaConfig(userId, (cfg) => {
    if (!cfg.failedAttempts && !cfg.lockedUntil) {
      return { next: cfg, result: undefined, skipWrite: true };
    }
    return {
      next: { ...cfg, failedAttempts: 0, lockedUntil: null },
      result: undefined,
    };
  });
}

export type StepUpResult = { usedTotpStep?: number };

/**
 * 敏感安全操作二次核验（Step-up Auth）：
 * 执行按用户 MFA 锁定检查，接受 TOTP 动态码（防重放）、2 道密保答案或当前账号密码。
 */
export async function requireStepUpVerification({
  cfg,
  userId,
  userEmail,
  body,
  actionLabel,
}: {
  cfg: UserMfaConfig;
  userId: string;
  userEmail?: string | null;
  body: Record<string, unknown>;
  actionLabel: string;
}): Promise<StepUpResult> {
  assertMfaNotLocked(cfg);

  const verifyCode = String(body.verifyCode || body.totpCode || "").trim();
  const verifyAnswers = Array.isArray(body.verifyAnswers)
    ? body.verifyAnswers.map((x) => String(x || ""))
    : null;
  const rawPassword =
    typeof body.verifyPassword === "string"
      ? body.verifyPassword
      : typeof body.currentPassword === "string"
        ? body.currentPassword
        : typeof body.password === "string"
          ? body.password
          : "";

  if (verifyCode) {
    if (!cfg.totpSecret) {
      throw new ApiError(400, "当前账号未绑定认证器，请改用密保答案或当前密码核验");
    }
    const matchedStep = matchTotpStep(cfg.totpSecret, verifyCode, Date.now(), cfg.lastTotpStep);
    if (matchedStep === null) {
      await recordMfaFailure(userId);
      throw new ApiError(403, `认证器动态码不正确或已使用，无法${actionLabel}`);
    }
    return { usedTotpStep: matchedStep };
  }

  if (verifyAnswers) {
    if (cfg.securityQuestions.length !== 2) {
      throw new ApiError(400, "当前账号未设置密保问题，请改用认证器动态码或当前密码核验");
    }
    if (verifyAnswers.length !== 2 || verifyAnswers.some((a) => !a.trim())) {
      throw new ApiError(400, "请完整填写 2 道密保问题的答案");
    }
    const ok = cfg.securityQuestions.every((q, i) => verifySecurityAnswer(verifyAnswers[i] || "", q));
    if (!ok) {
      await recordMfaFailure(userId);
      throw new ApiError(403, `密保答案不正确，无法${actionLabel}`);
    }
    return {};
  }

  if (rawPassword) {
    if (!userEmail) {
      throw new ApiError(400, "当前账号无法通过密码核验，请使用认证器或密保答案");
    }
    const { url, key } = apiConfig();
    const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await anon.auth.signInWithPassword({ email: userEmail, password: rawPassword });
    if (error || !data.user || data.user.id !== userId) {
      await recordMfaFailure(userId);
      throw new ApiError(403, `当前密码不正确，无法${actionLabel}`);
    }
    return {};
  }

  const hints: string[] = [];
  if (cfg.totpSecret) hints.push("认证器动态码");
  if (cfg.securityQuestions.length === 2) hints.push("2 道密保答案");
  if (userEmail) hints.push("当前密码");
  const hintText = hints.length ? hints.join("、") : "身份核验";
  throw new ApiError(403, `为保障账号安全，请先提供${hintText}完成二次核验后再${actionLabel}`);
}

/** 在 CAS 回调中应用 Step-up 成功结果：校验 TOTP 步长未并发重放并清零失败计数。 */
export function applyStepUpSuccess(cfg: UserMfaConfig, stepUp: StepUpResult): UserMfaConfig {
  if (stepUp.usedTotpStep !== undefined && typeof cfg.lastTotpStep === "number" && stepUp.usedTotpStep <= cfg.lastTotpStep) {
    throw new ApiError(403, "认证器动态码已被使用，请等待刷新后重试");
  }
  return {
    ...cfg,
    ...(stepUp.usedTotpStep !== undefined ? { lastTotpStep: stepUp.usedTotpStep } : {}),
    failedAttempts: 0,
    lockedUntil: null,
  };
}

export function sanitizeMfaForClient(cfg: UserMfaConfig) {
  return {
    enabled: cfg.enabled,
    beta: true,
    betaRiskAcceptedAt: cfg.betaRiskAcceptedAt,
    recoveryConfirmedAt: cfg.recoveryConfirmedAt,
    loginAlertEmail: cfg.loginAlertEmail !== false,
    methods: {
      email: cfg.methods.email,
      totp: Boolean(cfg.methods.totp && cfg.totpSecret),
      securityQuestions: Boolean(cfg.methods.securityQuestions && cfg.securityQuestions.length === 2),
    },
    totpConfigured: Boolean(cfg.totpSecret),
    securityQuestionsConfigured: cfg.securityQuestions.length === 2,
    securityQuestions: cfg.securityQuestions.map((q) => q.question),
    presetQuestions: PRESET_SECURITY_QUESTIONS,
    updatedAt: cfg.updatedAt,
  };
}

export function maskEmailAddress(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const keep = local.length <= 2 ? local.slice(0, 1) : `${local.slice(0, 2)}***`;
  return `${keep}@${domain}`;
}

export async function createMfaTicket({
  userId,
  email,
  sessionMode,
  req,
  explicitClientType,
}: {
  userId: string;
  email: string;
  sessionMode: SessionMode;
  req: NextRequest;
  explicitClientType?: unknown;
}): Promise<MfaTicketPayload> {
  const info = parseClientInfo(req, explicitClientType);
  const ticketId = crypto.randomBytes(24).toString("hex");
  const nowMs = Date.now();
  const payload: MfaTicketPayload = {
    ticketId,
    userId,
    email,
    hasPendingSession: true,
    mode: sessionMode,
    sessionMode,
    clientType: info.clientType,
    clientLabel: info.clientLabel,
    deviceLabel: info.deviceLabel,
    ip: info.ip,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + 5 * 60 * 1000).toISOString(),
    failedAttempts: 0,
  };
  const admin = adminClient();
  await admin.from("app_platform_settings").upsert({
    key: ticketKey(ticketId),
    value: payload,
    updated_at: payload.createdAt,
  });
  return payload;
}

export async function readMfaTicket(ticketId: string): Promise<MfaTicketPayload | null> {
  if (!ticketId || ticketId.length < 16) return null;
  const admin = adminClient();
  const { data } = await admin
    .from("app_platform_settings")
    .select("value")
    .eq("key", ticketKey(ticketId))
    .maybeSingle();
  if (!data?.value || typeof data.value !== "object") return null;
  const payload = data.value as MfaTicketPayload;
  if (Date.parse(payload.expiresAt) <= Date.now() || (payload.failedAttempts || 0) >= MFA_MAX_FAILED_ATTEMPTS) {
    await deleteMfaTicket(ticketId);
    return null;
  }
  return payload;
}

export async function deleteMfaTicket(ticketId: string): Promise<void> {
  try {
    const admin = adminClient();
    await admin.from("app_platform_settings").delete().eq("key", ticketKey(ticketId));
  } catch {
    // ignore cleanup errors
  }
}

/** 原子核销 MFA 票据：使用 Postgres DELETE ... RETURNING 保证并发下仅一个请求成功。 */
export async function consumeMfaTicket(ticketId: string): Promise<MfaTicketPayload | null> {
  if (!ticketId || ticketId.length < 16) return null;
  return withMfaTicketLock(ticketId, async () => {
    const admin = adminClient();
    const { data, error } = await admin
      .from("app_platform_settings")
      .delete()
      .eq("key", ticketKey(ticketId))
      .select("value")
      .maybeSingle();
    if (error || !data?.value || typeof data.value !== "object") return null;
    const payload = data.value as MfaTicketPayload;
    if (Date.parse(payload.expiresAt) <= Date.now()) return null;
    if ((payload.failedAttempts || 0) >= MFA_MAX_FAILED_ATTEMPTS) return null;
    return payload;
  });
}

/** 序列化并乐观锁累加 MFA 失败次数，达 5 次立即销毁并抛 429。 */
export async function incrementMfaTicketFailure(ticketOrId: MfaTicketPayload | string): Promise<void> {
  const ticketId = typeof ticketOrId === "string" ? ticketOrId : ticketOrId.ticketId;
  if (!ticketId || ticketId.length < 16) {
    throw new ApiError(401, "二级验证已过期，请重新输入账号密码登录");
  }
  await withMfaTicketLock(ticketId, async () => {
    const admin = adminClient();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data } = await admin
        .from("app_platform_settings")
        .select("value, updated_at")
        .eq("key", ticketKey(ticketId))
        .maybeSingle();
      if (!data?.value || typeof data.value !== "object") {
        throw new ApiError(429, "二级验证失败次数过多或已过期，请重新输入账号密码登录");
      }
      const current = data.value as MfaTicketPayload;
      if (Date.parse(current.expiresAt) <= Date.now()) {
        await deleteMfaTicket(ticketId);
        throw new ApiError(401, "二级验证已过期，请重新输入账号密码登录");
      }
      const next = (current.failedAttempts || 0) + 1;
      if (next >= MFA_MAX_FAILED_ATTEMPTS) {
        await deleteMfaTicket(ticketId);
        throw new ApiError(429, "二级验证失败次数过多，请重新输入账号密码登录");
      }
      const nextUpdatedAt = new Date().toISOString();
      const { data: updated } = await admin
        .from("app_platform_settings")
        .update({
          value: { ...current, failedAttempts: next },
          updated_at: nextUpdatedAt,
        })
        .eq("key", ticketKey(ticketId))
        .eq("updated_at", data.updated_at)
        .select("key")
        .maybeSingle();
      if (updated) return;
    }
    throw new ApiError(429, "二级验证请求过于频繁，请稍后重试");
  });
}
