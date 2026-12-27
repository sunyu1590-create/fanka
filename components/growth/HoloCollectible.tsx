"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Interactive 3D holographic tilt card inspired by pokemon-cards-css & holographic-sticker.
 * Uses pure pointer/touch CSS custom properties (--rx, --ry, --gx, --gy, --go) for silky 60fps.
 */
export function HoloCollectible({
  children,
  className = "",
  maxTilt = 13,
  foilIntensity = 0.55,
  active = true,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  foilIntensity?: number;
  active?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMove = useCallback(
    (clientX: number, clientY: number) => {
      const el = ref.current;
      if (!el || !active) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      const ry = (px - 0.5) * 2 * maxTilt;
      const rx = -(py - 0.5) * 2 * maxTilt;
      el.style.setProperty("--holo-rx", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--holo-ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--holo-gx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--holo-gy", `${(py * 100).toFixed(1)}%`);
      el.style.setProperty("--holo-go", String(foilIntensity));
      el.dataset.tilting = "1";
    },
    [active, foilIntensity, maxTilt],
  );

  const handleReset = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--holo-rx", "0deg");
    el.style.setProperty("--holo-ry", "0deg");
    el.style.setProperty("--holo-gx", "50%");
    el.style.setProperty("--holo-gy", "30%");
    el.style.setProperty("--holo-go", "0.18");
    delete el.dataset.tilting;
  }, []);

  return (
    <div
      ref={ref}
      className={`holo-stage ${className}`}
      onPointerMove={(e) => handleMove(e.clientX, e.clientY)}
      onPointerLeave={handleReset}
      onPointerCancel={handleReset}
      onPointerUp={handleReset}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (t) handleMove(t.clientX, t.clientY);
      }}
      onTouchEnd={handleReset}
    >
      <div className="holo-card">
        {children}
        {active && <div className="holo-foil" aria-hidden="true" />}
        {active && <div className="holo-glare" aria-hidden="true" />}
      </div>
    </div>
  );
}

type ConfettiPiece = {
  id: number;
  x: number;
  y: number;
  rot: number;
  scale: number;
  color: string;
  shape: "rect" | "circle" | "pill";
  delay: number;
  duration: number;
};

const CANDY_COLORS = [
  "#FFE082",
  "#FF9BB3",
  "#8BE6CE",
  "#9EDBFF",
  "#FFC194",
  "#D3B5FF",
  "#FFF4D6",
];

/**
 * Lightweight zero-dependency celebratory confetti burst inspired by react-confetti-explosion.
 */
export function CandyConfettiBurst({
  trigger,
  count = 26,
  origin = "fixed",
  delayMs = 0,
}: {
  trigger: string | number | boolean;
  count?: number;
  origin?: "fixed" | "local";
  delayMs?: number;
}) {
  const [pieces, setPieces] = useState<ConfettiPiece[]>([]);

  useEffect(() => {
    if (!trigger) {
      setPieces([]);
      return;
    }
    let clearTimer: number | null = null;
    const startTimer = window.setTimeout(() => {
      const generated: ConfettiPiece[] = Array.from({ length: count }, (_, i) => {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const dist = 68 + Math.random() * 132;
        return {
          id: i,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist - 26,
          rot: (Math.random() - 0.5) * 520,
          scale: 0.72 + Math.random() * 0.62,
          color: CANDY_COLORS[i % CANDY_COLORS.length],
          shape: i % 3 === 0 ? "circle" : i % 3 === 1 ? "pill" : "rect",
          delay: Math.random() * 90,
          duration: 720 + Math.random() * 420,
        };
      });
      setPieces(generated);
      clearTimer = window.setTimeout(() => setPieces([]), 1500);
    }, Math.max(0, delayMs));
    return () => {
      window.clearTimeout(startTimer);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
    };
  }, [trigger, count, delayMs]);

  if (!pieces.length) return null;

  return (
    <div className={`candy-confetti-layer${origin === "local" ? " is-local" : ""}`} aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className={`candy-confetti-piece is-${p.shape}`}
          style={{
            backgroundColor: p.color,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
            ["--cx" as string]: `${p.x.toFixed(1)}px`,
            ["--cy" as string]: `${p.y.toFixed(1)}px`,
            ["--cr" as string]: `${p.rot.toFixed(0)}deg`,
            ["--cs" as string]: String(p.scale.toFixed(2)),
          }}
        />
      ))}
    </div>
  );
}
