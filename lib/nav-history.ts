"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

export type NavStackEntry = {
  url: string;
  scrollY: number;
  ts: number;
};

const STORAGE_KEY = "heika-nav-stack-v1";
const RESTORE_SCROLL_KEY = "heika-nav-restore-scroll-v1";
const MAX_ENTRIES = 40;

function normalizeRelativeUrl(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "/";
  // Strip hash fragment so anchor jumps don't pollute back-stack history
  const hashIdx = trimmed.indexOf("#");
  const clean = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  return clean || "/";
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

  // Save scroll position of the entry we are leaving (skip when triggered after popstate jump)
  if (top && !options?.fromPopState) {
    top.scrollY = window.scrollY || 0;
  }

  // Browser back / forward matching an earlier entry: truncate forward history cleanly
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
  } else {
    const prevIdx = stack.length >= 2 && stack[stack.length - 2]?.url === normalized ? stack.length - 2 : -1;
    if (prevIdx >= 0) {
      writeStack(stack.slice(0, prevIdx + 1));
      return;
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

function setPendingRestoreScroll(url: string, scrollY: number) {
  if (typeof window === "undefined" || !(scrollY > 0)) return;
  try {
    window.sessionStorage.setItem(
      RESTORE_SCROLL_KEY,
      JSON.stringify({ url: normalizeRelativeUrl(url), scrollY }),
    );
  } catch {
    /* ignore */
  }
}

export function consumeRestoreScroll(url: string): number | null {
  if (typeof window === "undefined") return null;
  const normalized = normalizeRelativeUrl(url);
  try {
    const raw = window.sessionStorage.getItem(RESTORE_SCROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: string; scrollY?: number };
    if (parsed.url === normalized && typeof parsed.scrollY === "number" && parsed.scrollY > 0) {
      window.sessionStorage.removeItem(RESTORE_SCROLL_KEY);
      return parsed.scrollY;
    }
  } catch {
    /* ignore */
  }
  return null;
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

/**
 * 统一站内返回：永远优先回到真正的上一页，只有无站内上一页（例如直接打开深链）时才退回 fallback。
 */
export function goBack(router: AppRouterInstance, fallback: string) {
  if (typeof window === "undefined") {
    router.push(fallback);
    return;
  }
  const cur = currentRelativeUrl();
  const stack = readStack();

  // Drop current entry and any consecutive duplicates from top
  while (stack.length > 0 && stack[stack.length - 1].url === cur) {
    stack.pop();
  }
  const prev = stack[stack.length - 1];

  if (prev && prev.url && prev.url !== cur) {
    writeStack(stack);
    setPendingRestoreScroll(prev.url, prev.scrollY || 0);
    router.push(prev.url);
    return;
  }

  // Deep link / empty in-app stack: check browser history safely
  try {
    const sameOriginRef = Boolean(document.referrer && document.referrer.startsWith(window.location.origin));
    if (sameOriginRef && window.history.length > 1) {
      router.back();
      return;
    }
  } catch {
    /* ignore cross-origin referrer errors */
  }
  router.push(fallback);
}
