"use client";

export type PlatformTransitionDirection = "to-apps" | "to-heika";

export type PlatformTransitionRequest = {
  direction: PlatformTransitionDirection;
  href: string;
  navigate?: () => void;
};

type Listener = (req: PlatformTransitionRequest) => void;

const listeners = new Set<Listener>();

export function subscribePlatformTransition(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function triggerPlatformTransition(req: PlatformTransitionRequest): boolean {
  if (listeners.size === 0) {
    if (req.navigate) req.navigate();
    else if (typeof window !== "undefined") window.location.assign(req.href);
    return false;
  }
  for (const listener of listeners) {
    listener(req);
  }
  return true;
}

/**
 * 归一化平台切换目标地址：在 APP 内嵌模式下自动保留 ?app=1 参数。
 */
export function resolvePlatformHref(rawHref: string): string {
  if (typeof window === "undefined") return rawHref;
  const isEmbed =
    document.documentElement.dataset.appEmbed === "1" ||
    new URLSearchParams(window.location.search).get("app") === "1";
  if (!isEmbed) return rawHref;
  try {
    const url = new URL(rawHref, window.location.origin);
    if (!url.searchParams.has("app")) url.searchParams.set("app", "1");
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return rawHref.includes("app=1") ? rawHref : `${rawHref}${rawHref.includes("?") ? "&" : "?"}app=1`;
  }
}

/**
 * 判断点击的同源路径是否属于跨平台切换（黑卡主站 <-> 黑卡应用中心）。
 */
export function detectPlatformDirection(currentPathname: string, targetPathname: string): PlatformTransitionDirection | null {
  const fromApps = currentPathname === "/apps" || currentPathname.startsWith("/apps/");
  const toApps = targetPathname === "/apps" || targetPathname.startsWith("/apps/");
  if (!fromApps && toApps) return "to-apps";
  if (fromApps && !toApps && (targetPathname === "/" || targetPathname === "")) return "to-heika";
  return null;
}
