/**
 * 客户端 SWR（Stale-While-Revalidate）缓存与并发请求去重引擎（RFC 5861 思路）：
 * 1. In-Flight Deduplication：同一时刻多个组件并发请求相同 GET 路径时，合并为 1 次在途请求；
 * 2. Bounded LRU Cache：有界内存缓存（最多 150 条），支持 staleMs 内秒返并后台静默刷新；
 * 3. Write Invalidation：写操作（POST/PUT/PATCH/DELETE）触发相关前缀缓存失效，防止读到旧数据。
 */

type CacheEntry<T> = {
  value: T;
  updatedAt: number;
  maxAgeMs: number;
};

const MAX_CACHE_ENTRIES = 150;

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

function touchLru(key: string, entry: CacheEntry<unknown>): void {
  if (memoryCache.has(key)) memoryCache.delete(key);
  memoryCache.set(key, entry);
  while (memoryCache.size > MAX_CACHE_ENTRIES) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
}

/**
 * 并发请求去重：若同一 key 已有在途 Promise，直接复用结果而不重复发包。
 */
export function dedupeInflight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = Promise.resolve()
    .then(fetcher)
    .finally(() => {
      if (inflightRequests.get(key) === promise) {
        inflightRequests.delete(key);
      }
    });

  inflightRequests.set(key, promise);
  return promise;
}

export type SwrOptions<T> = {
  /** 在此时间内命中缓存直接返回，不再发网络请求（默认 15s） */
  freshMs?: number;
  /** 最大可容忍旧缓存时间：超过 freshMs 但未超过 maxAgeMs 时先秒返旧值并后台刷新（默认 90s） */
  maxAgeMs?: number;
  /** 后台静默刷新完成时的可选回调 */
  onRevalidate?: (freshValue: T) => void;
};

/**
 * Stale-While-Revalidate 读取：
 * - 命中 freshMs 内：0ms 直接返回；
 * - 命中 maxAgeMs 内：先返回旧值，后台去重刷新并回调 onRevalidate；
 * - 未命中或已过期：走去重网络请求并写入 LRU 缓存。
 */
export async function swrFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: SwrOptions<T> = {},
): Promise<T> {
  const freshMs = options.freshMs ?? 15_000;
  const maxAgeMs = Math.max(freshMs, options.maxAgeMs ?? 90_000);
  const now = Date.now();
  const cached = memoryCache.get(key) as CacheEntry<T> | undefined;

  if (cached) {
    const age = now - cached.updatedAt;
    if (age <= freshMs) {
      touchLru(key, cached);
      return cached.value;
    }
    if (age <= Math.min(maxAgeMs, cached.maxAgeMs)) {
      touchLru(key, cached);
      void dedupeInflight(key, async () => {
        const fresh = await fetcher();
        touchLru(key, { value: fresh, updatedAt: Date.now(), maxAgeMs });
        options.onRevalidate?.(fresh);
        return fresh;
      }).catch(() => {
        /* 后台静默刷新失败时保留已展示的旧数据 */
      });
      return cached.value;
    }
    memoryCache.delete(key);
  }

  return dedupeInflight(key, async () => {
    const value = await fetcher();
    touchLru(key, { value, updatedAt: Date.now(), maxAgeMs });
    return value;
  });
}

/** 按前缀或全量失效 SWR 缓存（在任意写操作成功后调用）。 */
export function invalidateSwrCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.includes(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function getSwrCacheStats(): { entries: number; inflight: number } {
  return { entries: memoryCache.size, inflight: inflightRequests.size };
}
