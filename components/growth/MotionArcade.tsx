"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";

/**
 * Staggered Q-弹 spring card wrapper powered by Motion (Framer Motion v12).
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
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        type: "spring",
        stiffness: 340,
        damping: 26,
        mass: 0.8,
        delay: Math.min(index * 0.045, 0.36),
      }}
      whileHover={{ y: -2, scale: 1.012 }}
      whileTap={{ scale: 0.975 }}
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
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0;
    if (target === 0) {
      setDisplay(0);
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
  }, [value, durationMs]);

  return (
    <>
      {prefix}
      {display.toLocaleString("zh-CN")}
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
  if (!active) return null;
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
  return (
    <motion.span
      className={className}
      initial={{ opacity: 0, filter: "blur(6px)", y: 6 }}
      animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
      transition={{ duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] }}
      style={{ display: "inline-block" }}
    >
      {text}
    </motion.span>
  );
}
