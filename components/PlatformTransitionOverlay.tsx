"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  detectPlatformDirection,
  resolvePlatformHref,
  subscribePlatformTransition,
  type PlatformTransitionDirection,
  type PlatformTransitionRequest,
} from "@/lib/platform-transition";
import { triggerNativeHaptic } from "@/lib/native-bridge";

type OverlayPhase = "idle" | "entering" | "leaving";

/**
 * Apple-grade 非线性进度曲线（总推进约 580ms）：
 * 0 -> 0.31: 快启动 (0% -> 38%)
 * 0.31 -> 0.78: 中段匀速呼吸推进 (38% -> 78%)
 * 0.78 -> 1.0: 末段平滑加速收口 (78% -> 100%)
 */
function sampleProgressCurve(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  if (x <= 0.31) {
    const p = x / 0.31;
    const eased = 1 - Math.pow(1 - p, 2.4);
    return 0.38 * eased;
  }
  if (x <= 0.78) {
    const p = (x - 0.31) / (0.78 - 0.31);
    const breath = Math.sin(p * Math.PI) * 0.014;
    return 0.38 + 0.4 * p + breath;
  }
  const p = (x - 0.78) / (1 - 0.78);
  const eased = p * p * (3 - 2 * p);
  return 0.78 + 0.22 * eased;
}

export default function PlatformTransitionOverlay() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const [direction, setDirection] = useState<PlatformTransitionDirection>("to-apps");
  const [phase, setPhase] = useState<OverlayPhase>("idle");
  const [progress, setProgress] = useState(0);

  const activeRef = useRef(false);
  const targetAppsRef = useRef<boolean | null>(null);
  const routeReadyRef = useRef(false);
  const minHoldDoneRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number>(0);

  const clearScheduled = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const finishTransition = useCallback((dir: PlatformTransitionDirection) => {
    if (!activeRef.current) return;
    setProgress(1);
    setPhase("leaving");
    document.documentElement.dataset.platformTransition = dir === "to-apps" ? "to-apps-enter" : "to-heika-enter";

    const settleMs = dir === "to-apps" ? 230 : 200;
    schedule(() => {
      activeRef.current = false;
      targetAppsRef.current = null;
      routeReadyRef.current = false;
      minHoldDoneRef.current = false;
      setPhase("idle");
      setProgress(0);
      delete document.documentElement.dataset.platformTransition;
    }, settleMs);
  }, [schedule]);

  const tryFinish = useCallback((dir: PlatformTransitionDirection) => {
    if (routeReadyRef.current && minHoldDoneRef.current) {
      finishTransition(dir);
    }
  }, [finishTransition]);

  const startTransition = useCallback((req: PlatformTransitionRequest) => {
    if (typeof window === "undefined") return;
    const dest = resolvePlatformHref(req.href);
    if (activeRef.current) {
      if (req.navigate) req.navigate();
      else router.push(dest);
      return;
    }

    clearScheduled();
    activeRef.current = true;
    routeReadyRef.current = false;
    minHoldDoneRef.current = false;
    targetAppsRef.current = req.direction === "to-apps";

    const dir = req.direction;
    setDirection(dir);
    setPhase("entering");
    setProgress(dir === "to-apps" ? 0.04 : 0);

    triggerNativeHaptic("light");
    document.documentElement.dataset.platformTransition = dir === "to-apps" ? "to-apps-exit" : "to-heika-exit";

    // Forward to Apps: 780ms total (220ms exit/blur -> route push -> 560ms bar finish -> 220ms settle = 780ms)
    // Reverse to Heika: 380ms total (150ms light zoom/blur -> route push -> 200ms quick dissolve, no progress bar)
    const navDelay = dir === "to-apps" ? 220 : 140;
    const minHoldMs = dir === "to-apps" ? 560 : 180;
    const maxWaitMs = dir === "to-apps" ? 1400 : 850;

    if (dir === "to-apps") {
      const startedAt = performance.now();
      const tick = (now: number) => {
        if (!activeRef.current) return;
        const elapsed = now - startedAt;
        const ratio = Math.min(1, elapsed / minHoldMs);
        setProgress(sampleProgressCurve(ratio));
        if (ratio < 1) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);
    }

    schedule(() => {
      if (req.navigate) req.navigate();
      else router.push(dest);
    }, navDelay);

    schedule(() => {
      minHoldDoneRef.current = true;
      tryFinish(dir);
    }, minHoldMs);

    // Safety release if route takes unexpectedly long or stays on same path
    schedule(() => {
      if (activeRef.current) {
        const currentOnApps = pathnameRef.current === "/apps" || pathnameRef.current.startsWith("/apps/");
        if (targetAppsRef.current !== null && currentOnApps !== targetAppsRef.current) {
          window.location.assign(dest);
          return;
        }
        routeReadyRef.current = true;
        minHoldDoneRef.current = true;
        finishTransition(dir);
      }
    }, maxWaitMs);
  }, [clearScheduled, finishTransition, router, schedule, tryFinish]);

  // Detect route arrival cleanly
  useEffect(() => {
    if (!activeRef.current || targetAppsRef.current === null) return;
    const onApps = pathname === "/apps" || pathname.startsWith("/apps/");
    if (onApps === targetAppsRef.current) {
      routeReadyRef.current = true;
      tryFinish(direction);
    }
  }, [pathname, direction, tryFinish]);

  // Subscribe to programmatic platform transitions
  useEffect(() => {
    return subscribePlatformTransition(startTransition);
  }, [startTransition]);

  // Global capture-phase click interceptor for all <Link> / <a> entries between HEIKA and HEIKA APPS
  useEffect(() => {
    const onClickCapture = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download") || anchor.dataset.noPlatformTransition === "1") return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;

      const dir = detectPlatformDirection(pathnameRef.current, url.pathname);
      if (!dir) return;

      event.preventDefault();
      event.stopPropagation();
      const dest = `${url.pathname}${url.search}${url.hash}`;
      startTransition({ direction: dir, href: dest });
    };

    document.addEventListener("click", onClickCapture, true);
    return () => document.removeEventListener("click", onClickCapture, true);
  }, [startTransition]);

  useEffect(() => {
    return () => {
      clearScheduled();
      delete document.documentElement.dataset.platformTransition;
    };
  }, [clearScheduled]);

  if (phase === "idle") return null;

  return (
    <div
      className={`heika-pt-overlay is-${direction} is-${phase}`}
      role="status"
      aria-live="polite"
      aria-label={direction === "to-apps" ? "正在切换至应用中心" : "正在返回黑卡"}
    >
      <div className="heika-pt-vignette" aria-hidden="true" />
      {direction === "to-apps" && (
        <div className="heika-pt-center heika-pt-glass-card">
          <div className="heika-pt-shimmer" aria-hidden="true" />
          <div className="heika-pt-label">正在切换至应用中心</div>
          <div className="heika-pt-track" aria-hidden="true">
            <div
              className="heika-pt-bar"
              style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, progress))})` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
