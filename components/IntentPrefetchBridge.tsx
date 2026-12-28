"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  getAdaptivePredictionThreshold,
  predictNextRoutes,
  recordRouteTransition,
} from "@/lib/route-predictor";

const HOVER_DELAY_MS = 120;
const TTL_MS = 60_000;
const MAX_SEEN = 160;
const MAX_VIEWPORT_PREFETCH_PER_PAGE = 4;
const MAX_CONCURRENT_IDLE_PREFETCH = 2;

const BLOCKED_PREFIXES = ["/api/", "/admin", "/auth/", "/dl/"];

type NetworkConnection = {
  saveData?: boolean;
  effectiveType?: string;
  rtt?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

function getNetworkConnection(): NetworkConnection | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetworkConnection }).connection;
}

function isConstrainedNetwork(): boolean {
  if (typeof navigator === "undefined") return true;
  const conn = getNetworkConnection();
  return Boolean(
    conn?.saveData ||
      conn?.effectiveType === "slow-2g" ||
      conn?.effectiveType === "2g" ||
      conn?.effectiveType === "3g" ||
      (typeof conn?.rtt === "number" && conn.rtt > 500),
  );
}

function scheduleIdle(fn: () => void, timeout = 2000): () => void {
  if (typeof window === "undefined") return () => {};
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback(fn, { timeout });
    return () => win.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 250);
  return () => window.clearTimeout(id);
}

function isEligibleHref(anchor: HTMLAnchorElement): string | null {
  const rawHref = anchor.getAttribute("href");
  if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
    return null;
  }
  if (anchor.target && anchor.target !== "_self") return null;
  if (anchor.hasAttribute("download")) return null;
  try {
    const parsed = new URL(rawHref, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    if (BLOCKED_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix))) return null;
    if (parsed.pathname === window.location.pathname && parsed.search === window.location.search) return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/**
 * 统一三层自适应预加载引擎（移除与 Quicklink IO / Next `<Link>` 叠加的 Speculation Rules）：
 * 1. Hover / Touch 意图预加载：桌面端悬停 ≥120ms、移动端 pointerdown 即刻预热路由与首图解码；
 * 2. Quicklink 视口空闲预加载：IntersectionObserver + requestIdleCallback + 并发限流（每页最多 4 条，并发 2）；
 * 3. 马尔可夫路由预测（Guess.js 思路）：按用户历史跳转概率在空闲期预取 Top-N 下一页；
 * 全链路尊重 saveData、3G/2G/slow-2g 及高 RTT (>500ms) 弱网保护，并监听网络变更动态启停，跳过 /api/、/admin、/auth/、/dl/。
 */
export default function IntentPrefetchBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const seenRef = useRef<Map<string, number>>(new Map());
  const timerRef = useRef<number | null>(null);
  const prevPathRef = useRef<string | null>(null);
  const [netConstrained, setNetConstrained] = useState(false);

  const prefetchRoute = (route: string, anchor?: HTMLAnchorElement | null) => {
    if (isConstrainedNetwork()) return false;
    const now = Date.now();
    const last = seenRef.current.get(route) || 0;
    if (now - last < TTL_MS) return false;

    seenRef.current.set(route, now);
    if (seenRef.current.size > MAX_SEEN) {
      const oldest = seenRef.current.keys().next().value;
      if (oldest) seenRef.current.delete(oldest);
    }
    try {
      router.prefetch(route);
    } catch {
      /* ignore prefetch errors */
    }
    const img = anchor?.querySelector("img") as HTMLImageElement | null;
    if (img && img.complete && typeof img.decode === "function") {
      void img.decode().catch(() => {});
    }
    return true;
  };

  // 监听网络状态变更（Wi-Fi 切弱网时动态停用，恢复后重新启用）
  useEffect(() => {
    const conn = getNetworkConnection();
    const syncNetworkState = () => {
      const next = isConstrainedNetwork();
      setNetConstrained((prev) => (prev === next ? prev : next));
    };
    syncNetworkState();
    conn?.addEventListener?.("change", syncNetworkState);
    return () => {
      conn?.removeEventListener?.("change", syncNetworkState);
    };
  }, []);

  // Layer 3: 马尔可夫路由转移记录与空闲预测预取
  useEffect(() => {
    if (typeof window === "undefined" || !pathname) return;
    const prev = prevPathRef.current;
    if (prev && prev !== pathname) {
      recordRouteTransition(prev, pathname);
    }
    prevPathRef.current = pathname;

    if (netConstrained || isConstrainedNetwork()) return;
    const policy = getAdaptivePredictionThreshold();
    if (!policy.enabled) return;

    return scheduleIdle(() => {
      if (isConstrainedNetwork()) return;
      const predictions = predictNextRoutes(pathname, {
        limit: policy.maxPrefetch,
        minProbability: policy.minProbability,
      });
      for (const item of predictions) {
        prefetchRoute(item.route);
      }
    }, 1800);
  }, [pathname, router, netConstrained]);

  // Layer 1 & Layer 2: 悬停/触控意图 + Quicklink 视口空闲预取
  useEffect(() => {
    if (typeof window === "undefined" || netConstrained || isConstrainedNetwork()) return;

    const clearPending = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch" || isConstrainedNetwork()) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const route = isEligibleHref(anchor);
      if (!route) return;

      clearPending();
      timerRef.current = window.setTimeout(() => {
        if (!isConstrainedNetwork()) prefetchRoute(route, anchor);
      }, HOVER_DELAY_MS);
    };

    const onPointerOut = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("a[href]")) clearPending();
    };

    // 移动端按下瞬间提前预热（比 click 提前 ~80-150ms）
    const onPointerDown = (event: PointerEvent) => {
      if ((event.pointerType !== "touch" && event.pointerType !== "pen") || isConstrainedNetwork()) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const route = isEligibleHref(anchor);
      if (!route) return;
      prefetchRoute(route, anchor);
    };

    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.addEventListener("pointerout", onPointerOut, { passive: true });
    document.addEventListener("pointerdown", onPointerDown, { passive: true });

    // Layer 2: Quicklink 视口空闲预取（每页限流，防止带宽浪费）
    let viewportPrefetchedCount = 0;
    const idleQueue: string[] = [];
    let cancelIdleFlush: (() => void) | null = null;
    let io: IntersectionObserver | null = null;

    const flushIdleQueue = () => {
      cancelIdleFlush = null;
      if (isConstrainedNetwork()) {
        idleQueue.length = 0;
        io?.disconnect();
        return;
      }
      let batch = 0;
      while (
        idleQueue.length > 0 &&
        batch < MAX_CONCURRENT_IDLE_PREFETCH &&
        viewportPrefetchedCount < MAX_VIEWPORT_PREFETCH_PER_PAGE
      ) {
        const nextRoute = idleQueue.shift();
        if (!nextRoute) continue;
        if (prefetchRoute(nextRoute)) {
          viewportPrefetchedCount += 1;
          batch += 1;
        }
      }
      if (idleQueue.length > 0 && viewportPrefetchedCount < MAX_VIEWPORT_PREFETCH_PER_PAGE) {
        cancelIdleFlush = scheduleIdle(flushIdleQueue, 2500);
      }
    };

    const cancelInitialScan = scheduleIdle(() => {
      if (typeof IntersectionObserver === "undefined" || isConstrainedNetwork()) return;
      io = new IntersectionObserver(
        (entries) => {
          if (isConstrainedNetwork()) {
            idleQueue.length = 0;
            cancelIdleFlush?.();
            cancelIdleFlush = null;
            io?.disconnect();
            return;
          }
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const anchor = entry.target as HTMLAnchorElement;
            io?.unobserve(anchor);
            if (viewportPrefetchedCount >= MAX_VIEWPORT_PREFETCH_PER_PAGE) {
              io?.disconnect();
              return;
            }
            const route = isEligibleHref(anchor);
            if (!route || idleQueue.includes(route)) continue;
            idleQueue.push(route);
            if (!cancelIdleFlush) {
              cancelIdleFlush = scheduleIdle(flushIdleQueue, 2200);
            }
          }
        },
        { rootMargin: "120px 0px" },
      );

      const anchors = document.querySelectorAll<HTMLAnchorElement>("a[href]");
      let observed = 0;
      for (const anchor of anchors) {
        if (observed >= 36) break;
        if (isEligibleHref(anchor)) {
          io.observe(anchor);
          observed += 1;
        }
      }
    }, 1500);

    const conn = getNetworkConnection();
    const onConnectionChange = () => {
      if (!isConstrainedNetwork()) return;
      clearPending();
      cancelInitialScan();
      cancelIdleFlush?.();
      cancelIdleFlush = null;
      idleQueue.length = 0;
      io?.disconnect();
    };
    conn?.addEventListener?.("change", onConnectionChange);

    return () => {
      conn?.removeEventListener?.("change", onConnectionChange);
      clearPending();
      cancelInitialScan();
      cancelIdleFlush?.();
      io?.disconnect();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [pathname, router, netConstrained]);

  return null;
}
