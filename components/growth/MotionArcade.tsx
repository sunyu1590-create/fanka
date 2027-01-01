"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { HEIKA_EASE, useHeikaMotion } from "@/components/motion/HeikaMotion";

/**
 * Calm-on-touch entrance tile:
 * Smooth upward arrival without dizzying tap/press squish so browsing stays restful.
 */
export function SpringTile({
  children,
  index = 0,
  className = "",
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  const { reduced } = useHeikaMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.34,
        ease: HEIKA_EASE.iosDecel,
        delay: Math.min(index * 0.035, 0.24),
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Lively elastic pop reserved specifically for display reveals (blind-box open,
 * chest reward, pet evolution, unlocked milestone).
 */
export function PopReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const { reduced } = useHeikaMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, scale: 0.72, y: 18 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{
        type: "spring",
        stiffness: 420,
        damping: 20,
        mass: 0.78,
        delay,
      }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth animated count-up number inspired by magicui NumberTicker.
 */
export function NumberTicker({
  value,
  durationMs = 720,
  suffix = "",
  prefix = "",
}: {
  value: number;
  durationMs?: number;
  suffix?: string;
  prefix?: string;
}) {
  const { reduced } = useHeikaMotion();
  const target = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (reduced || target === 0) {
      setDisplay(target);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, reduced]);

  return (
    <>
      {prefix}
      {(reduced ? target : display).toLocaleString("zh-CN")}
      {suffix}
    </>
  );
}

/**
 * Twinkling starlight aura around unlocked 3D blind-box badges (replaces ugly flat CSS pedestal).
 */
export function SparkleHalo({
  color = "rgba(255, 224, 130, 0.72)",
  active = true,
}: {
  color?: string;
  active?: boolean;
}) {
  const { reduced } = useHeikaMotion();
  if (!active || reduced) return null;
  const dots = [
    { top: "10%", left: "14%", size: 8, delay: 0 },
    { top: "16%", left: "82%", size: 6, delay: 0.4 },
    { top: "58%", left: "8%", size: 7, delay: 0.9 },
    { top: "68%", left: "86%", size: 9, delay: 0.2 },
    { top: "32%", left: "90%", size: 5, delay: 1.1 },
    { top: "82%", left: "26%", size: 6, delay: 0.7 },
  ];
  return (
    <div className="sparkle-halo" aria-hidden="true">
      {dots.map((d, idx) => (
        <motion.span
          key={idx}
          className="sparkle-halo-dot"
          style={{
            top: d.top,
            left: d.left,
            width: d.size,
            height: d.size,
            background: color,
            boxShadow: `0 0 12px ${color}`,
          }}
          animate={{
            opacity: [0.15, 1, 0.15],
            scale: [0.55, 1.28, 0.55],
            rotate: [0, 45, 90],
          }}
          transition={{
            duration: 2.3 + (idx % 3) * 0.45,
            repeat: Infinity,
            delay: d.delay,
            ease: "easeInOut",
          }}
        />
      ))}
    </div>
  );
}

/**
 * Gentle blur-to-crisp reveal text inspired by react-bits BlurText.
 */
export function BlurRevealText({
  text,
  className = "",
  delay = 0.08,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const { reduced } = useHeikaMotion();
  if (reduced) {
    return (
      <span className={className} style={{ display: "inline-block" }}>
        {text}
      </span>
    );
  }
  return (
    <motion.span
      className={className}
      initial={{ opacity: 0, filter: "blur(6px)", y: 6 }}
      animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
      transition={{ duration: 0.42, delay, ease: HEIKA_EASE.iosDecel }}
      style={{ display: "inline-block" }}
    >
      {text}
    </motion.span>
  );
}

/**
 * Refined gliding segment tab bar with shared-element layoutId capsule.
 * Tap/press stays calm and restrained while the active pill glides seamlessly.
 */
export function SlidingSegmentTabs<T extends string>({
  items,
  activeId,
  onChange,
  layoutId,
  className = "",
  pillClassName = "",
  role = "tablist",
  ariaLabel,
}: {
  items: ReadonlyArray<{ id: T; label: ReactNode }>;
  activeId: T;
  onChange: (id: T) => void;
  layoutId: string;
  className?: string;
  pillClassName?: string;
  role?: string;
  ariaLabel?: string;
}) {
  const { reduced } = useHeikaMotion();
  return (
    <div className={`ea-seg-tabs ${className}`} role={role} aria-label={ariaLabel}>
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`ea-seg-tab${active ? " is-active" : ""}`}
            onClick={() => onChange(item.id)}
          >
            {active &&
              (reduced ? (
                <span className={`ea-seg-pill ${pillClassName}`} aria-hidden="true" />
              ) : (
                <motion.span
                  layoutId={layoutId}
                  className={`ea-seg-pill ${pillClassName}`}
                  transition={{ type: "spring", stiffness: 460, damping: 36, mass: 0.72 }}
                  aria-hidden="true"
                />
              ))}
            <span className="ea-seg-label">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Smooth cross-fade content panel so tab/filter/view switches never hard-cut.
 */
export function SmoothPanel({
  panelKey,
  className = "",
  distance = 8,
  children,
}: {
  panelKey: string;
  className?: string;
  distance?: number;
  children: ReactNode;
}) {
  const { reduced } = useHeikaMotion();
  if (reduced) {
    return (
      <div key={panelKey} className={className}>
        {children}
      </div>
    );
  }
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={panelKey}
        className={className}
        initial={{ opacity: 0, y: distance, filter: "blur(3px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: -Math.round(distance * 0.5), filter: "blur(2px)" }}
        transition={{ duration: 0.22, ease: HEIKA_EASE.iosDecel }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/**
 * Dual-layer cross-fade image swapper (posters, room wallpapers, pet hero, icon badges).
 * Keeps the previous frame crisp while the incoming image decodes, then dissolves seamlessly.
 */
export function CrossFadeImage({
  src,
  alt,
  className = "",
  imgClassName = "",
  style,
  onClick,
  onError,
  ariaHidden,
}: {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  style?: CSSProperties;
  onClick?: () => void;
  onError?: () => void;
  ariaHidden?: boolean;
}) {
  const { reduced } = useHeikaMotion();
  const [shownSrc, setShownSrc] = useState(src);
  const [prevSrc, setPrevSrc] = useState<string | null>(null);
  const swapTimer = useRef<number | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    if (!src || src === shownSrc) return;
    if (reduced) {
      setPrevSrc(null);
      setShownSrc(src);
      return;
    }
    const id = ++reqId.current;
    const img = new Image();
    img.src = src;
    const commit = () => {
      if (id !== reqId.current) return;
      setPrevSrc(shownSrc);
      setShownSrc(src);
      if (swapTimer.current !== null) window.clearTimeout(swapTimer.current);
      swapTimer.current = window.setTimeout(() => {
        if (id === reqId.current) setPrevSrc(null);
      }, 380);
    };
    if (typeof img.decode === "function") {
      img.decode().then(commit).catch(() => {
        if (img.complete && img.naturalWidth > 0) commit();
        else onError?.();
      });
    } else {
      img.onload = commit;
      img.onerror = () => onError?.();
    }
    return () => {
      if (swapTimer.current !== null) window.clearTimeout(swapTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, reduced]);

  if (reduced) {
    return (
      <span className={`ea-xfade-wrap ${className}`} style={style} onClick={onClick} aria-hidden={ariaHidden}>
        <img
          src={src}
          alt={alt}
          className={`ea-xfade-img is-cur ${imgClassName}`}
          draggable={false}
          onError={onError}
        />
      </span>
    );
  }

  return (
    <span className={`ea-xfade-wrap ${className}`} style={style} onClick={onClick} aria-hidden={ariaHidden}>
      {prevSrc && (
        <img
          key={`prev-${prevSrc}`}
          src={prevSrc}
          alt=""
          decoding="async"
          aria-hidden="true"
          className={`ea-xfade-img is-prev ${imgClassName}`}
          draggable={false}
        />
      )}
      <motion.img
        key={`cur-${shownSrc}`}
        src={shownSrc}
        alt={alt}
        className={`ea-xfade-img is-cur ${imgClassName}`}
        draggable={false}
        initial={prevSrc ? { opacity: 0, scale: 1.018 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.34, ease: HEIKA_EASE.iosDecel }}
        onError={onError}
      />
    </span>
  );
}
