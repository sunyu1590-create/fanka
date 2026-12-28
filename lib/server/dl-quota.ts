import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { NextRequest } from "next/server";
import { clientIp } from "@/lib/server/client-ip";

/**
 * 安装包下载（.apk / .exe）按 IP + 自然日（UTC+8 / Asia/Shanghai）分层限速与配额模块。
 *
 * - [0, 1 GiB)：全速不限速（tier = "full"）
 * - [1 GiB, 10 GiB)：平滑令牌桶 / 节奏控制，平均 1 MB/s（tier = "throttled"）
 * - >= 10 GiB：停止下载并返回 429，次日 00:00 UTC+8 重置（tier = "blocked"）
 *
 * 字节按实际下发的 chunk 累计（不在请求开始时预扣整个文件大小），
 * 取消/断点续传均公平计费；快照以防抖 + 原子重命名方式落盘，重启不丢失。
 */

export const FREE_BYTES = 1 * 1024 * 1024 * 1024; // 1 GiB
export const THROTTLE_RATE_BPS = 1 * 1024 * 1024; // 1 MB/s
export const HARD_LIMIT_BYTES = 10 * 1024 * 1024 * 1024; // 10 GiB

const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 1500;
const DEFAULT_QUOTA_FILE = "/tmp/heika-dl-quota.json";
const MAX_IP_ENTRIES = 10_000;
const EVICT_TARGET_ENTRIES = 9_000;

export type DownloadTier = "full" | "throttled" | "blocked";

export interface QuotaStatus {
  day: string;
  ip: string;
  usedBytes: number;
  tier: DownloadTier;
  remainingFullBytes: number;
  remainingTotalBytes: number;
  retryAfterSeconds: number;
}

export interface QuotaThrottledStreamOptions {
  signal?: AbortSignal;
  throttleRateBps?: number;
  freeBytes?: number;
  hardLimitBytes?: number;
}

interface PersistedQuota {
  day: string;
  ips: Record<string, number>;
}

interface QuotaState {
  loaded: boolean;
  filePath: string;
  day: string;
  ips: Record<string, number>;
  ipCount: number;
  saveTimer: ReturnType<typeof setTimeout> | null;
  saving: boolean;
  dirtyWhileSaving: boolean;
}

export class QuotaExceededError extends Error {
  readonly code = "DL_QUOTA_EXCEEDED";
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message?: string) {
    super(message ?? "今日下载流量已达单 IP 上限（10 GiB），请于北京时间次日 00:00（UTC+8）重置后再试。");
    this.name = "QuotaExceededError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function getQuotaFilePath(): string {
  return process.env.DL_QUOTA_FILE?.trim() || DEFAULT_QUOTA_FILE;
}

/** 返回 UTC+8 (Asia/Shanghai) 当前日历日 YYYY-MM-DD。 */
export function getShanghaiDay(nowMs = Date.now()): string {
  const shifted = new Date(nowMs + SHANGHAI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** 距离下一个 UTC+8 零点（00:00 Asia/Shanghai）的秒数，至少为 1。 */
export function secondsUntilShanghaiMidnight(nowMs = Date.now()): number {
  const shifted = nowMs + SHANGHAI_OFFSET_MS;
  const msInDay = ((shifted % DAY_MS) + DAY_MS) % DAY_MS;
  return Math.max(1, Math.ceil((DAY_MS - msInDay) / 1000));
}

function sanitizeIp(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw.trim().replace(/[\r\n\t\0]/g, "");
  if (!cleaned) return "";
  // 限制最大长度并剔除明显异常控制字符，避免构造恶意超长 key。
  if (cleaned.length > 64) return cleaned.slice(0, 64);
  return cleaned;
}

/**
 * 安全提取客户端真实 IP：
 * 统一复用 `clientIp(req)`（取反向代理追加的 X-Forwarded-For 末段，不信任客户端伪造头）。
 */
export function extractDownloadClientIp(headers: Headers): string {
  const ip = clientIp({ headers } as NextRequest);
  return sanitizeIp(ip) || "unknown";
}

export function formatQuotaLimitHeader(): string {
  return "free=1GiB; throttle=1MB/s; hard=10GiB; reset=00:00+08:00";
}

const GLOBAL_KEY = "__heikaDlQuotaState__";
const globalStore = globalThis as typeof globalThis & { [GLOBAL_KEY]?: QuotaState };

function enforceIpCap(state: QuotaState, protectedKey?: string): void {
  if (state.ipCount <= MAX_IP_ENTRIES) return;
  const entries = Object.entries(state.ips);
  state.ipCount = entries.length;
  if (state.ipCount <= MAX_IP_ENTRIES) return;
  // 优先驱逐用量最小且未触发限速的条目，防止攻击者用小流量随机 IP 挤掉已限速/封禁的大流量 IP。
  entries.sort((a, b) => {
    const tierA = a[1] >= FREE_BYTES ? 1 : 0;
    const tierB = b[1] >= FREE_BYTES ? 1 : 0;
    if (tierA !== tierB) return tierA - tierB;
    return a[1] - b[1];
  });
  let remaining = state.ipCount;
  for (const [key] of entries) {
    if (remaining <= EVICT_TARGET_ENTRIES) break;
    if (key === protectedKey) continue;
    delete state.ips[key];
    remaining -= 1;
  }
  state.ipCount = remaining;
}

function getState(): QuotaState {
  const filePath = getQuotaFilePath();
  if (!globalStore[GLOBAL_KEY] || globalStore[GLOBAL_KEY]!.filePath !== filePath) {
    globalStore[GLOBAL_KEY] = {
      loaded: false,
      filePath,
      day: getShanghaiDay(),
      ips: Object.create(null) as Record<string, number>,
      ipCount: 0,
      saveTimer: null,
      saving: false,
      dirtyWhileSaving: false,
    };
  }
  const state = globalStore[GLOBAL_KEY]!;
  if (!state.loaded) {
    state.loaded = true;
    loadSnapshotSync(state);
  }
  return state;
}

function loadSnapshotSync(state: QuotaState): void {
  const today = getShanghaiDay();
  state.day = today;
  state.ips = Object.create(null) as Record<string, number>;
  state.ipCount = 0;
  try {
    if (!existsSync(state.filePath)) return;
    const raw = readFileSync(state.filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedQuota>;
    if (!parsed || parsed.day !== today || !parsed.ips || typeof parsed.ips !== "object") {
      // 旧日期快照直接丢弃（自动裁剪历史数据）。
      return;
    }
    for (const [ip, value] of Object.entries(parsed.ips)) {
      const safeKey = sanitizeIp(ip);
      if (safeKey && typeof value === "number" && Number.isFinite(value) && value > 0) {
        if (state.ips[safeKey] === undefined) state.ipCount += 1;
        state.ips[safeKey] = Math.floor(value);
      }
    }
    enforceIpCap(state);
  } catch {
    // 损坏或无权限读取时平滑降级为空表，不阻塞下载。
  }
}

function ensureCurrentDay(state: QuotaState, nowMs: number): string {
  const today = getShanghaiDay(nowMs);
  if (state.day !== today) {
    state.day = today;
    state.ips = Object.create(null) as Record<string, number>;
    state.ipCount = 0;
    scheduleSave(state);
  }
  return today;
}

function scheduleSave(state: QuotaState): void {
  if (state.saveTimer) return;
  const timer = setTimeout(() => {
    state.saveTimer = null;
    void persistSnapshot(state);
  }, SAVE_DEBOUNCE_MS);
  if (typeof timer.unref === "function") timer.unref();
  state.saveTimer = timer;
}

async function persistSnapshot(state: QuotaState): Promise<void> {
  if (state.saving) {
    state.dirtyWhileSaving = true;
    return;
  }
  state.saving = true;
  state.dirtyWhileSaving = false;
  const target = state.filePath;
  const tmpPath = `${target}.${process.pid}.${Date.now()}.tmp`;
  const payload: PersistedQuota = {
    day: state.day,
    ips: { ...state.ips },
  };
  try {
    const dir = dirname(target);
    await mkdir(dir, { recursive: true });
    await writeFile(tmpPath, JSON.stringify(payload), "utf8");
    await rename(tmpPath, target);
  } catch {
    try {
      await unlink(tmpPath);
    } catch {
      /* ignore cleanup failure */
    }
  } finally {
    state.saving = false;
    if (state.dirtyWhileSaving) {
      state.dirtyWhileSaving = false;
      scheduleSave(state);
    }
  }
}

/** 立即将当前配额快照落盘（主要用于测试或优雅关闭）。 */
export async function flushQuotaSnapshot(): Promise<void> {
  const state = getState();
  if (state.saveTimer) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
  }
  await persistSnapshot(state);
}

/** 仅供测试场景使用：重载指定快照文件。 */
export async function resetQuotaStateForTesting(filePath?: string): Promise<void> {
  const prev = globalStore[GLOBAL_KEY];
  if (prev?.saveTimer) clearTimeout(prev.saveTimer);
  if (filePath) process.env.DL_QUOTA_FILE = filePath;
  delete globalStore[GLOBAL_KEY];
  const next = getState();
  const raw = await readFile(next.filePath, "utf8").catch(() => null);
  if (!raw) return;
  loadSnapshotSync(next);
}

function buildStatus(day: string, ip: string, usedBytes: number, nowMs: number): QuotaStatus {
  const safeUsed = Math.max(0, Math.floor(usedBytes));
  let tier: DownloadTier = "full";
  if (safeUsed >= HARD_LIMIT_BYTES) tier = "blocked";
  else if (safeUsed >= FREE_BYTES) tier = "throttled";
  return {
    day,
    ip,
    usedBytes: safeUsed,
    tier,
    remainingFullBytes: Math.max(0, FREE_BYTES - safeUsed),
    remainingTotalBytes: Math.max(0, HARD_LIMIT_BYTES - safeUsed),
    retryAfterSeconds: secondsUntilShanghaiMidnight(nowMs),
  };
}

/** 查询某 IP 当日已用流量与分层状态（不产生扣减）。 */
export function getQuotaStatus(ip: string, nowMs = Date.now()): QuotaStatus {
  const state = getState();
  const day = ensureCurrentDay(state, nowMs);
  const key = sanitizeIp(ip) || "unknown";
  return buildStatus(day, key, state.ips[key] || 0, nowMs);
}

/** 按实际下发字节数记账并异步防抖落盘。 */
export function recordBytes(ip: string, bytes: number, nowMs = Date.now()): QuotaStatus {
  const state = getState();
  const day = ensureCurrentDay(state, nowMs);
  const key = sanitizeIp(ip) || "unknown";
  if (typeof bytes === "number" && Number.isFinite(bytes) && bytes > 0) {
    if (state.ips[key] === undefined) {
      state.ipCount += 1;
      if (state.ipCount > MAX_IP_ENTRIES) {
        enforceIpCap(state, key);
      }
    }
    state.ips[key] = (state.ips[key] || 0) + Math.floor(bytes);
    scheduleSave(state);
  }
  return buildStatus(day, key, state.ips[key] || 0, nowMs);
}

function destroyNodeStream(stream: NodeJS.ReadableStream): void {
  const destroyable = stream as NodeJS.ReadableStream & { destroy?: (err?: Error) => void };
  if (typeof destroyable.destroy === "function") {
    try {
      destroyable.destroy();
    } catch {
      /* ignore */
    }
  }
}

function toUint8Array(chunk: unknown): Uint8Array {
  if (chunk instanceof Uint8Array) return chunk;
  if (typeof chunk === "string") return Buffer.from(chunk);
  return Buffer.from(chunk as ArrayBufferLike);
}

/**
 * 将 Node.js 文件读取流包装为带配额记账与平滑限速的 Web ReadableStream。
 *
 * - 每个 chunk 发送前记账；
 * - 若起始即在 [1 GiB, 10 GiB) 或流传输途中越过 1 GiB，则平滑延迟后续 chunk 使平均速率约为 1 MB/s；
 * - 当累计字节达到 >= 10 GiB 时，立即销毁底层文件流并终止响应流；
 * - 客户端取消或 signal abort 时立即清理定时器、事件监听与底层文件描述符。
 */
export function createQuotaThrottledStream(
  fileStream: NodeJS.ReadableStream,
  ip: string,
  opts: QuotaThrottledStreamOptions = {},
): ReadableStream<Uint8Array> {
  const safeIp = sanitizeIp(ip) || "unknown";
  const rateBps = Math.max(1024, opts.throttleRateBps ?? THROTTLE_RATE_BPS);
  const freeBytes = opts.freeBytes ?? FREE_BYTES;
  const hardLimitBytes = opts.hardLimitBytes ?? HARD_LIMIT_BYTES;
  const signal = opts.signal;

  const iterator = (fileStream as AsyncIterable<unknown>)[Symbol.asyncIterator]();
  let closed = false;
  let nextAllowedAt = 0;
  let sleepTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveSleep: (() => void) | null = null;
  let activeController: ReadableStreamDefaultController<Uint8Array> | null = null;

  const clearSleep = () => {
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    if (resolveSleep) {
      const wake = resolveSleep;
      resolveSleep = null;
      wake();
    }
  };

  const cleanup = () => {
    clearSleep();
    if (signal) {
      signal.removeEventListener("abort", onAbort);
    }
  };

  const terminate = (err?: unknown) => {
    if (closed) return;
    closed = true;
    cleanup();
    destroyNodeStream(fileStream);
    void iterator.return?.().catch(() => {});
    if (activeController) {
      try {
        if (err !== undefined) {
          activeController.error(err);
        } else {
          activeController.close();
        }
      } catch {
        /* controller already closed/errored */
      }
    }
  };

  const onAbort = () => {
    const reason = signal?.reason instanceof Error
      ? signal.reason
      : new DOMException("Download aborted by client", "AbortError");
    terminate(reason);
  };

  const sleep = (ms: number): Promise<void> => {
    if (closed || ms <= 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      resolveSleep = resolve;
      sleepTimer = setTimeout(() => {
        sleepTimer = null;
        resolveSleep = null;
        resolve();
      }, ms);
    });
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      activeController = controller;
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
    },

    async pull(controller) {
      activeController = controller;
      if (closed) return;

      try {
        const step = await iterator.next();
        if (closed) return;
        if (step.done) {
          terminate();
          return;
        }

        const chunk = toUint8Array(step.value);
        if (chunk.byteLength === 0) return;

        const before = getQuotaStatus(safeIp);
        if (before.usedBytes >= hardLimitBytes) {
          terminate(new QuotaExceededError(before.retryAfterSeconds));
          return;
        }

        const after = recordBytes(safeIp, chunk.byteLength);

        // 达到或越过 1 GiB 免费额度后启用平滑节奏控制（不中断当前 chunk，仅平均限速 1 MB/s）。
        if (after.usedBytes > freeBytes) {
          const throttledBytes = before.usedBytes >= freeBytes
            ? chunk.byteLength
            : after.usedBytes - freeBytes;
          const now = Date.now();
          if (nextAllowedAt < now) nextAllowedAt = now;
          const waitMs = nextAllowedAt - now;
          nextAllowedAt += (throttledBytes / rateBps) * 1000;
          if (waitMs > 0) {
            await sleep(waitMs);
            if (closed) return;
          }
        }

        // 先尝试判断是否已触及 10 GiB 硬上限；触及后立即干净终止。
        if (after.usedBytes >= hardLimitBytes) {
          terminate(new QuotaExceededError(after.retryAfterSeconds));
          return;
        }

        controller.enqueue(chunk);
      } catch (err) {
        if (closed) return;
        terminate(err);
      }
    },

    cancel() {
      if (closed) return;
      closed = true;
      cleanup();
      destroyNodeStream(fileStream);
      void iterator.return?.().catch(() => {});
    },
  });
}
