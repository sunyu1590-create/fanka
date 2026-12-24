"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  getAdaptivePredictionThreshold,
  predictNextRoutes,
  recordRouteTransition,
} from "@/lib/route-predictor";

const HOVER_DELAY_MS = 120;
const TTL_MS = 60_000;
const MAX_SEEN = 160;
const MAX_VIEWPORT_PREFETCH_PER_PAGE = 8;
const MAX_CONCURRENT_IDLE_PREFETCH = 3;

const BLOCKED_PREFIXES = ["/api/", "/admin", "/auth/", "/dl/"];

type NetworkConnection = {
  saveData?: boolean;
  effectiveType?: string;
};

function isConstrainedNetwork(): boolean {
  if (typeof navigator === "undefined") return true;
  const conn = (navigator as Navigator & { connection?: NetworkConnection }).connection;
  return Boolean(conn?.saveData || conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g");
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
 * 统一四层自适应预加载引擎（替换原单一桌面悬停预加载，避免重复/冲突预取）：
 * 1. Hover / Touch 意图预加载：桌面端悬停 ≥120ms、移动端 pointerdown 即刻预热路由与首图解码；
 * 2. Quicklink 视口空闲预加载：IntersectionObserver + requestIdleCallback + 并发限流（每页最多 8 条）；
 * 3. Speculation Rules API：支持该特性的浏览器注入 moderate 级同源预取规则；
 * 4. 马尔可夫路由预测（Guess.js 思路）：按用户历史跳转概率在空闲期预取 Top-N 下一页；
 * 全链路尊重 saveData 与 2G/slow-2g 弱网保护，跳过 /api/、/admin、/auth/、/dl/。
 */
export default function IntentPrefetchBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const seenRef = useRef<Map<string, number>>(new Map());
  const timerRef = useRef<number | null>(null);
  const prevPathRef = useRef<string | null>(null);

  const prefetchRoute = (route: string, anchor?: HTMLAnchorElement | null) => {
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

  // Layer 3: Speculation Rules API（浏览器原生投机预取，仅注入一次，自动避开敏感路径）
  useEffect(() => {
    if (typeof document === "undefined" || isConstrainedNetwork()) return;
    const supports =
      typeof HTMLScriptElement !== "undefined" &&
      typeof HTMLScriptElement.supports === "function" &&
      HTMLScriptElement.supports("speculationrules");
    if (!supports) return;

    const existing = document.querySelector('script[data-heika-speculation="1"]');
    if (existing) return;

    const script = document.createElement("script");
    script.type = "speculationrules";
    script.dataset.heikaSpeculation = "1";
    script.textContent = JSON.stringify({
      prefetch: [
        {
          source: "document",
          where: {
            and: [
              { href_matches: "/*" },
              { not: { href_matches: "/api/*" } },
              { not: { href_matches: "/admin*" } },
              { not: { href_matches: "/auth/*" } },
              { not: { href_matches: "/dl/*" } },
              { not: { selector_matches: "[download], [target='_blank']" } },
            ],
          },
          eagerness: "moderate",
        },
      ],
    });
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, []);

  // Layer 4: 马尔可夫路由转移记录与空闲预测预取
  useEffect(() => {
    if (typeof window === "undefined" || !pathname) return;
    const prev = prevPathRef.current;
    if (prev && prev !== pathname) {
      recordRouteTransition(prev, pathname);
    }
    prevPathRef.current = pathname;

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
  }, [pathname, router]);

  // Layer 1 & Layer 2: 悬停/触控意图 + Quicklink 视口空闲预取
  useEffect(() => {
    if (typeof window === "undefined" || isConstrainedNetwork()) return;

    const clearPending = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const route = isEligibleHref(anchor);
      if (!route) return;

      clearPending();
      timerRef.current = window.setTimeout(() => {
        prefetchRoute(route, anchor);
      }, HOVER_DELAY_MS);
    };

    const onPointerOut = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("a[href]")) clearPending();
    };

    // 移动端按下瞬间提前预热（比 click 提前 ~80-150ms）
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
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

    const flushIdleQueue = () => {
      cancelIdleFlush = null;
      if (isConstrainedNetwork()) {
        idleQueue.length = 0;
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

    let io: IntersectionObserver | null = null;
    const cancelInitialScan = scheduleIdle(() => {
      if (typeof IntersectionObserver === "undefined" || isConstrainedNetwork()) return;
      io = new IntersectionObserver(
        (entries) => {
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

    return () => {
      clearPending();
      cancelInitialScan();
      cancelIdleFlush?.();
      io?.disconnect();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [pathname, router]);

  return null;
}
