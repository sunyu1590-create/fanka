"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "motion/react";
import {
  DEFAULT_MOTION,
  motionScale,
  readMotionSettings,
  type MotionSettings,
} from "@/lib/motion";
import { isCrossRouteVtActive } from "@/lib/nav-transition";

/**
 * Curves synced byte-for-byte with Android Native `HeikaTheme.kt` (`HeikaMotion`).
 */
export const HEIKA_EASE = {
  iosStandard: [0.25, 0.1, 0.25, 1] as const,
  iosSheet: [0.32, 0.72, 0, 1] as const,
  iosDecel: [0.22, 1, 0.36, 1] as const,
  closeEasing: [0.32, 0.72, 0.18, 1] as const,
};

export const HEIKA_SPRING = {
  bouncy: { type: "spring" as const, stiffness: 340, damping: 28, mass: 0.9 },
  sheet: { type: "spring" as const, stiffness: 310, damping: 32, mass: 0.92 },
  pop: { type: "spring" as const, stiffness: 420, damping: 26, mass: 0.86 },
};

type MotionCtx = {
  settings: MotionSettings;
  reduced: boolean;
  scale: number;
};

const HeikaMotionContext = createContext<MotionCtx>({
  settings: DEFAULT_MOTION,
  reduced: false,
  scale: 1,
});

export function useHeikaMotion(): MotionCtx {
  return useContext(HeikaMotionContext);
}

/**
 * Root motion provider using `<LazyMotion features={domAnimation}>` so animation runtime stays tiny.
 * Reacts live to Settings changes (including `极速性能模式` / `turboMode` toggle).
 */
export function HeikaMotionProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<MotionSettings>(DEFAULT_MOTION);
  const [sysReduce, setSysReduce] = useState(false);

  useEffect(() => {
    setSettings(readMotionSettings());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSysReduce(mq.matches);
    const onMq = (e: MediaQueryListEvent) => setSysReduce(e.matches);
    const onSettings = (e: Event) => {
      const detail = (e as CustomEvent<MotionSettings>).detail;
      setSettings(detail || readMotionSettings());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "heika-motion-v2") setSettings(readMotionSettings());
    };
    mq.addEventListener?.("change", onMq);
    window.addEventListener("heika:motion-settings", onSettings);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener?.("change", onMq);
      window.removeEventListener("heika:motion-settings", onSettings);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const reduced = Boolean(settings.turboMode || settings.mode === "reduce" || sysReduce);
  const scale = useMemo(() => (reduced ? 0 : motionScale(settings)), [reduced, settings]);
  const ctx = useMemo(() => ({ settings, reduced, scale }), [settings, reduced, scale]);

  return (
    <HeikaMotionContext.Provider value={ctx}>
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion={reduced ? "always" : "user"}>
          {children}
        </MotionConfig>
      </LazyMotion>
    </HeikaMotionContext.Provider>
  );
}

/**
 * Unified Android-aligned page entrance shell for App Router routes
 * (`/videos`, `/explore/*`, `/atlas`, `/creator`, `/apps/*`, `/topics/*`, `/benefits`, `/support`, `/series`).
 * Reads the one-shot direction token written by navigation helpers to decide push vs pop vs zoom.
 */
export function HeikaPageMotion({
  children,
  variant = "push",
  className = "",
  style,
}: {
  children: ReactNode;
  variant?: "push" | "video" | "tab" | "sheet";
  className?: string;
  style?: CSSProperties;
}) {
  const { reduced, scale } = useHeikaMotion();
  const [handledByShell] = useState<boolean>(() => isCrossRouteVtActive());
  const [settled, setSettled] = useState(false);

  // Unified rule (3.02.0): NEVER run a competing slide-in animation inside `HeikaPageMotion`!
  // Cross-route push/pop/zoom motion is owned exclusively by `lib/nav-transition` (`NavTransitionHost`
  // + pure-GPU `data-route-slide`). This wrapper only provides a whisper-light opacity settle.
  if (reduced || settled || handledByShell || variant === "tab") {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  const dur = Math.max(0.12, 0.18 * scale);
  return (
    <m.div
      className={className}
      style={{ willChange: "opacity", ...style }}
      initial={{ opacity: 0.01 }}
      animate={{ opacity: 1 }}
      transition={{ duration: dur, ease: HEIKA_EASE.iosStandard }}
      onAnimationComplete={() => setSettled(true)}
    >
      {children}
    </m.div>
  );
}

/**
 * Staggered entrance tile matching Android card reveal rhythm (capped at 8 items for crisp load).
 */
export function HeikaSpringTile({
  children,
  index = 0,
  className = "",
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  const { reduced, scale } = useHeikaMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: Math.max(0.14, 0.32 * scale),
        ease: HEIKA_EASE.iosDecel,
        delay: Math.min(index * 0.032, 0.24) * scale,
      }}
    >
      {children}
    </m.div>
  );
}

/**
 * Animated numeric counter matching Android `HeikaAnimatedNumber`.
 */
export function HeikaAnimatedNumber({
  value,
  className = "",
  format = (n) => n.toLocaleString("zh-CN"),
}: {
  value: number;
  className?: string;
  format?: (n: number) => string;
}) {
  const { reduced, scale } = useHeikaMotion();
  if (reduced) return <span className={className}>{format(value)}</span>;
  return (
    <span className={className} style={{ display: "inline-flex", overflow: "hidden", verticalAlign: "baseline" }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span
          key={value}
          initial={{ opacity: 0, y: "55%" }}
          animate={{ opacity: 1, y: "0%" }}
          exit={{ opacity: 0, y: "-55%" }}
          transition={{ duration: Math.max(0.1, 0.22 * scale), ease: HEIKA_EASE.iosSheet }}
          style={{ display: "inline-block" }}
        >
          {format(value)}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Animated unread red dot matching Android `HeikaAnimatedRedDot`.
 */
export function HeikaAnimatedRedDot({
  visible,
  className = "",
  size = 6,
  color = "#fe2c55",
  label,
}: {
  visible: boolean;
  className?: string;
  size?: number;
  color?: string;
  label?: string;
}) {
  const { reduced, scale } = useHeikaMotion();
  if (reduced) {
    return visible ? (
      <span
        className={className}
        aria-label={label}
        style={{ display: "inline-block", width: size, height: size, borderRadius: 999, background: color }}
      />
    ) : null;
  }
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <m.span
          className={className}
          aria-label={label}
          initial={{ scale: 0.25, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.25, opacity: 0 }}
          transition={{ duration: Math.max(0.08, 0.18 * scale), ease: HEIKA_EASE.iosSheet }}
          style={{ display: "inline-block", width: size, height: size, borderRadius: 999, background: color }}
        />
      )}
    </AnimatePresence>
  );
}

/**
 * GPU-composited progress bar using `scaleX` (zero layout thrashing).
 */
export function HeikaAnimatedProgressBar({
  progress,
  trackClassName = "",
  fillClassName = "",
  trackColor = "rgba(255,255,255,0.1)",
  fillColor = "#f5d78c",
  height = 5,
}: {
  progress: number;
  trackClassName?: string;
  fillClassName?: string;
  trackColor?: string;
  fillColor?: string;
  height?: number;
}) {
  const { reduced, scale } = useHeikaMotion();
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  return (
    <div
      className={trackClassName}
      style={{
        width: "100%",
        height,
        borderRadius: 999,
        background: trackColor,
        overflow: "hidden",
      }}
    >
      <m.div
        className={fillClassName}
        initial={{ scaleX: reduced ? clamped : 0 }}
        animate={{ scaleX: clamped }}
        transition={reduced ? { duration: 0 } : { duration: Math.max(0.18, 0.42 * scale), ease: HEIKA_EASE.iosDecel }}
        style={{
          width: "100%",
          height: "100%",
          transformOrigin: "left center",
          borderRadius: 999,
          background: fillColor,
        }}
      />
    </div>
  );
}
