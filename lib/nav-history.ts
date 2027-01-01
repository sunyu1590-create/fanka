"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  clearParentEdge,
  consumePendingRestoreScroll,
  getCanonicalParent,
  recordParentEdge,
  resolveParentHref,
  runTopBackLayer,
  setOneShotNavDirection,
  setPendingRestoreScroll,
  splitPathAndQuery,
  type NavDirection,
} from "./nav-token";
import { isSameSpaceTabSwitch, type LoadingSceneId } from "./loading-scenes";
import { cancelActiveShell, runRouteViewTransition } from "./nav-transition";

export type NavStackEntry = {
  url: string;
  scrollY: number;
  ts: number;
};

const STORAGE_KEY = "heika-nav-stack-v1";
const MAX_ENTRIES = 40;

function normalizeRelativeUrl(raw: string): string {
  return splitPathAndQuery(raw).clean;
}

function readStack(): NavStackEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((e) => e && typeof e.url === "string" && e.url.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeStack(entries: NavStackEntry[]) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    /* ignore storage quota errors */
  }
}

export function currentRelativeUrl(): string {
  if (typeof window === "undefined") return "/";
  return normalizeRelativeUrl(`${window.location.pathname}${window.location.search}`);
}

export function recordNavigation(url: string, options?: { fromPopState?: boolean }) {
  if (typeof window === "undefined" || !url) return;
  const normalized = normalizeRelativeUrl(url);
  const stack = readStack();
  const top = stack[stack.length - 1];
  if (top && top.url === normalized) return;

  if (top && !options?.fromPopState) {
    top.scrollY = window.scrollY || 0;
  }

  if (options?.fromPopState) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].url === normalized) {
        const trimmed = stack.slice(0, i + 1);
        const target = trimmed[trimmed.length - 1];
        if (target && target.scrollY > 0) {
          setPendingRestoreScroll(target.url, target.scrollY);
        }
        writeStack(trimmed);
        return;
      }
    }
  } else if (top) {
    const prevIdx = stack.length >= 2 && stack[stack.length - 2]?.url === normalized ? stack.length - 2 : -1;
    if (prevIdx >= 0) {
      writeStack(stack.slice(0, prevIdx + 1));
      return;
    }
    const topPath = splitPathAndQuery(top.url).pathname;
    const nextPath = splitPathAndQuery(normalized).pathname;
    // Record cycle-free parent edge for genuine cross-route navigations
    if (topPath !== nextPath) {
      recordParentEdge(normalized, top.url, top.scrollY || 0, true);
    }
  }

  stack.push({ url: normalized, scrollY: 0, ts: Date.now() });
  writeStack(stack);
}

export function saveCurrentScroll() {
  if (typeof window === "undefined") return;
  const cur = currentRelativeUrl();
  const stack = readStack();
  const top = stack[stack.length - 1];
  if (!top) {
    writeStack([{ url: cur, scrollY: window.scrollY || 0, ts: Date.now() }]);
    return;
  }
  if (top.url !== cur) return;
  top.scrollY = window.scrollY || 0;
  writeStack(stack);
}

export function consumeRestoreScroll(url: string): number | null {
  return consumePendingRestoreScroll(url);
}

export function peekPreviousUrl(): string | null {
  if (typeof window === "undefined") return null;
  const cur = currentRelativeUrl();
  const stack = readStack();
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    if (stack[i].url && stack[i].url !== cur) return stack[i].url;
  }
  return null;
}

function canonicalQueryString(search: string, ignoreKeys: readonly string[] = []): string {
  if (!search) return "";
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  for (const key of ignoreKeys) params.delete(key);
  const pairs = [...params.entries()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  return pairs.length > 0 ? new URLSearchParams(pairs).toString() : "";
}

function urlsMatchParent(prevUrl: string, targetUrl: string): boolean {
  if (prevUrl === targetUrl) return true;
  const prev = splitPathAndQuery(prevUrl);
  const target = splitPathAndQuery(targetUrl);
  if (prev.pathname !== target.pathname) return false;
  if (target.pathname === "/") {
    const prevParams = new URLSearchParams(prev.search.startsWith("?") ? prev.search.slice(1) : prev.search);
    const targetParams = new URLSearchParams(target.search.startsWith("?") ? target.search.slice(1) : target.search);
    const prevTab = prevParams.get("tab") || (prevParams.get("mine") === "explore" ? "mine-explore" : "today");
    const targetTab = targetParams.get("tab") || (targetParams.get("mine") === "explore" ? "mine-explore" : "today");
    if (prevParams.get("mine") === targetParams.get("mine") && prevTab === targetTab) return true;
    return canonicalQueryString(prev.search) === canonicalQueryString(target.search);
  }
  return canonicalQueryString(prev.search, ["from"]) === canonicalQueryString(target.search, ["from"]);
}

/**
 * Push a child route with unified parent edge, scroll capture, and motion direction token.
 */
export function navigatePush(
  router: AppRouterInstance,
  targetHref: string,
  options?: {
    from?: string;
    dir?: NavDirection;
    scrollY?: number;
    skipVt?: boolean;
    scene?: LoadingSceneId;
    forceShell?: boolean;
  },
) {
  const fromHref = typeof window !== "undefined" ? (options?.from || currentRelativeUrl()) : "/";
  const normalizedTarget = normalizeRelativeUrl(targetHref);
  if (typeof window !== "undefined" && normalizedTarget === currentRelativeUrl()) {
    cancelActiveShell();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const sameSpace = isSameSpaceTabSwitch(fromHref, normalizedTarget);
  const dir: NavDirection = sameSpace ? "tab" : (options?.dir || "push");
  if (typeof window !== "undefined") {
    const scrollY = options?.scrollY ?? (window.scrollY || 0);
    saveCurrentScroll();
    if (!sameSpace) {
      recordParentEdge(normalizedTarget, fromHref, scrollY, true);
    }
    setOneShotNavDirection(dir);
  }
  if (options?.skipVt) {
    router.push(targetHref);
    return;
  }
  runRouteViewTransition(dir, () => router.push(targetHref), {
    targetHref: normalizedTarget,
    scene: options?.scene,
    forceShell: options?.forceShell,
  });
}

/**
 * Unified parent-child "Up" navigation (NEVER calls `router.push(prev)`):
 * 1. Consumes top global overlay/drawer/modal layer if one is open.
 * 2. Resolves true structural parent (`?from=` token -> cycle-free parent edge -> NAV_PARENTS fallback).
 * 3. Sets return animation direction (`pop` or `zoom-out`).
 * 4. Calls `router.back()` ONLY when the immediately preceding browser history entry IS that parent;
 *    otherwise calls `router.replace(parent)` to prevent A -> B -> A history loops.
 */
export function goBack(
  router: AppRouterInstance,
  fallback?: string,
  options?: { from?: string | null; dir?: NavDirection; skipLayers?: boolean; skipVt?: boolean },
) {
  if (!options?.skipLayers && runTopBackLayer()) return;
  if (typeof window === "undefined") {
    router.replace(fallback || "/");
    return;
  }

  const pathname = window.location.pathname || "/";
  const search = window.location.search || "";
  const currentUrl = currentRelativeUrl();
  const resolved = resolveParentHref({
    currentPathname: pathname,
    search,
    explicitFrom: options?.from,
    fallback: fallback || getCanonicalParent(pathname),
  });

  const targetUrl = normalizeRelativeUrl(resolved.parent);
  const stack = readStack();

  // Compute scroll to restore for parent
  let restoreY = resolved.scrollY;
  if (!(restoreY > 0)) {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].url === targetUrl && stack[i].scrollY > 0) {
        restoreY = stack[i].scrollY;
        break;
      }
    }
  }
  if (restoreY > 0) {
    setPendingRestoreScroll(targetUrl, restoreY);
  }

  const dir = options?.dir || "pop";
  setOneShotNavDirection(dir);
  clearParentEdge(pathname);

  // Drop current route from our lightweight breadcrumb stack (never re-pushing parent)
  const nextStack = [...stack];
  while (nextStack.length > 0 && nextStack[nextStack.length - 1].url === currentUrl) {
    nextStack.pop();
  }
  const immediatePrev = nextStack[nextStack.length - 1];
  const prevMatchesParent = Boolean(immediatePrev && urlsMatchParent(immediatePrev.url, targetUrl));

  // Only invoke native history.back() when the immediately previous entry matches the target parent.
  // Otherwise replace current entry so history never accumulates A -> B -> A ping-pong entries.
  const trigger = () => {
    if (prevMatchesParent && resolved.viaPush && window.history.length > 1) {
      writeStack(nextStack);
      router.back();
      return;
    }

    writeStack(nextStack.length > 0 && nextStack[nextStack.length - 1].url === targetUrl
      ? nextStack
      : [...nextStack, { url: targetUrl, scrollY: restoreY || 0, ts: Date.now() }]);
    router.replace(targetUrl);
  };

  if (options?.skipVt) {
    cancelActiveShell();
    trigger();
    return;
  }
  runRouteViewTransition(dir, trigger, { targetHref: targetUrl });
}
