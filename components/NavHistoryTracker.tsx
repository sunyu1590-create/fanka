"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  consumeRestoreScroll,
  currentRelativeUrl,
  recordNavigation,
  saveCurrentScroll,
} from "@/lib/nav-history";

type TauriInternals = {
  invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
};

function notifyDesktopShellUrl() {
  if (typeof window === "undefined") return;
  try {
    const invoke = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__?.invoke;
    if (typeof invoke === "function") {
      void invoke("report_nav_url", { url: window.location.href }).catch(() => {});
    }
  } catch {
    /* ignore when not running in Tauri shell */
  }
}

function restoreScrollSmoothly(targetY: number): () => void {
  let cancelled = false;
  let retryTimer: number | null = null;
  let raf2: number | null = null;

  const applyScroll = () => {
    if (cancelled) return;
    window.scrollTo({ top: targetY, behavior: "instant" as ScrollBehavior });
  };

  const raf1 = window.requestAnimationFrame(() => {
    if (cancelled) return;
    applyScroll();
    raf2 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      applyScroll();
      // Async-hydrated lists may still be expanding on first paint; retry once briefly if short
      if (Math.abs(window.scrollY - targetY) > 40) {
        retryTimer = window.setTimeout(() => {
          applyScroll();
        }, 120);
      }
    });
  });

  return () => {
    cancelled = true;
    window.cancelAnimationFrame(raf1);
    if (raf2 !== null) window.cancelAnimationFrame(raf2);
    if (retryTimer !== null) window.clearTimeout(retryTimer);
  };
}

/**
 * 监听全站 App Router 路由与 query 变化，维护 sessionStorage 站内浏览栈，
 * 同步桌面端外壳顶部导航状态，并在返回上一页时准确恢复上次滚动位置。
 */
export default function NavHistoryTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams?.toString() || "";
  const fullUrl = query ? `${pathname}?${query}` : pathname;
  const popstateRef = useRef(false);

  useEffect(() => {
    const fromPopState = popstateRef.current;
    popstateRef.current = false;
    recordNavigation(fullUrl, { fromPopState });
    notifyDesktopShellUrl();

    const restoreY = consumeRestoreScroll(fullUrl);
    if (restoreY !== null) {
      return restoreScrollSmoothly(restoreY);
    }
  }, [fullUrl]);

  useEffect(() => {
    const onPopState = () => {
      popstateRef.current = true;
      const url = currentRelativeUrl();
      recordNavigation(url, { fromPopState: true });
      notifyDesktopShellUrl();
      const restoreY = consumeRestoreScroll(url);
      if (restoreY !== null) {
        restoreScrollSmoothly(restoreY);
      }
    };
    const onHide = () => saveCurrentScroll();
    const onClick = () => saveCurrentScroll();
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("click", onClick, { capture: true, passive: true });
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  return null;
}
