/**
 * 马尔可夫路由转移预测器（Guess.js 思路的轻量客户端实现）：
 * - 记录用户在站内的页面跳转转移频次（from -> to），按 0.95 指数衰减适应最新习惯；
 * - 严格限制状态表大小（最多 40 个源路由 × 8 个目标路由），持久化至 localStorage；
 * - 结合当前网络状态（4G / 3G）返回高概率下一页路由，供空闲预加载与 Speculation Rules 使用。
 */

const STORAGE_KEY = "heika-route-markov-v1";
const MAX_SOURCES = 40;
const MAX_TARGETS_PER_SOURCE = 8;
const DECAY_FACTOR = 0.95;

type TransitionTable = Record<string, Record<string, number>>;

const BLOCKED_PREFIXES = ["/api/", "/admin", "/auth/", "/dl/"];

export function normalizeRouteKey(rawPath: string): string | null {
  if (!rawPath) return null;
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "https://heika.cloud";
    const parsed = new URL(rawPath, base);
    if (typeof window !== "undefined" && parsed.origin !== window.location.origin) return null;
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    if (BLOCKED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;
    return pathname;
  } catch {
    return null;
  }
}

function loadTable(): TransitionTable {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as TransitionTable;
  } catch {
    return {};
  }
}

function saveTable(table: TransitionTable): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(table));
  } catch {
    /* ignore quota / privacy mode errors */
  }
}

function pruneTargets(targets: Record<string, number>): Record<string, number> {
  const entries = Object.entries(targets)
    .filter(([, weight]) => Number.isFinite(weight) && weight >= 0.15)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TARGETS_PER_SOURCE);
  return Object.fromEntries(entries);
}

/** 记录一次站内路由转移，并应用指数衰减以平滑遗忘陈旧习惯。 */
export function recordRouteTransition(fromRaw: string, toRaw: string): void {
  const from = normalizeRouteKey(fromRaw);
  const to = normalizeRouteKey(toRaw);
  if (!from || !to || from === to) return;

  const table = loadTable();
  const row: Record<string, number> = {};
  const existing = table[from] || {};
  for (const [key, value] of Object.entries(existing)) {
    const decayed = value * DECAY_FACTOR;
    if (decayed >= 0.15) row[key] = Number(decayed.toFixed(3));
  }
  row[to] = Number(((row[to] || 0) + 1).toFixed(3));
  table[from] = pruneTargets(row);

  const sourceKeys = Object.keys(table);
  if (sourceKeys.length > MAX_SOURCES) {
    const rankedSources = sourceKeys
      .map((source) => ({
        source,
        total: Object.values(table[source] || {}).reduce((sum, w) => sum + w, 0),
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, MAX_SOURCES);
    const nextTable: TransitionTable = {};
    for (const { source } of rankedSources) nextTable[source] = table[source];
    saveTable(nextTable);
    return;
  }
  saveTable(table);
}

export type PredictedRoute = {
  route: string;
  probability: number;
};

/** 预测当前路由最可能跳转的 Top-N 下一页（按转移概率降序，过滤低于阈值项）。 */
export function predictNextRoutes(
  currentRaw: string,
  options: { limit?: number; minProbability?: number } = {},
): PredictedRoute[] {
  const current = normalizeRouteKey(currentRaw);
  if (!current) return [];
  const limit = Math.max(1, Math.min(5, options.limit ?? 2));
  const minProbability = options.minProbability ?? 0.25;

  const table = loadTable();
  const row = table[current];
  if (!row) return [];

  const entries = Object.entries(row).filter(([, w]) => Number.isFinite(w) && w > 0);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  if (total <= 0) return [];

  return entries
    .map(([route, weight]) => ({ route, probability: weight / total }))
    .filter((item) => item.route !== current && item.probability >= minProbability)
    .sort((a, b) => b.probability - a.probability)
    .slice(0, limit);
}

/** 根据网络类型返回自适应预测阈值：4G 更积极，3G 更保守，2G/省流关闭。 */
export function getAdaptivePredictionThreshold(): { enabled: boolean; minProbability: number; maxPrefetch: number } {
  if (typeof navigator === "undefined") {
    return { enabled: false, minProbability: 0.5, maxPrefetch: 0 };
  }
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") {
    return { enabled: false, minProbability: 1, maxPrefetch: 0 };
  }
  if (conn?.effectiveType === "3g") {
    return { enabled: true, minProbability: 0.45, maxPrefetch: 1 };
  }
  return { enabled: true, minProbability: 0.25, maxPrefetch: 2 };
}
