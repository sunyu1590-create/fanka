/**
 * HEIKA Unified Shell-First Navigation Transition Engine (3.02.0)
 *
 * Replaces fragile full-page `document.startViewTransition` bitmap snapshots with a
 * deterministic, pure-GPU (`transform` + `opacity` only) two-tier model:
 *
 * - `tab` (same-space hub switches, e.g. App Center bottom nav): ZERO slide, ZERO shell,
 *   whisper-light in-place settle (or instant under `turboMode`).
 * - Tier 1 — Uncached forward push/zoom (`push` / `zoom` to an unvisited route):
 *   Slides in a lightweight fixed-position Shell Curtain (top bar + scene icon + label + hairline)
 *   at locked 60fps, triggers the route change on the next frame, waits for commit + clearance of
 *   `[data-heika-loading="1"]`, then fades the curtain out (`160ms` opacity) revealing the page.
 * - Tier 2 — Cached / visited route OR return (`pop` / `zoom-out`):
 *   ZERO "loading" text, ZERO curtain. Runs a lightweight pure-`translate3d` slide-in directly
 *   on `<html>` (`data-route-slide="pop" | "push" | "zoom-out"`), with NO `filter`, NO `blur`,
 *   and NO animated `box-shadow` so iOS Safari (even in Low Power Mode) never flashes or ghosts.
 */

import {
  normalizePathname,
  resolveLoadingSceneFromPath,
  type LoadingSceneId,
} from "./loading-scenes";
import { setNavDirection, setOneShotNavDirection, splitPathAndQuery, type NavDirection } from "./nav-token";

export const VT_CROSS_ROUTE_ATTR = "data-vt-cross-route";
export const ROUTE_SLIDE_ATTR = "data-route-slide";

export type NavShellState = {
  id: number;
  scene: LoadingSceneId;
  dir: NavDirection;
  phase: "entering" | "holding" | "revealing";
  fromUrl: string;
  targetUrl: string;
};

type Listener = (state: NavShellState | null) => void;

const listeners = new Set<Listener>();
const visitedPaths = new Set<string>();
const MAX_VISITED = 80;

let seq = 0;
let activeShell: NavShellState | null = null;
let minEnterDone = false;
let routeCommitted = false;
let enterTimer: number | null = null;
let revealTimer: number | null = null;
let safetyTimer: number | null = null;
let triggerTimer: number | null = null;
let slideClearTimer: number | null = null;
let loadingObserver: MutationObserver | null = null;
let crossRouteFlag = false;

function currentUrlKey(): string {
  if (typeof window === "undefined") return "/";
  return splitPathAndQuery(`${window.location.pathname}${window.location.search}`).clean;
}

function normalizeUrlKey(raw: string): string {
  return splitPathAndQuery(raw).clean;
}

function emit(next: NavShellState | null) {
  activeShell = next;
  if (typeof document !== "undefined") {
    if (next) {
      crossRouteFlag = true;
      document.documentElement.setAttribute(VT_CROSS_ROUTE_ATTR, "on");
    } else {
      crossRouteFlag = false;
      document.documentElement.removeAttribute(VT_CROSS_ROUTE_ATTR);
    }
  }
  listeners.forEach((fn) => {
    try {
      fn(next);
    } catch {
      /* ignore listener error */
    }
  });
}

function clearTimersAndObserver() {
  if (enterTimer !== null) { window.clearTimeout(enterTimer); enterTimer = null; }
  if (revealTimer !== null) { window.clearTimeout(revealTimer); revealTimer = null; }
  if (safetyTimer !== null) { window.clearTimeout(safetyTimer); safetyTimer = null; }
  if (triggerTimer !== null) { window.clearTimeout(triggerTimer); triggerTimer = null; }
  if (loadingObserver) { loadingObserver.disconnect(); loadingObserver = null; }
}

export function subscribeNavTransition(listener: Listener): () => void {
  listeners.add(listener);
  listener(activeShell);
  return () => {
    listeners.delete(listener);
  };
}

export function isVtDisabled(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return true;
  const root = document.documentElement;
  if (root.dataset.turboMode === "on" || root.dataset.motionMode === "reduce") return true;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  } catch {
    /* ignore */
  }
  return false;
}

export function isCrossRouteVtActive(): boolean {
  if (typeof document === "undefined") return false;
  return crossRouteFlag || document.documentElement.getAttribute(VT_CROSS_ROUTE_ATTR) === "on";
}

export function markRouteVisited(rawUrlOrPath: string): void {
  if (!rawUrlOrPath) return;
  const p = normalizePathname(rawUrlOrPath);
  if (visitedPaths.has(p)) {
    visitedPaths.delete(p);
  } else if (visitedPaths.size >= MAX_VISITED) {
    const oldest = visitedPaths.values().next().value;
    if (typeof oldest === "string") visitedPaths.delete(oldest);
  }
  visitedPaths.add(p);
}

export function isRouteVisited(rawUrlOrPath: string): boolean {
  if (!rawUrlOrPath) return false;
  return visitedPaths.has(normalizePathname(rawUrlOrPath));
}

export function clearVisitedRoutes(): void {
  visitedPaths.clear();
}

export function cancelActiveShell(): void {
  clearTimersAndObserver();
  minEnterDone = false;
  routeCommitted = false;
  emit(null);
}

/**
 * Tier 2 pure-GPU compositor slide (used on cached push / pop / zoom-out / peer tab fade).
 * Never shows a "loading" curtain and never uses `document.startViewTransition`.
 */
export function triggerCachedRouteSlide(dir: NavDirection, ttlMs?: number): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (isVtDisabled()) return;
  const root = document.documentElement;
  const duration = ttlMs ?? (dir === "tab" ? 140 : dir === "pop" || dir === "zoom-out" ? 260 : 280);
  // Retrigger cleanly if already sliding by removing, reading layout once, then setting.
  if (root.getAttribute(ROUTE_SLIDE_ATTR)) {
    root.removeAttribute(ROUTE_SLIDE_ATTR);
    void root.offsetWidth;
  }
  root.setAttribute(ROUTE_SLIDE_ATTR, dir);
  setNavDirection(dir, duration + 180);
  if (slideClearTimer !== null) window.clearTimeout(slideClearTimer);
  slideClearTimer = window.setTimeout(() => {
    slideClearTimer = null;
    root.removeAttribute(ROUTE_SLIDE_ATTR);
  }, duration + 40);
}

function beginRevealIfReady(expectedId: number) {
  if (!activeShell || activeShell.id !== expectedId) return;
  if (activeShell.phase === "revealing") return;
  if (!minEnterDone || !routeCommitted) return;

  if (typeof document !== "undefined") {
    const loadingEl = document.querySelector('[data-heika-loading="1"]:not(.is-overlay)');
    if (loadingEl) {
      if (!loadingObserver && typeof MutationObserver !== "undefined" && document.body) {
        const obs = new MutationObserver(() => {
          if (!activeShell || activeShell.id !== expectedId) {
            obs.disconnect();
            return;
          }
          if (!document.querySelector('[data-heika-loading="1"]:not(.is-overlay)')) {
            obs.disconnect();
            loadingObserver = null;
            beginRevealIfReady(expectedId);
          }
        });
        obs.observe(document.body, { childList: true, subtree: true });
        loadingObserver = obs;
      }
      if (activeShell.phase === "entering") {
        emit({ ...activeShell, phase: "holding" });
      }
      return;
    }
  }

  // Wait one paint frame so the newly committed page pixels are rasterized before fading curtain out.
  window.requestAnimationFrame(() => {
    if (!activeShell || activeShell.id !== expectedId || activeShell.phase === "revealing") return;
    if (safetyTimer !== null) { window.clearTimeout(safetyTimer); safetyTimer = null; }
    if (loadingObserver) { loadingObserver.disconnect(); loadingObserver = null; }
    emit({ ...activeShell, phase: "revealing" });
    revealTimer = window.setTimeout(() => {
      revealTimer = null;
      if (activeShell && activeShell.id === expectedId) {
        emit(null);
      }
    }, 180);
  });
}

/**
 * Called by `NavHistoryTracker`'s `useLayoutEffect` / `popstate` handler whenever the URL commits.
 */
export function notifyRouteCommitted(url?: string): void {
  const nextUrl = url || currentUrlKey();
  markRouteVisited(nextUrl);
  if (!activeShell) return;
  const fromPath = normalizePathname(activeShell.fromUrl);
  const nextPath = normalizePathname(nextUrl);
  if (nextUrl === activeShell.fromUrl && fromPath === nextPath) return;
  routeCommitted = true;
  beginRevealIfReady(activeShell.id);
}

/**
 * Unified cross-route transition entry point.
 */
export function runRouteViewTransition(
  dir: NavDirection,
  trigger: () => void,
  options?: {
    targetHref?: string;
    maxWaitMs?: number;
    scene?: LoadingSceneId;
    forceShell?: boolean;
  },
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    trigger();
    return;
  }

  const targetHref = options?.targetHref || "";
  if (targetHref && normalizeUrlKey(targetHref) === currentUrlKey()) {
    cancelActiveShell();
    return;
  }

  if (isVtDisabled()) {
    cancelActiveShell();
    trigger();
    return;
  }

  // Peer tab switch inside the same container (e.g. App Center bottom nav): NO slide, NO shell!
  if (dir === "tab") {
    cancelActiveShell();
    setOneShotNavDirection("tab");
    triggerCachedRouteSlide("tab", 130);
    trigger();
    return;
  }

  const isBack = dir === "pop" || dir === "zoom-out";
  const alreadyVisited = targetHref ? isRouteVisited(targetHref) : false;

  // Tier 2: Cached / visited route OR back return -> pure GPU slide, NO "loading" shell curtain!
  if (isBack || (alreadyVisited && !options?.forceShell)) {
    cancelActiveShell();
    setOneShotNavDirection(dir);
    triggerCachedRouteSlide(dir);
    trigger();
    return;
  }

  // Tier 1: Uncached forward push/zoom -> ultra-light fixed Shell-First curtain slides at 60fps
  // while the real destination page loads underneath, then fades out smoothly on arrival.
  clearTimersAndObserver();
  seq += 1;
  const id = seq;
  const fromUrl = currentUrlKey();
  const scene = options?.scene || (targetHref ? resolveLoadingSceneFromPath(targetHref) : "detail");
  const enterMs = dir === "zoom" ? 260 : 280;
  const maxWaitMs = options?.maxWaitMs ?? 2400;

  minEnterDone = false;
  routeCommitted = false;
  setOneShotNavDirection(dir);
  emit({ id, scene, dir, phase: "entering", fromUrl, targetUrl: targetHref });

  // Yield 2 animation frames so the compositor locks the curtain slide before React fetches/mounts.
  triggerTimer = window.setTimeout(() => {
    triggerTimer = null;
    if (!activeShell || activeShell.id !== id) return;
    try {
      trigger();
    } catch {
      cancelActiveShell();
    }
  }, 32);

  enterTimer = window.setTimeout(() => {
    enterTimer = null;
    if (!activeShell || activeShell.id !== id) return;
    minEnterDone = true;
    if (routeCommitted) {
      beginRevealIfReady(id);
    } else {
      emit({ ...activeShell, phase: "holding" });
    }
  }, enterMs);

  // Safety cap: if the network takes longer than `maxWaitMs`, gently fade curtain away
  // so the route's own matching `SceneLoadingShell` (`loading.tsx`) or content takes over.
  safetyTimer = window.setTimeout(() => {
    safetyTimer = null;
    if (!activeShell || activeShell.id !== id) return;
    minEnterDone = true;
    routeCommitted = true;
    emit({ ...activeShell, phase: "revealing" });
    revealTimer = window.setTimeout(() => {
      revealTimer = null;
      if (activeShell && activeShell.id === id) emit(null);
    }, 180);
  }, maxWaitMs);
}
