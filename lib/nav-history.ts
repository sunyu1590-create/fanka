"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

export type NavStackEntry = {
  url: string;
  scrollY: number;
  ts: number;
};

const STORAGE_KEY = "heika-nav-stack-v1";
const RESTORE_SCROLL_KEY = "heika-nav-restore-scroll-v1";
const MAX_ENTRIES = 30;

function readStack(): NavStackEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.url === "string") : [];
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
  return `${window.location.pathname}${window.location.search}`;
}

export function recordNavigation(url: string) {
  if (typeof window === "undefined" || !url) return;
  const stack = readStack();
  const top = stack[stack.length - 1];
  if (top && top.url === url) return;
  // Save scroll position of the page we just left
  if (top) {
    top.scrollY = window.scrollY || 0;
  }
  // If user moved backwards to an earlier entry (browser back), truncate forward entries
  const existingIdx = stack.length >= 2 && stack[stack.length - 2]?.url === url ? stack.length - 2 : -1;
  if (existingIdx >= 0) {
    const trimmed = stack.slice(0, existingIdx + 1);
    writeStack(trimmed);
    return;
  }
  stack.push({ url, scrollY: 0, ts: Date.now() });
  writeStack(stack);
}

export function saveCurrentScroll() {
  if (typeof window === "undefined") return;
  const stack = readStack();
  const top = stack[stack.length - 1];
  if (!top) return;
  top.scrollY = window.scrollY || 0;
  writeStack(stack);
}

export function consumeRestoreScroll(url: string): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(RESTORE_SCROLL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: string; scrollY?: number };
    if (parsed.url === url && typeof parsed.scrollY === "number" && parsed.scrollY > 0) {
      window.sessionStorage.removeItem(RESTORE_SCROLL_KEY);
      return parsed.scrollY;
    }
  } catch {
    /* ignore */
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

  // Drop current entry if it's on top
  while (stack.length > 0 && stack[stack.length - 1].url === cur) {
    stack.pop();
  }
  const prev = stack[stack.length - 1];

  if (prev && prev.url && prev.url !== cur) {
    writeStack(stack);
    try {
      window.sessionStorage.setItem(
        RESTORE_SCROLL_KEY,
        JSON.stringify({ url: prev.url, scrollY: prev.scrollY || 0 }),
      );
    } catch {
      /* ignore */
    }
    router.push(prev.url);
    return;
  }

  // Deep link with empty in-app stack: check browser history safely
  const sameOriginRef = document.referrer && document.referrer.startsWith(window.location.origin);
  if (sameOriginRef && window.history.length > 1) {
    router.back();
    return;
  }
  router.push(fallback);
}
