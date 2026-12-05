import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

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

export function client(token?: string): SupabaseClient {
  const { url, key } = config();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  });
}

export async function context(req: NextRequest, required = true) {
  // 应用层访问控制在所有业务接口入口生效；管理接口内部会跳过，避免管理员自锁。
  try {
    const { enforceAccess } = await import("./access-control");
    await enforceAccess(req);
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
  const match = /^Bearer (.+)$/i.exec(req.headers.get("authorization") || "");
  const token = match?.[1];
  if (required && !token) throw new ApiError(401, "请先登录");
  const db = client(token);
  if (!token) return { db, user: null };
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new ApiError(401, "登录状态已失效");
  // 账号级能力限制：管理端不受影响，避免管理员被内容限制锁在外面。
  if (!req.nextUrl.pathname.startsWith("/api/v1/admin")) {
    const { requireAbility } = await import("./account-limits");
    await requireAbility(data.user.id, "login");
    if (req.method === "GET") await requireAbility(data.user.id, "browse");
  }
  // 在线状态：鉴权通过后异步记录，60 秒节流，失败不影响业务。
  const { touchPresence } = await import("./presence");
  touchPresence(data.user.id);
  return { db, user: data.user };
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
  const status = error.code === "23505" ? 409 : error.code === "42501" ? 403 : 400;
  throw new ApiError(status, msg);
}

// 图片统一由站点域名分发：Caddy 把 /storage/* 反向代理到 Supabase Storage，
// 客户端因此不必跨境直连存储节点（这是原生端图片间歇性加载失败的主因）。
const PUBLIC_BASE = (process.env.PUBLIC_BASE_URL || "https://moonclean.shop").replace(/\/$/, "");
function storageOrigin() {
  return (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
}
export function publicStorageUrl(url: string) {
  const from = storageOrigin();
  if (!from || !url.startsWith(`${from}/storage/v1/object/`)) return url;
  return `${PUBLIC_BASE}${url.slice(from.length)}`;
}
function rewriteStorage(value: unknown): unknown {
  if (typeof value === "string") return publicStorageUrl(value);
  if (Array.isArray(value)) return value.map(rewriteStorage);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = rewriteStorage(item);
    return out;
  }
  return value;
}

export function respond(fn: () => Promise<unknown>) {
  return fn()
    .then((data) => NextResponse.json({ data: rewriteStorage(data) }))
    .catch((error) => {
      if (!(error instanceof ApiError)) console.error("[api]", error);
      if (error instanceof ApiError) {
        const body: Record<string, unknown> = { error: error.message };
        if (error.code) body.code = error.code;
        if (error.details) body.details = error.details;
        return NextResponse.json(body, { status: error.status, headers: error.headers });
      }
      return NextResponse.json({ error: "服务器内部错误" }, { status: 500 });
    });
}
