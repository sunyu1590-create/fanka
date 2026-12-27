"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import "./card-3d.css";

/**
 * Interactive 3D holographic tilt card with subtle metallic rim thickness,
 * rAF spring-damping physics (natural overshoot on release), and dual-layer specular foil.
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
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const stateRef = useRef({
    rx: 0,
    ry: 0,
    vrx: 0,
    vry: 0,
    trx: 0,
    try: 0,
    gx: 50,
    gy: 30,
    tgx: 50,
    tgy: 30,
    go: 0.18,
    tgo: 0.18,
  });

  const applyVars = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const s = stateRef.current;
    el.style.setProperty("--holo-rx", `${s.rx.toFixed(2)}deg`);
    el.style.setProperty("--holo-ry", `${s.ry.toFixed(2)}deg`);
    el.style.setProperty("--holo-gx", `${s.gx.toFixed(1)}%`);
    el.style.setProperty("--holo-gy", `${s.gy.toFixed(1)}%`);
    el.style.setProperty("--holo-go", s.go.toFixed(3));
    el.style.setProperty("--holo-sx", `${(-s.ry * 0.9).toFixed(1)}px`);
    el.style.setProperty("--holo-sy", `${(14 + s.rx * 0.55).toFixed(1)}px`);
  }, []);

  const step = useCallback(
    (ts: number) => {
      const s = stateRef.current;
      const dt = Math.min(0.04, Math.max(0.008, lastTsRef.current ? (ts - lastTsRef.current) / 1000 : 1 / 60));
      lastTsRef.current = ts;

      const k = 220;
      const c = 18;
      s.vrx += ((s.trx - s.rx) * k - s.vrx * c) * dt;
      s.vry += ((s.try - s.ry) * k - s.vry * c) * dt;
      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;

      const blend = Math.min(1, dt * 16);
      s.gx += (s.tgx - s.gx) * blend;
      s.gy += (s.tgy - s.gy) * blend;
      s.go += (s.tgo - s.go) * Math.min(1, dt * 12);

      applyVars();

      const settled =
        Math.abs(s.trx - s.rx) < 0.03 &&
        Math.abs(s.try - s.ry) < 0.03 &&
        Math.abs(s.vrx) < 0.06 &&
        Math.abs(s.vry) < 0.06 &&
        Math.abs(s.tgo - s.go) < 0.005;

      if (settled) {
        s.rx = s.trx;
        s.ry = s.try;
        s.vrx = 0;
        s.vry = 0;
        s.gx = s.tgx;
        s.gy = s.tgy;
        s.go = s.tgo;
        applyVars();
        rafRef.current = null;
        lastTsRef.current = 0;
      } else {
        rafRef.current = requestAnimationFrame(step);
      }
    },
    [applyVars],
  );

  const wake = useCallback(() => {
    if (rafRef.current === null && typeof requestAnimationFrame !== "undefined") {
      lastTsRef.current = 0;
      rafRef.current = requestAnimationFrame(step);
    }
  }, [step]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  const handleMove = useCallback(
    (clientX: number, clientY: number) => {
      const el = ref.current;
      if (!el || !active) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      const s = stateRef.current;
      s.try = (px - 0.5) * 2 * maxTilt;
      s.trx = -(py - 0.5) * 2 * maxTilt;
      s.tgx = px * 100;
      s.tgy = py * 100;
      s.tgo = foilIntensity;
      el.dataset.tilting = "1";
      wake();
    },
    [active, foilIntensity, maxTilt, wake],
  );

  const handleReset = useCallback(() => {
    const el = ref.current;
    if (el) delete el.dataset.tilting;
    const s = stateRef.current;
    s.trx = 0;
    s.try = 0;
    s.tgx = 50;
    s.tgy = 30;
    s.tgo = 0.18;
    wake();
  }, [wake]);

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
        {active && (
          <>
            <span className="holo-edge holo-edge--3" aria-hidden="true" />
            <span className="holo-edge holo-edge--2" aria-hidden="true" />
            <span className="holo-edge holo-edge--1" aria-hidden="true" />
          </>
        )}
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
