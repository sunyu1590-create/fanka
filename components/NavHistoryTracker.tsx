"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  consumeRestoreScroll,
  currentRelativeUrl,
  recordNavigation,
  saveCurrentScroll,
} from "@/lib/nav-history";
import {
  recordParentEdge,
  sanitizeInternalHref,
  setOneShotNavDirection,
  splitPathAndQuery,
  type NavDirection,
} from "@/lib/nav-token";
import { isSameSpaceTabSwitch } from "@/lib/loading-scenes";
import {
  isVtDisabled,
  markRouteVisited,
  notifyRouteCommitted,
  runRouteViewTransition,
  triggerCachedRouteSlide,
} from "@/lib/nav-transition";
import { warmVideoFeedFetch } from "@/lib/client/video-feed-cache";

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
      if (Math.abs(window.scrollY - targetY) > 40) {
        retryTimer = window.setTimeout(() => {
          applyScroll();
        }, 140);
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
 * 监听全站 App Router 路由与 query 变化：
 * 1. 维护无环父子边表（配合 `?from=` 令牌彻底消除返回死循环）；
 * 2. 捕获内部 `<a href>` 点击，自动区分同空间底栏 Tab（无推拉）与跨层级子页（轻壳先推 / 缓存滑回）；
 * 3. 在路由提交瞬间记录已访问缓存并通知过渡宿主放行正文渐显；
 * 4. 在浏览器后退或父子返回时准确恢复上次滚动位置并同步桌面端外壳。
 */
export default function NavHistoryTracker() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams?.toString() || "";
  const fullUrl = query ? `${pathname}?${query}` : pathname;
  const popstateRef = useRef(false);
  const routerRef = useRef(router);
  routerRef.current = router;

  // Notify ViewTransition coordinator as soon as React commits the new route tree.
  useLayoutEffect(() => {
    notifyRouteCommitted(fullUrl);
  }, [fullUrl]);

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
      markRouteVisited(url);
      setOneShotNavDirection("pop");
      notifyRouteCommitted(url);
      recordNavigation(url, { fromPopState: true });
      notifyDesktopShellUrl();
      triggerCachedRouteSlide("pop", 240);
      const restoreY = consumeRestoreScroll(url);
      if (restoreY !== null) {
        restoreScrollSmoothly(restoreY);
      }
    };
    const onHide = () => saveCurrentScroll();
    const onClickCapture = (event: MouseEvent) => {
      saveCurrentScroll();
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref.startsWith("/") || rawHref.startsWith("//")) return;
      const safe = sanitizeInternalHref(rawHref);
      if (!safe) return;
      // Skip non-page routes (API, downloads, admin, auth redirects)
      if (
        safe.startsWith("/api/") ||
        safe.startsWith("/dl/") ||
        safe.startsWith("/auth/") ||
        safe.startsWith("/admin")
      ) {
        return;
      }
      const curUrl = currentRelativeUrl();
      const curPath = splitPathAndQuery(curUrl).pathname;
      const destPath = splitPathAndQuery(safe).pathname;
      if (curPath === destPath) return;

      // Same-space peer tab switches (e.g. App Center bottom nav): NO push/pop slide, NO loading shell!
      const isTabSwitch = anchor.hasAttribute("data-nav-tab") || isSameSpaceTabSwitch(curPath, destPath);
      if (isTabSwitch) {
        setOneShotNavDirection("tab");
        if (!isVtDisabled()) {
          triggerCachedRouteSlide("tab", 130);
        }
        return;
      }

      recordParentEdge(safe, curUrl, window.scrollY || 0, true);
      const dir: NavDirection =
        destPath === "/videos" ? "zoom" : curPath === "/videos" ? "zoom-out" : "push";
      setOneShotNavDirection(dir);

      if (destPath === "/videos") {
        const destQs = splitPathAndQuery(safe).search;
        const startParam = new URLSearchParams(destQs.startsWith("?") ? destQs.slice(1) : destQs).get("start") || "";
        void warmVideoFeedFetch({ startId: startParam });
      }

      // Unified Shell-First push (uncached) / pure GPU slide (cached) for cross-route `<Link>` clicks.
      // Bubble React `onClick` handlers on the anchor still execute normally.
      if (
        !anchor.hasAttribute("data-no-vt") &&
        !anchor.closest("[data-no-vt]") &&
        !isVtDisabled()
      ) {
        event.preventDefault();
        runRouteViewTransition(dir, () => routerRef.current.push(safe), { targetHref: safe });
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("click", onClickCapture, { capture: true });
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("click", onClickCapture, { capture: true });
    };
  }, []);

  return null;
}
