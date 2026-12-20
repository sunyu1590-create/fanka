"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const HOVER_DELAY_MS = 120;
const TTL_MS = 60_000;

/**
 * 桌面端全局悬停意图预加载（Intent Prefetch）：
 * - 鼠标在同源站内链接上停留 ≥120ms 时，调用 router.prefetch 预热路由；
 * - 若卡片内含图片且尚未解码，后台预解码首图，点击进入即可零白屏衔接过渡动画；
 * - 自动尊重省流量模式（saveData）并跳过 /api/、/admin 等敏感或非页面路径。
 */
export default function IntentPrefetchBridge() {
  const router = useRouter();
  const seenRef = useRef<Map<string, number>>(new Map());
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") {
      return;
    }

    const clearPending = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const isEligibleHref = (anchor: HTMLAnchorElement): string | null => {
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return null;
      }
      if (anchor.target && anchor.target !== "_self") return null;
      if (anchor.hasAttribute("download")) return null;
      try {
        const parsed = new URL(rawHref, window.location.origin);
        if (parsed.origin !== window.location.origin) return null;
        if (parsed.pathname.startsWith("/api/") || parsed.pathname.startsWith("/admin")) return null;
        if (parsed.pathname === window.location.pathname && parsed.search === window.location.search) return null;
        return `${parsed.pathname}${parsed.search}`;
      } catch {
        return null;
      }
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const route = isEligibleHref(anchor);
      if (!route) return;

      const last = seenRef.current.get(route) || 0;
      if (Date.now() - last < TTL_MS) return;

      clearPending();
      timerRef.current = window.setTimeout(() => {
        seenRef.current.set(route, Date.now());
        if (seenRef.current.size > 160) {
          const oldest = seenRef.current.keys().next().value;
          if (oldest) seenRef.current.delete(oldest);
        }
        try {
          router.prefetch(route);
        } catch {
          /* ignore prefetch errors */
        }
        const img = anchor.querySelector("img") as HTMLImageElement | null;
        if (img && img.currentSrc && !img.complete && typeof img.decode === "function") {
          void img.decode().catch(() => undefined);
        }
      }, HOVER_DELAY_MS);
    };

    const onPointerOut = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("a[href]")) clearPending();
    };

    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.addEventListener("pointerout", onPointerOut, { passive: true });
    return () => {
      clearPending();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
    };
  }, [router]);

  return null;
}
