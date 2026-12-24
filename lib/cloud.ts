import { browserDb } from "./browser-db";
import { dedupeInflight, invalidateSwrCache, swrFetch, type SwrOptions } from "./swr-cache";

function headerScope(headers?: Record<string, string>): string {
  if (!headers) return "";
  const entries = Object.entries(headers).sort(([a], [b]) => a.localeCompare(b));
  return entries.length ? `|${JSON.stringify(entries)}` : "";
}

export async function cloudRequest(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
  headers?: Record<string, string>,
) {
  const upperMethod = method.toUpperCase();
  const run = async () => {
    const db = await browserDb();
    const { data } = await db.auth.getSession();
    if (!data.session) return null;
    const response = await fetch(path, {
      method: upperMethod,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        "Content-Type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "云端请求失败");
    if (upperMethod !== "GET") {
      // 写操作成功后清理对应 API 前缀缓存，避免后续读到陈旧数据
      const basePrefix = path.split("?")[0].split("/").slice(0, 4).join("/");
      invalidateSwrCache(basePrefix || path);
    }
    return result.data;
  };

  if (upperMethod === "GET") {
    return dedupeInflight(`cloud:GET:${path}${headerScope(headers)}`, run);
  }
  return run();
}

export async function cloudFetch(path: string, init: RequestInit = {}) {
  const db = await browserDb();
  const { data } = await db.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  return fetch(path, { ...init, headers });
}

/**
 * 公开只读接口：未登录也要能取到公开数据（如合集详情）。
 * 已内置同路径在途请求去重（In-Flight Deduplication），多组件并发读取时合并为单次网络请求。
 */
export async function publicRequest<T = unknown>(path: string): Promise<T> {
  return dedupeInflight(`public:GET:${path}`, async () => {
    const db = await browserDb();
    const { data } = await db.auth.getSession();
    const headers: HeadersInit = data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
    const response = await fetch(path, { cache: "no-store", headers });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((result as { error?: string }).error || "请求失败");
    return (result as { data?: T }).data as T;
  });
}

/** 带 Stale-While-Revalidate 内存缓存的公开只读请求（秒开旧值 + 后台静默刷新）。 */
export function swrPublicRequest<T = unknown>(path: string, options?: SwrOptions<T>): Promise<T> {
  return swrFetch<T>(`swr:public:${path}`, () => publicRequest<T>(path), options);
}

/** 带 Stale-While-Revalidate 内存缓存的登录态 GET 请求。 */
export function swrCloudRequest<T = unknown>(path: string, options?: SwrOptions<T>): Promise<T> {
  return swrFetch<T>(`swr:cloud:${path}`, () => cloudRequest(path) as Promise<T>, options);
}
