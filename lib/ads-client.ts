import { browserDb } from "./browser-db";
// 广告客户端封装：失败静默、超时 3 秒放弃、不重试轰炸。
// 曝光/点击上报绝不阻塞交互；金额与会员过滤一律由服务端完成。
export type ServedAd = {
  slot: string;
  format?: string;
  placementId?: string;
  creativeId?: string;
  kind: "text" | "image" | "native" | "video" | string;
  title: string;
  body: string | null;
  image: string | null;
  landingUrl: string | null;
  extraMeta?: {
    iconUrl?: string;
    tagline?: string;
    categoryName?: string;
    ctaLabel?: string;
    ratingDisplay?: string;
    downloadsDisplay?: string;
    targetAppSlug?: string;
  };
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
const ANON_KEY_ID = "heika-ad-anon";
/** 会话级匿名标识：仅用于频控与隐藏去重，不使用设备指纹，可随时清除。 */
export function adAnonKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(ANON_KEY_ID);
    const valid = existing && /^[a-z0-9]{16,32}$/.test(existing);
    if (valid) return existing;
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    const generated = Array.from(bytes).map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);
    window.localStorage.setItem(ANON_KEY_ID, generated);
    return generated;
  } catch {
    return "";
  }
}
function deviceKind(): "desktop" | "mobile" {
  if (typeof window === "undefined") return "desktop";
  return window.matchMedia("(max-width: 900px)").matches ? "mobile" : "desktop";
}
/** 批量请求多个广告位（单次请求，页面切换即取消）；失败/超时一律返回空表。 */
export async function serveAds(slots: string[], surface: "web" | "app", signal?: AbortSignal): Promise<ServedAd[]> {
  const valid = Array.from(new Set(slots.filter(Boolean))).slice(0, 8);
  if (!valid.length) return [];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort);
    try {
      const headers = {
        ...(await authHeaders() as Record<string, string>),
        ...(adAnonKey() ? { "x-ad-anon": adAnonKey() } : {}),
      };
      const query = new URLSearchParams({ slots: valid.join(","), surface, device: deviceKind() });
      const response = await fetch(`/api/v1/ads/serve?${query.toString()}`, {
        cache: "no-store",
        headers,
        signal: controller.signal,
      });
      if (!response.ok) return [];
      const result = (await response.json().catch(() => null)) as { data?: RawServed[] } | null;
      return (result?.data || []).filter((ad) => ad && ad.slot && ad.title);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  } catch {
    return [];
  }
}
/** 请求指定广告位的填充内容；无填充/超时/失败一律返回 null（调用方渲染空）。 */
export async function serveAd(slot: string, surface: "web" | "app", signal?: AbortSignal): Promise<ServedAd | null> {
  const list = await serveAds([slot], surface, signal);
  return list[0] || null;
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
/** 不感兴趣 / 隐藏广告：本地立即生效 + 服务端记录（隐藏后不再补位）。 */
export async function hideAd(ad: ServedAd, action: "not_interested" | "hide" = "hide"): Promise<void> {
  if (ad.creativeId) closeAd(ad.creativeId);
  try {
    const headers = {
      "Content-Type": "application/json",
      ...(await authHeaders() as Record<string, string>),
      ...(adAnonKey() ? { "x-ad-anon": adAnonKey() } : {}),
    };
    await fetch("/api/v1/ads/feedback", {
      method: "POST",
      headers,
      body: JSON.stringify({ creativeId: ad.creativeId, slot: ad.slot, action }),
      keepalive: true,
    });
  } catch { /* 静默 */ }
}
/** 举报广告：记录广告 ID、广告位、原因与必要上下文。 */
export async function reportAd(ad: ServedAd, reason: string, note?: string): Promise<boolean> {
  try {
    const headers = {
      "Content-Type": "application/json",
      ...(await authHeaders() as Record<string, string>),
      ...(adAnonKey() ? { "x-ad-anon": adAnonKey() } : {}),
    };
    const response = await fetch("/api/v1/ads/report", {
      method: "POST",
      headers,
      body: JSON.stringify({
        creativeId: ad.creativeId,
        placementId: ad.placementId,
        slot: ad.slot,
        reason,
        note: note || null,
        context: { page: typeof window !== "undefined" ? window.location.pathname : "", device: deviceKind() },
      }),
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}
