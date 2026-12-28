/**
 * Lightweight in-memory LRU + TTL + stale-while-revalidate cache for read-heavy API endpoints.
 * Safe for single-node & serverless warm instances; automatically bounds memory footprint.
 */

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
  staleUntil: number;
  createdAt: number;
};

const MAX_ENTRIES = 600;
const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

const metrics = {
  hits: 0,
  staleHits: 0,
  misses: 0,
  evictions: 0,
  latenciesMs: [] as number[],
};

export function recordApiLatency(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return;
  metrics.latenciesMs.push(ms);
  if (metrics.latenciesMs.length > 200) {
    metrics.latenciesMs.splice(0, metrics.latenciesMs.length - 200);
  }
}

function evictIfNeeded(key?: string) {
  if (key !== undefined && store.has(key)) {
    store.delete(key);
    return;
  }
  if (store.size < MAX_ENTRIES) return;
  const oldestKey = store.keys().next().value;
  if (oldestKey !== undefined) {
    store.delete(oldestKey);
    metrics.evictions += 1;
  }
}

export async function getCachedOrFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { ttlMs?: number; staleMs?: number } = {},
): Promise<T> {
  const ttlMs = options.ttlMs ?? 20_000;
  const staleMs = options.staleMs ?? 60_000;
  const now = Date.now();
  const existing = store.get(key) as CacheEntry<T> | undefined;

  if (existing && now < existing.expiresAt) {
    metrics.hits += 1;
    // Refresh LRU position
    store.delete(key);
    store.set(key, existing);
    return existing.value;
  }

  if (existing && now < existing.staleUntil) {
    metrics.staleHits += 1;
    if (!inflight.has(key)) {
      const bg = fetcher()
        .then((val) => {
          evictIfNeeded(key);
          const t = Date.now();
          store.set(key, { value: val, createdAt: t, expiresAt: t + ttlMs, staleUntil: t + ttlMs + staleMs });
          return val;
        })
        .catch(() => existing.value)
        .finally(() => {
          inflight.delete(key);
        });
      inflight.set(key, bg);
    }
    return existing.value;
  }

  metrics.misses += 1;
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;

  const start = Date.now();
  const promise = fetcher()
    .then((val) => {
      recordApiLatency(Date.now() - start);
      evictIfNeeded(key);
      const t = Date.now();
      store.set(key, { value: val, createdAt: t, expiresAt: t + ttlMs, staleUntil: t + ttlMs + staleMs });
      return val;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

export function invalidateCachePrefix(prefix: string) {
  for (const key of Array.from(store.keys())) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export function clearTtlCache() {
  store.clear();
  inflight.clear();
}

/**
 * Build a deterministic cache key fragment from URLSearchParams:
 * optional whitelist filtering, trimmed non-empty values, sorted keys/values.
 */
export function canonicalQueryKey(searchParams: URLSearchParams, allowed?: string[]): string {
  const allowSet = allowed ? new Set(allowed) : null;
  const pairs: Array<[string, string]> = [];
  for (const [k, rawVal] of searchParams.entries()) {
    if (allowSet && !allowSet.has(k)) continue;
    const v = rawVal.trim();
    if (!v) continue;
    pairs.push([k, v]);
  }
  pairs.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  const out = new URLSearchParams();
  for (const [k, v] of pairs) out.append(k, v);
  return out.toString();
}

export function getCacheStats() {
  const total = metrics.hits + metrics.staleHits + metrics.misses;
  const hitRate = total > 0 ? Number((((metrics.hits + metrics.staleHits) / total) * 100).toFixed(1)) : 100;
  const sorted = [...metrics.latenciesMs].sort((a, b) => a - b);
  const p50 = sorted.length ? sorted[Math.floor(sorted.length * 0.5)] : 0;
  const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
  return {
    entries: store.size,
    maxEntries: MAX_ENTRIES,
    hits: metrics.hits,
    staleHits: metrics.staleHits,
    misses: metrics.misses,
    evictions: metrics.evictions,
    hitRatePct: hitRate,
    p50LatencyMs: Math.round(p50),
    p95LatencyMs: Math.round(p95),
    samples: sorted.length,
  };
}
