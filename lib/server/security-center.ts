import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { adminClient } from "./admin-client";
import { ApiError } from "./api";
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
  session: Record<string, unknown>;
  sessionMode: SessionMode;
  clientType: ClientType;
  clientLabel: string;
  deviceLabel: string;
  ip: string;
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
const sessionCacheHolder = globalThis as unknown as {
  __heikaSecSessionCache?: Map<string, { blob: UserSessionsBlob; at: number }>;
};
if (!sessionCacheHolder.__heikaSecSessionCache) {
  sessionCacheHolder.__heikaSecSessionCache = new Map();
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
  const isApp =
    explicitClientType === "app" ||
    headerClient.includes("android") ||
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
    cache.set(userId, { blob, at: now });
    return blob;
  } catch {
    return { sessions: [], revokedAllBefore: null };
  }
}

async function writeSessionsBlob(userId: string, blob: UserSessionsBlob): Promise<void> {
  const admin = adminClient();
  const pruned = blob.sessions
    .filter((s) => {
      const exp = Date.parse(s.expiresAt || "");
      return !Number.isFinite(exp) || exp > Date.now() - 7 * 24 * 3600 * 1000;
    })
    .slice(0, 24);
  const nextBlob: UserSessionsBlob = {
    sessions: pruned,
    revokedAllBefore: blob.revokedAllBefore || null,
  };
  await admin.from("app_platform_settings").upsert({
    key: sessionsKey(userId),
    value: nextBlob,
    updated_at: new Date().toISOString(),
  });
  sessionCacheHolder.__heikaSecSessionCache?.set(userId, { blob: nextBlob, at: Date.now() });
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
      sessions: [record, ...filtered].slice(0, 24),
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
    if (Number.isFinite(cutoff) && iat !== null && iat < cutoff) {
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

export function verifyTotpCode(secret: string, code: string, timeMs = Date.now()): boolean {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean) || !secret) return false;
  for (const drift of [-1, 0, 1]) {
    const expected = generateTotpCode(secret, timeMs + drift * 30_000);
    const a = Buffer.from(clean);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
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
    securityQuestions: [],
    loginAlertEmail: true,
    failedAttempts: 0,
    lockedUntil: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function getUserMfaConfig(userId: string): Promise<UserMfaConfig> {
  try {
    const admin = adminClient();
    const { data } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", mfaKey(userId))
      .maybeSingle();
    if (!data?.value || typeof data.value !== "object") return defaultMfaConfig();
    const raw = data.value as Partial<UserMfaConfig>;
    return {
      ...defaultMfaConfig(),
      ...raw,
      methods: {
        email: raw.methods?.email ?? true,
        totp: Boolean(raw.methods?.totp && raw.totpSecret),
        securityQuestions: Boolean(raw.methods?.securityQuestions && Array.isArray(raw.securityQuestions) && raw.securityQuestions.length === 2),
      },
      securityQuestions: Array.isArray(raw.securityQuestions) ? raw.securityQuestions : [],
    };
  } catch {
    return defaultMfaConfig();
  }
}

export async function saveUserMfaConfig(userId: string, config: UserMfaConfig): Promise<void> {
  const admin = adminClient();
  await admin.from("app_platform_settings").upsert({
    key: mfaKey(userId),
    value: { ...config, updatedAt: new Date().toISOString() },
    updated_at: new Date().toISOString(),
  });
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
  session,
  sessionMode,
  req,
  explicitClientType,
}: {
  userId: string;
  email: string;
  session: Record<string, unknown>;
  sessionMode: SessionMode;
  req: NextRequest;
  explicitClientType?: unknown;
}): Promise<MfaTicketPayload> {
  const info = parseClientInfo(req, explicitClientType);
  const ticketId = crypto.randomBytes(24).toString("hex");
  const payload: MfaTicketPayload = {
    ticketId,
    userId,
    email,
    session,
    sessionMode,
    clientType: info.clientType,
    clientLabel: info.clientLabel,
    deviceLabel: info.deviceLabel,
    ip: info.ip,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    failedAttempts: 0,
  };
  const admin = adminClient();
  await admin.from("app_platform_settings").upsert({
    key: ticketKey(ticketId),
    value: payload,
    updated_at: new Date().toISOString(),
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
  if (Date.parse(payload.expiresAt) <= Date.now()) {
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

export async function incrementMfaTicketFailure(ticket: MfaTicketPayload): Promise<void> {
  const next = ticket.failedAttempts + 1;
  if (next >= 5) {
    await deleteMfaTicket(ticket.ticketId);
    throw new ApiError(429, "二级验证失败次数过多，请重新输入账号密码登录");
  }
  const admin = adminClient();
  await admin.from("app_platform_settings").upsert({
    key: ticketKey(ticket.ticketId),
    value: { ...ticket, failedAttempts: next },
    updated_at: new Date().toISOString(),
  });
}
