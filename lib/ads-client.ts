import { browserDb } from "./browser-db";

// 广告客户端封装：失败静默、超时 3 秒放弃、不重试轰炸。
// 曝光/点击上报绝不阻塞交互；金额与会员过滤一律由服务端完成。

export type ServedAd = {
  slot: string;
  placementId?: string;
  creativeId?: string;
  kind: "text" | "image" | "native";
  title: string;
  body: string | null;
  image: string | null;
  landingUrl: string | null;
  isSponsored?: boolean;
  fallback?: boolean;
};

type RawServed = ServedAd & { image?: string | null };

async function authHeaders(): Promise<HeadersInit> {
  try {
    const db = await browserDb();
    const { data } = await db.auth.getSession();
    return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
  } catch {
    return {};
  }
}

/** 请求指定广告位的填充内容；无填充/超时/失败一律返回 null（调用方渲染空）。 */
export async function serveAd(slot: string, surface: "web" | "app", signal?: AbortSignal): Promise<ServedAd | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      const headers = await authHeaders();
      const response = await fetch(`/api/v1/ads/serve?slot=${encodeURIComponent(slot)}&surface=${surface}`, {
        cache: "no-store",
        headers,
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const result = (await response.json().catch(() => null)) as { data?: RawServed[] } | null;
      const ad = result?.data?.[0];
      if (!ad || !ad.title) return null;
      return ad;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  } catch {
    return null;
  }
}

type AdEvent = { placementId: string; creativeId: string; slot: string; kind: "impression" | "click" | "close"; surface: "web" | "app" };

const queue: AdEvent[] = [];
let flushing = false;

/** 批量上报（内部攒批，一次最多 20 条）；任何失败静默。 */
export async function trackAdEvent(event: AdEvent): Promise<void> {
  if (!event.placementId || !event.creativeId) return;
  queue.push(event);
  if (queue.length >= 20) {
    await flushAdEvents();
    return;
  }
  // 轻量攒批：同帧多次曝光合并为一次请求
  if (!flushing) {
    flushing = true;
    setTimeout(() => { void flushAdEvents(); }, 800);
  }
}

async function flushAdEvents(): Promise<void> {
  const batch = queue.splice(0, 20);
  if (!batch.length) { flushing = false; return; }
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(await authHeaders() as Record<string, string>) };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      await fetch("/api/v1/ads/events", {
        method: "POST",
        headers,
        body: JSON.stringify({ events: batch }),
        signal: controller.signal,
        keepalive: true,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // 静默丢弃，不重试轰炸
  } finally {
    flushing = false;
    if (queue.length) {
      flushing = true;
      setTimeout(() => { void flushAdEvents(); }, 800);
    }
  }
}

/** 落地页中转链接：必须经过服务端 302 跳转并记录点击。 */
export function adClickUrl(placementId: string, surface: "web" | "app" = "web"): string {
  return `/api/v1/ads/click?p=${encodeURIComponent(placementId)}&s=${surface}`;
}

const CLOSED_PREFIX = "ad-closed:";
const CLOSED_TTL = 24 * 3600_000;

/** 关闭状态写 localStorage（creativeId → 过期时间，24h 内不再展示同一素材）。 */
export function closeAd(creativeId: string): void {
  try {
    localStorage.setItem(`${CLOSED_PREFIX}${creativeId}`, String(Date.now() + CLOSED_TTL));
  } catch { /* 隐私模式等场景静默 */ }
}

export function isAdClosed(creativeId: string): boolean {
  try {
    const raw = localStorage.getItem(`${CLOSED_PREFIX}${creativeId}`);
    if (!raw) return false;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= Date.now()) {
      localStorage.removeItem(`${CLOSED_PREFIX}${creativeId}`);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
