import { createHash } from "node:crypto";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { clientIp } from "./client-ip";
import { getCachedOrFetch } from "./ttl-cache";

export type ApiErrorMeta = {
  code?: string;
  details?: Record<string, unknown>;
  headers?: Record<string, string>;
};

export class ApiError extends Error {
  code?: string;
  details?: Record<string, unknown>;
  headers?: Record<string, string>;

  constructor(public status: number, message: string, meta?: ApiErrorMeta) {
    super(message);
    this.code = meta?.code;
    this.details = meta?.details;
    this.headers = meta?.headers;
  }
}

export function config() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new ApiError(503, "Supabase 未配置");
  return { url, key };
}

const SUPABASE_AUTH_OPTIONS = { persistSession: false, autoRefreshToken: false } as const;
const anonHolder = globalThis as unknown as {
  __heikaAnonClient?: { cacheKey: string; client: SupabaseClient };
};

export function client(token?: string): SupabaseClient {
  const { url, key } = config();
  if (!token) {
    const cacheKey = `${url}\0${key}`;
    const cached = anonHolder.__heikaAnonClient;
    if (cached && cached.cacheKey === cacheKey) return cached.client;
    const created = createClient(url, key, { auth: SUPABASE_AUTH_OPTIONS });
    anonHolder.__heikaAnonClient = { cacheKey, client: created };
    return created;
  }
  return createClient(url, key, {
    auth: SUPABASE_AUTH_OPTIONS,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/**
 * 鉴权结果短缓存：同一 token 30 秒内复用 GoTrue 的 getUser 结果。
 * 高并发时每个带登录态的请求都会打一次 /auth/v1/user，这里把压力压掉 95%，
 * 代价是封禁/改密最多延迟 30 秒生效（账号级能力限制仍走 60 秒的独立缓存）。
 */
type AuthEntry = { user: User; at: number };
const authHolder = globalThis as unknown as { __heikaAuthCache?: Map<string, AuthEntry> };
if (!authHolder.__heikaAuthCache) authHolder.__heikaAuthCache = new Map();
const AUTH_CACHE_TTL = 30_000;

function tokenCacheKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function resolveUser(db: SupabaseClient, token: string): Promise<User> {
  const cache = authHolder.__heikaAuthCache!;
  const cacheKey = tokenCacheKey(token);
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < AUTH_CACHE_TTL) return hit.user;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, "登录状态已失效");
  cache.set(cacheKey, { user: data.user, at: now });
  if (cache.size > 2000) {
    for (const [key, entry] of cache) if (now - entry.at >= AUTH_CACHE_TTL) cache.delete(key);
    if (cache.size > 2000) cache.clear();
  }
  return data.user;
}

/**
 * 兜底限流：按客户端 IP 做每分钟滑动窗口，防止异常流量把单进程打满。
 * 规则表（access_rules）里的精细规则仍由 access-control 先行执行；
 * 这里只保留宽松的保底阈值，正常页面加载远低于阈值。
 */
type RateEntry = { at: number; count: number };
const rateHolder = globalThis as unknown as { __heikaRateGuard?: Map<string, RateEntry> };
if (!rateHolder.__heikaRateGuard) rateHolder.__heikaRateGuard = new Map();

function guardRate(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  if (pathname.startsWith("/api/v1/admin") || pathname.startsWith("/api/v1/internal")) return;
  const ip = clientIp(req);
  if (!ip) return;
  const limit = pathname.startsWith("/api/v1/search")
    ? 240
    : pathname === "/api/v1/posts" || pathname.startsWith("/api/v1/apps")
      ? 480
      : 1200;
  const bucket = rateHolder.__heikaRateGuard!;
  const now = Date.now();
  let entry = bucket.get(ip);
  if (!entry || now - entry.at >= 60_000) {
    entry = { at: now, count: 0 };
    bucket.set(ip, entry);
    if (bucket.size > 20_000) {
      for (const [key, item] of bucket) if (now - item.at >= 60_000) bucket.delete(key);
      if (bucket.size > 20_000) bucket.clear();
    }
  }
  entry.count += 1;
  if (entry.count > limit) {
    throw new ApiError(429, "请求过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      details: { limitType: "ip_minute", retryAfterSeconds: 30 },
      headers: { "Retry-After": "30" },
    });
  }
}

/** 在业务或认证接口入口执行访问控制规则（封禁 / 频率限制）。 */
export async function guardAccess(req: NextRequest, scopeOverride?: string) {
  try {
    const { enforceAccess } = await import("./access-control");
    await enforceAccess(req, scopeOverride);
  } catch (error) {
    if (error instanceof Error && error.name === "AccessBlocked") {
      throw new ApiError(429, error.message, {
        code: "access_rate_limited",
        details: { limitType: "access_rule", retryAfterSeconds: 60 },
        headers: { "Retry-After": "60" },
      });
    }
    throw error;
  }
}

export async function context(req: NextRequest, required = true) {
  // 应用层访问控制在所有业务接口入口生效；管理接口内部会跳过，避免管理员自锁。
  await guardAccess(req);
  guardRate(req);
  const match = /^Bearer (.+)$/i.exec(req.headers.get("authorization") || "");
  const token = match?.[1];
  if (required && !token) throw new ApiError(401, "请先登录");
  const db = client(token);
  if (!token) return { db, user: null };
  const user = await resolveUser(db, token);
  // 校验设备会话未被移除且普通会话未过次日零点。
  if (!req.nextUrl.pathname.startsWith("/api/v1/auth/login") && !req.nextUrl.pathname.startsWith("/api/v1/auth/mfa")) {
    const { verifyActiveSession } = await import("./security-center");
    await verifyActiveSession(user.id, token);
  }
  // 账号级能力限制：管理端不受影响，避免管理员被内容限制锁在外面。
  if (!req.nextUrl.pathname.startsWith("/api/v1/admin")) {
    const { requireAbility } = await import("./account-limits");
    await requireAbility(user.id, "login");
    if (req.method === "GET") await requireAbility(user.id, "browse");
  }
  // 在线状态：鉴权通过后异步记录，60 秒节流，失败不影响业务。
  const { touchPresence } = await import("./presence");
  touchPresence(user.id);
  return { db, user };
}

export async function jsonBody(req: NextRequest) {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "请求内容不是有效 JSON");
  }
}

export function textField(value: unknown, name: string, min: number, max: number) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
    throw new ApiError(400, `${name}长度须为 ${min}-${max}`);
  }
  return value.trim();
}

export function uuid(value: unknown, name = "id") {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new ApiError(400, `${name}无效`);
  }
  return value;
}

export function dbError(error: { message: string; code?: string } | null) {
  if (!error) return;
  const msg = error.message || "";
  if (/post rate limit exceeded/i.test(msg)) {
    const channelMatch = /\((ai|community)\)/i.exec(msg);
    const channel = channelMatch ? channelMatch[1].toLowerCase() : "publish";
    const retryAfterSeconds = 3600;
    const resetAt = new Date(Date.now() + retryAfterSeconds * 1000).toISOString();
    throw new ApiError(429, "发布过于频繁，已达到每小时发布频率上限，请稍后再试", {
      code: "rate_limit_exceeded",
      details: {
        limitType: `post_${channel}`,
        limit: 10,
        remaining: 0,
        resetAt,
        retryAfterSeconds,
      },
      headers: { "Retry-After": String(retryAfterSeconds) },
    });
  }
  if (/comment rate limit exceeded/i.test(msg)) {
    const retryAfterSeconds = 60;
    throw new ApiError(429, "评论发送过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      details: {
        limitType: "comment",
        limit: 5,
        remaining: 0,
        resetAt: new Date(Date.now() + retryAfterSeconds * 1000).toISOString(),
        retryAfterSeconds,
      },
      headers: { "Retry-After": String(retryAfterSeconds) },
    });
  }
  if (/report rate limit exceeded/i.test(msg)) {
    const retryAfterSeconds = 3600;
    throw new ApiError(429, "举报提交过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      details: {
        limitType: "report",
        limit: 10,
        remaining: 0,
        resetAt: new Date(Date.now() + retryAfterSeconds * 1000).toISOString(),
        retryAfterSeconds,
      },
      headers: { "Retry-After": String(retryAfterSeconds) },
    });
  }
  console.error("[dbError]", { code: error.code, message: msg });
  switch (error.code) {
    case "23505":
      throw new ApiError(409, "记录已存在，请勿重复提交");
    case "23503":
      throw new ApiError(400, "关联的数据不存在或已被删除");
    case "23502":
      throw new ApiError(400, "缺少必填字段");
    case "23514":
      throw new ApiError(400, "数据不符合要求");
    case "22P02":
      throw new ApiError(400, "参数格式无效");
    case "22001":
      throw new ApiError(400, "输入内容过长");
    case "22003":
      throw new ApiError(400, "数值超出允许范围");
    case "42501":
      throw new ApiError(403, "没有操作权限");
    case "40001":
      throw new ApiError(409, "操作冲突，请稍后重试");
    case "57014":
      throw new ApiError(504, "查询超时，请稍后重试");
    case "PGRST116":
      throw new ApiError(404, "未找到对应记录");
    case "PGRST301":
    case "PGRST302":
      throw new ApiError(401, "登录状态已失效");
    case "PGRST204":
    case "PGRST205":
    case "42P01":
    case "42703":
      throw new ApiError(500, "数据服务暂时不可用，请稍后重试");
    default:
      throw new ApiError(400, "数据操作失败，请检查输入后重试");
  }
}

// 图片统一由站点域名分发：Caddy 把 /storage/* 反向代理到 Supabase Storage，
// 客户端因此不必跨境直连存储节点（这是原生端图片间歇性加载失败的主因）。
const PUBLIC_BASE = (process.env.PUBLIC_BASE_URL || "https://heika.cloud").replace(/\/$/, "");
function storageOrigin() {
  return (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
}
export function publicStorageUrl(url: string) {
  if (!url || (url.charCodeAt(0) !== 104 && url.charCodeAt(0) !== 72)) return url;
  if (url.toLowerCase().includes("moonclean.shop") && /^https?:\/\/(?:www\.)?moonclean\.shop(?=\/|$)/i.test(url)) {
    return url.replace(/^https?:\/\/(?:www\.)?moonclean\.shop/i, PUBLIC_BASE);
  }
  if (!url.includes("/storage/v1/object/")) return url;
  const from = storageOrigin();
  if (!from || !url.startsWith(`${from}/storage/v1/object/`)) return url;
  return `${PUBLIC_BASE}${url.slice(from.length)}`;
}
export function rewriteStorage(value: unknown): unknown {
  if (typeof value === "string") return publicStorageUrl(value);
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    let out: unknown[] | null = null;
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      const next = rewriteStorage(item);
      if (next !== item) {
        if (!out) out = value.slice();
        out[i] = next;
      }
    }
    return out ?? value;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const record = value as Record<string, unknown>;
  let out: Record<string, unknown> | null = null;
  for (const key in record) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    const item = record[key];
    const next = rewriteStorage(item);
    if (next !== item) {
      if (!out) out = { ...record };
      out[key] = next;
    }
  }
  return out ?? value;
}

export function errorResponse(error: unknown) {
  if (!(error instanceof ApiError)) console.error("[api]", error);
  if (error instanceof ApiError) {
    const body: Record<string, unknown> = { error: error.message };
    if (error.code) body.code = error.code;
    if (error.details) body.details = error.details;
    return NextResponse.json(body, { status: error.status, headers: error.headers });
  }
  return NextResponse.json({ error: "服务器内部错误" }, { status: 500 });
}

export function respond(fn: () => Promise<unknown>) {
  return fn()
    .then((data) => NextResponse.json({ data: rewriteStorage(data) }))
    .catch(errorResponse);
}

/**
 * 公开读接口缓存：匿名请求走进程内 SWR 缓存并带 s-maxage，登录态请求保持实时直出。
 * 缓存的是业务数据而不是 Response，避免响应体被复用后无法重复读取。
 */
export function mergeVaryHeader(existing: string | null, ...values: string[]): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const source of [existing || "", ...values]) {
    for (const part of source.split(",")) {
      const trimmed = part.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && !seen.has(lower)) {
        seen.add(lower);
        out.push(trimmed);
      }
    }
  }
  return out.join(", ");
}

export async function respondCached(
  req: NextRequest,
  fn: () => Promise<unknown>,
  options: { key: string; ttlMs?: number; staleMs?: number; swr?: number },
) {
  if (req.headers.get("authorization")) {
    const res = await respond(fn);
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("Vary", mergeVaryHeader(res.headers.get("Vary"), "Authorization"));
    return res;
  }
  const ttlMs = options.ttlMs ?? 15_000;
  const staleMs = options.staleMs ?? 60_000;
  const swr = options.swr ?? Math.round(staleMs / 1000);
  try {
    const data = await getCachedOrFetch(options.key, fn, { ttlMs, staleMs });
    return NextResponse.json(
      { data: rewriteStorage(data) },
      {
        headers: {
          "Cache-Control": `public, max-age=0, s-maxage=${Math.max(1, Math.round(ttlMs / 1000))}, stale-while-revalidate=${swr}`,
          Vary: "Authorization",
        },
      },
    );
  } catch (error) {
    const res = errorResponse(error);
    res.headers.set("Vary", mergeVaryHeader(res.headers.get("Vary"), "Authorization"));
    return res;
  }
}
