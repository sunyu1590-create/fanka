/**
 * 翻卡离线容错与静默重试队列
 * 当弱网或瞬时异常导致翻卡写入失败时，先在本地缓存待同步任务，
 * 网络恢复或页面重新可见时按指数退避静默补发，不打断用户阅读。
 */

import { cloudRequest } from "@/lib/cloud";

type PendingFlip = {
  postId: string | number;
  idempotencyKey: string;
  attempts: number;
  nextRetryAt: number;
  createdAt: number;
};

const QUEUE_KEY = "heika:flip-retry-queue:v1";
const MAX_ATTEMPTS = 5;

function readQueue(): PendingFlip[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeQueue(list: PendingFlip[]) {
  if (typeof window === "undefined") return;
  try {
    if (!list.length) window.localStorage.removeItem(QUEUE_KEY);
    else window.localStorage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-30)));
  } catch {
    // 忽略存储异常
  }
}

export function enqueueFlipRetry(postId: string | number, idempotencyKey: string) {
  const list = readQueue();
  if (list.some((item) => item.idempotencyKey === idempotencyKey)) return;
  list.push({
    postId,
    idempotencyKey,
    attempts: 0,
    nextRetryAt: Date.now() + 2000,
    createdAt: Date.now(),
  });
  writeQueue(list);
}

let flushing = false;

export async function flushFlipRetryQueue(): Promise<number> {
  if (typeof window === "undefined" || flushing) return 0;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return 0;
  const list = readQueue();
  if (!list.length) return 0;
  flushing = true;
  let succeeded = 0;
  const now = Date.now();
  const remaining: PendingFlip[] = [];
  try {
    for (const item of list) {
      if (item.nextRetryAt > now) {
        remaining.push(item);
        continue;
      }
      try {
        await cloudRequest("/api/v1/library-state", {
          action: "flip",
          id: item.postId,
          idempotencyKey: item.idempotencyKey,
        });
        succeeded += 1;
      } catch {
        const nextAttempts = item.attempts + 1;
        if (nextAttempts < MAX_ATTEMPTS) {
          remaining.push({
            ...item,
            attempts: nextAttempts,
            nextRetryAt: Date.now() + Math.min(60_000, 2000 * Math.pow(2, nextAttempts)),
          });
        }
      }
    }
    writeQueue(remaining);
  } finally {
    flushing = false;
  }
  return succeeded;
}

export function bindFlipRetryListeners(): () => void {
  if (typeof window === "undefined") return () => {};
  const trigger = () => {
    if (document.visibilityState === "visible") void flushFlipRetryQueue();
  };
  window.addEventListener("online", trigger);
  document.addEventListener("visibilitychange", trigger);
  void flushFlipRetryQueue();
  return () => {
    window.removeEventListener("online", trigger);
    document.removeEventListener("visibilitychange", trigger);
  };
}
