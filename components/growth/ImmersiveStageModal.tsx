"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Compass, Download, FlipHorizontal2, X } from "lucide-react";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import { registerExploreBackHandler } from "./explore-nav";
import "./card-3d.css";

export type CardBackMeta = {
  serial?: string;
  title?: string;
  rarity?: string;
  series?: string;
  issuedAt?: string;
  subtitle?: string;
};

type IOSDeviceOrientationEvent = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

type PhysicsState = {
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  trx: number;
  try: number;
  flip: number;
  vflip: number;
  tflip: number;
  scale: number;
  vscale: number;
  tscale: number;
  gx: number;
  gy: number;
  glare: number;
  tglare: number;
};

const MAX_TILT = 24;
const MIN_SCALE = 0.78;
const MAX_SCALE = 1.55;
const FLIP_VELOCITY_THRESHOLD = 0.55; // px/ms

/**
 * Fullscreen dark-gallery True 3D Metal Collectible showcase modal.
 * - Real 5-layer metallic thickness + solid cast shadow reacting to tilt/flip
 * - True double-sided flip with official obsidian Heika card back (/icons/heika-192.png)
 * - requestAnimationFrame spring-damping physics with natural overshoot on release
 * - Fast horizontal flick or double-tap/double-click flips 180°
 * - Wheel / two-finger pinch zoom
 * - Floating bottom glass dock (Flip / Gyro w/ iOS 13+ permission / Close)
 */
export default function ImmersiveStageModal({
  open,
  onClose,
  onSave,
  hint = "拖动倾斜 · 快甩或双击翻面 · 双指缩放观赏",
  backMeta,
  initialFlipped = false,
  showCardBack = true,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onSave?: () => void;
  hint?: string;
  backMeta?: CardBackMeta;
  initialFlipped?: boolean;
  showCardBack?: boolean;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [isFlipped, setIsFlipped] = useState(initialFlipped);
  const [gyroActive, setGyroActive] = useState(false);
  const [gyroTip, setGyroTip] = useState("");
  const [dragging, setDragging] = useState(false);

  const rigRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const gyroBaseRef = useRef<{ beta: number; gamma: number } | null>(null);
  const lastTapRef = useRef<{ ts: number; x: number; y: number }>({ ts: 0, x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastT: number;
    vx: number;
    moved: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    vx: 0,
    moved: 0,
  });
  const pinchRef = useRef<{ active: boolean; startDist: number; startScale: number }>({
    active: false,
    startDist: 0,
    startScale: 1,
  });

  const physRef = useRef<PhysicsState>({
    rx: 0,
    ry: 0,
    vrx: 0,
    vry: 0,
    trx: 0,
    try: 0,
    flip: initialFlipped ? 180 : 0,
    vflip: 0,
    tflip: initialFlipped ? 180 : 0,
    scale: 1,
    vscale: 0,
    tscale: 1,
    gx: 50,
    gy: 32,
    glare: 0.34,
    tglare: 0.28,
  });

  useBodyScrollLock(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  const flashTip = useCallback((msg: string) => {
    setGyroTip(msg);
    window.setTimeout(() => setGyroTip((cur) => (cur === msg ? "" : cur)), 2200);
  }, []);

  const applyDom = useCallback(() => {
    const el = rigRef.current;
    if (!el) return;
    const p = physRef.current;
    const totalRy = p.ry + p.flip;
    const cosFlip = Math.abs(Math.cos((totalRy * Math.PI) / 180));
    const shx = -p.ry * 1.45;
    const shy = 24 + p.rx * 0.72;
    const shScale = 0.22 + 0.78 * cosFlip;
    const shOp = 0.16 + 0.48 * cosFlip;

    el.style.setProperty("--c3d-rx", `${p.rx.toFixed(2)}deg`);
    el.style.setProperty("--c3d-ry", `${p.ry.toFixed(2)}deg`);
    el.style.setProperty("--c3d-flip", `${p.flip.toFixed(2)}deg`);
    el.style.setProperty("--c3d-scale", p.scale.toFixed(3));
    el.style.setProperty("--c3d-gx", `${p.gx.toFixed(1)}%`);
    el.style.setProperty("--c3d-gy", `${p.gy.toFixed(1)}%`);
    el.style.setProperty("--c3d-glare", p.glare.toFixed(3));
    el.style.setProperty("--c3d-shx", `${shx.toFixed(1)}px`);
    el.style.setProperty("--c3d-shy", `${shy.toFixed(1)}px`);
    el.style.setProperty("--c3d-sh-scale", shScale.toFixed(3));
    el.style.setProperty("--c3d-sh-op", shOp.toFixed(3));
  }, []);

  const stepPhysics = useCallback(
    (ts: number) => {
      const p = physRef.current;
      const dt = Math.min(0.04, Math.max(0.008, lastTsRef.current ? (ts - lastTsRef.current) / 1000 : 1 / 60));
      lastTsRef.current = ts;

      // Tilt spring (slightly underdamped for tactile metal card overshoot)
      const kTilt = 210;
      const cTilt = 17;
      p.vrx += ((p.trx - p.rx) * kTilt - p.vrx * cTilt) * dt;
      p.vry += ((p.try - p.ry) * kTilt - p.vry * cTilt) * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;

      // Flip spring (firm, satisfying snap past 180°)
      const kFlip = 135;
      const cFlip = 15.5;
      p.vflip += ((p.tflip - p.flip) * kFlip - p.vflip * cFlip) * dt;
      p.flip += p.vflip * dt;

      // Zoom spring
      const kScale = 220;
      const cScale = 20;
      p.vscale += ((p.tscale - p.scale) * kScale - p.vscale * cScale) * dt;
      p.scale += p.vscale * dt;

      // Optical glare / sheen tracking
      const targetGx = Math.max(5, Math.min(95, 50 + (p.ry / MAX_TILT) * 42 + Math.sin((p.flip * Math.PI) / 180) * 28));
      const targetGy = Math.max(5, Math.min(95, 36 - (p.rx / MAX_TILT) * 34));
      p.gx += (targetGx - p.gx) * Math.min(1, dt * 14);
      p.gy += (targetGy - p.gy) * Math.min(1, dt * 14);
      p.glare += (p.tglare - p.glare) * Math.min(1, dt * 10);

      applyDom();

      const settled =
        Math.abs(p.trx - p.rx) < 0.03 &&
        Math.abs(p.try - p.ry) < 0.03 &&
        Math.abs(p.vrx) < 0.05 &&
        Math.abs(p.vry) < 0.05 &&
        Math.abs(p.tflip - p.flip) < 0.08 &&
        Math.abs(p.vflip) < 0.12 &&
        Math.abs(p.tscale - p.scale) < 0.002 &&
        Math.abs(p.vscale) < 0.005 &&
        Math.abs(p.tglare - p.glare) < 0.005;

      if (settled) {
        p.rx = p.trx;
        p.ry = p.try;
        p.vrx = 0;
        p.vry = 0;
        p.flip = p.tflip;
        p.vflip = 0;
        p.scale = p.tscale;
        p.vscale = 0;
        p.glare = p.tglare;
        applyDom();
        rafRef.current = null;
        lastTsRef.current = 0;
      } else {
        rafRef.current = requestAnimationFrame(stepPhysics);
      }
    },
    [applyDom],
  );

  const wakePhysics = useCallback(() => {
    if (rafRef.current === null && typeof requestAnimationFrame !== "undefined") {
      lastTsRef.current = 0;
      rafRef.current = requestAnimationFrame(stepPhysics);
    }
  }, [stepPhysics]);

  const triggerFlip = useCallback(
    (direction: 1 | -1 = 1) => {
      if (!showCardBack) return;
      const p = physRef.current;
      p.tflip += direction * 180;
      p.vflip += direction * 120;
      p.tglare = 0.72;
      const normalized = Math.round(p.tflip / 180);
      setIsFlipped(Math.abs(normalized) % 2 === 1);
      wakePhysics();
      window.setTimeout(() => {
        if (!dragRef.current.active) {
          physRef.current.tglare = 0.28;
          wakePhysics();
        }
      }, 320);
    },
    [showCardBack, wakePhysics],
  );

  // Reset state on open & handle Back / Escape / rAF cleanup
  useEffect(() => {
    if (!open) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setGyroActive(false);
      setDragging(false);
      return;
    }

    setChromeVisible(true);
    setIsFlipped(initialFlipped);
    gyroBaseRef.current = null;
    physRef.current = {
      rx: 6,
      ry: -10,
      vrx: 0,
      vry: 0,
      trx: 0,
      try: 0,
      flip: initialFlipped ? 180 : 0,
      vflip: 0,
      tflip: initialFlipped ? 180 : 0,
      scale: 0.92,
      vscale: 0,
      tscale: 1,
      gx: 42,
      gy: 32,
      glare: 0.56,
      tglare: 0.28,
    };
    applyDom();
    wakePhysics();

    const offBack = registerExploreBackHandler(() => {
      onClose();
      return true;
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === " " || e.key === "Enter") triggerFlip(1);
    };
    window.addEventListener("keydown", onKey);

    return () => {
      offBack();
      window.removeEventListener("keydown", onKey);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [open, initialFlipped, onClose, applyDom, wakePhysics, triggerFlip]);

  // Gyroscope listener when enabled
  useEffect(() => {
    if (!open || !gyroActive) return;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (dragRef.current.active) return;
      if (e.beta === null && e.gamma === null) return;
      const beta = e.beta ?? 45;
      const gamma = e.gamma ?? 0;
      if (!gyroBaseRef.current) {
        gyroBaseRef.current = { beta, gamma };
      }
      const dBeta = Math.max(-28, Math.min(28, beta - gyroBaseRef.current.beta));
      const dGamma = Math.max(-28, Math.min(28, gamma - gyroBaseRef.current.gamma));
      const p = physRef.current;
      p.trx = -dBeta * 0.62;
      p.try = dGamma * 0.72;
      p.tglare = 0.28 + Math.min(0.42, (Math.abs(dBeta) + Math.abs(dGamma)) / 70);
      wakePhysics();
    };
    window.addEventListener("deviceorientation", onOrient);
    return () => window.removeEventListener("deviceorientation", onOrient);
  }, [open, gyroActive, wakePhysics]);

  const toggleGyro = useCallback(async () => {
    if (gyroActive) {
      setGyroActive(false);
      gyroBaseRef.current = null;
      physRef.current.trx = 0;
      physRef.current.try = 0;
      physRef.current.tglare = 0.28;
      wakePhysics();
      return;
    }
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
      flashTip("当前设备不支持体感陀螺仪");
      return;
    }
    const ctor = DeviceOrientationEvent as IOSDeviceOrientationEvent;
    if (typeof ctor.requestPermission === "function") {
      try {
        const res = await ctor.requestPermission();
        if (res !== "granted") {
          flashTip("未授予体感权限，可拖动观赏");
          return;
        }
      } catch {
        flashTip("体感权限请求失败，请重试");
        return;
      }
    }
    gyroBaseRef.current = null;
    setGyroActive(true);
    flashTip("已开启体感观卡 · 轻晃手机体验流光");
  }, [gyroActive, flashTip, wakePhysics]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (e.pointerType === "touch" && !e.isPrimary) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const now = performance.now();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: now,
      vx: 0,
      moved: 0,
    };
    setDragging(true);
    physRef.current.tglare = 0.56;
    wakePhysics();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current.active) return;
    const d = dragRef.current;
    if (!d.active) {
      if (e.pointerType === "mouse" && !gyroActive) {
        const rect = rigRef.current?.getBoundingClientRect();
        if (rect && rect.width && rect.height) {
          const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
          physRef.current.trx = -(py - 0.5) * 20;
          physRef.current.try = (px - 0.5) * 22;
          physRef.current.tglare = 0.44;
          wakePhysics();
        }
      }
      return;
    }
    if (e.pointerId !== d.pointerId) return;

    const now = performance.now();
    const dt = Math.max(1, now - d.lastT);
    const stepX = e.clientX - d.lastX;
    const stepY = e.clientY - d.lastY;
    d.vx = d.vx * 0.45 + (stepX / dt) * 0.55;
    d.moved += Math.hypot(stepX, stepY);
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.lastT = now;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const p = physRef.current;
    p.try = Math.max(-MAX_TILT, Math.min(MAX_TILT, dx * 0.19));
    p.trx = Math.max(-MAX_TILT, Math.min(MAX_TILT, -dy * 0.17));
    p.tglare = 0.58;
    wakePhysics();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || e.pointerId !== d.pointerId) return;
    d.active = false;
    setDragging(false);

    const dx = e.clientX - d.startX;
    const p = physRef.current;
    p.trx = 0;
    p.try = 0;
    p.tglare = 0.28;

    // Fast horizontal flick triggers 180° flip
    if (showCardBack && Math.abs(dx) > 40 && Math.abs(d.vx) > FLIP_VELOCITY_THRESHOLD) {
      triggerFlip(d.vx >= 0 ? 1 : -1);
      return;
    }

    // Distinguish tap vs drag; double-tap flips card
    if (d.moved < 10) {
      const now = performance.now();
      const prev = lastTapRef.current;
      if (now - prev.ts < 280 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 28) {
        lastTapRef.current = { ts: 0, x: 0, y: 0 };
        if (showCardBack && (e.target as HTMLElement).closest(".card3d-solid")) {
          triggerFlip(1);
          return;
        }
      } else {
        lastTapRef.current = { ts: now, x: e.clientX, y: e.clientY };
        if (!(e.target as HTMLElement).closest("button")) {
          setChromeVisible((v) => !v);
        }
      }
    }

    wakePhysics();
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const a = e.touches[0];
      const b = e.touches[1];
      pinchRef.current = {
        active: true,
        startDist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        startScale: physRef.current.tscale,
      };
      dragRef.current.active = false;
      setDragging(false);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current.active && pinchRef.current.startDist > 0) {
      const a = e.touches[0];
      const b = e.touches[1];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const next = pinchRef.current.startScale * (dist / pinchRef.current.startDist);
      physRef.current.tscale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, next));
      wakePhysics();
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current.active = false;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const next = physRef.current.tscale - e.deltaY * 0.0014;
    physRef.current.tscale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, next));
    wakePhysics();
  };

  const handlePointerLeave = () => {
    if (dragRef.current.active || gyroActive) return;
    physRef.current.trx = 0;
    physRef.current.try = 0;
    physRef.current.tglare = 0.28;
    wakePhysics();
  };

  if (!mounted || !open || typeof document === "undefined") return null;

  const hasMeta = Boolean(backMeta && (backMeta.title || backMeta.serial || backMeta.rarity || backMeta.issuedAt));

  return createPortal(
    <div
      className={`im-stage-overlay${dragging ? " is-dragging" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="沉浸全屏 3D 观赏"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onWheel={handleWheel}
    >
      <div className="im-stage-spotlight" aria-hidden="true" />

      {onSave && (
        <div className={`im-stage-topbar${chromeVisible ? "" : " is-hidden"}`} onClick={(e) => e.stopPropagation()}>
          <button type="button" className="im-stage-pill" onClick={onSave}>
            <Download size={14} />
            <span>保存图片</span>
          </button>
        </div>
      )}

      <div ref={rigRef} className="card3d-rig" onDoubleClick={() => triggerFlip(1)}>
        <div className="card3d-shadow" aria-hidden="true" />

        <div className="card3d-solid">
          {/* 5 stacked brushed metallic thickness slices */}
          <span className="card3d-edge card3d-edge--1" aria-hidden="true" />
          <span className="card3d-edge card3d-edge--2" aria-hidden="true" />
          <span className="card3d-edge card3d-edge--3" aria-hidden="true" />
          <span className="card3d-edge card3d-edge--4" aria-hidden="true" />
          <span className="card3d-edge card3d-edge--5" aria-hidden="true" />

          {/* Front Face */}
          <div className="card3d-face card3d-face--front">
            <div className="im-stage-inner">
              {children}
              <div className="card3d-foil" aria-hidden="true" />
              <div className="card3d-glare" aria-hidden="true" />
            </div>
          </div>

          {/* Official Obsidian Black Card Back */}
          {showCardBack && (
            <div className="card3d-face card3d-face--back" aria-hidden={!isFlipped}>
              <div className="card3d-back">
                <div className="card3d-back-top">
                  <span>{backMeta?.series || "OFFICIAL EDITION"}</span>
                  <span>{backMeta?.serial || "NO. 0001"}</span>
                </div>

                <div className="card3d-back-center">
                  <div className="card3d-back-emblem">
                    <div className="card3d-back-emblem-inner">
                      <img src="/icons/heika-192.png" alt="HEIKA" className="card3d-back-emblem-img" loading="lazy" decoding="async" />
                    </div>
                  </div>
                  <div className="card3d-back-wordmark">HEIKA</div>
                </div>

                <div className="card3d-back-security" aria-hidden="true" />

                <div className="card3d-back-meta">
                  {hasMeta ? (
                    <>
                      <div className="card3d-back-title-row">
                        <span className="card3d-back-title">{backMeta?.title || "黑卡典藏"}</span>
                        {backMeta?.rarity && (
                          <span className="card3d-back-rarity-seal">{backMeta.rarity}</span>
                        )}
                      </div>
                      <div className="card3d-back-foot">
                        <span>{backMeta?.serial || "HEIKA COLLECTIBLE"}</span>
                        <span>{backMeta?.issuedAt || "ARCHIVE"}</span>
                      </div>
                    </>
                  ) : (
                    <div className="card3d-back-fallback">HEIKA COLLECTIBLE</div>
                  )}
                </div>

                <div className="card3d-foil" aria-hidden="true" />
                <div className="card3d-glare" aria-hidden="true" />
              </div>
            </div>
          )}
        </div>
      </div>

      <p className={`im-stage-hint${chromeVisible ? "" : " is-hidden"}`}>{gyroTip || hint}</p>

      {/* Bottom Floating Glass Toolbar (2–3 crisp icons) */}
      <div
        className={`im-stage-dock${chromeVisible ? "" : " is-hidden"}`}
        role="toolbar"
        aria-label="3D 卡片控制"
        onClick={(e) => e.stopPropagation()}
      >
        {showCardBack && (
          <>
            <button
              type="button"
              className={`im-stage-dock-btn${isFlipped ? " is-active" : ""}`}
              onClick={() => triggerFlip(1)}
              aria-label="翻转卡背"
            >
              <FlipHorizontal2 size={15} />
              <span>{isFlipped ? "翻转正面" : "翻转卡背"}</span>
            </button>
            <span className="im-stage-dock-sep" aria-hidden="true" />
          </>
        )}
        <button
          type="button"
          className={`im-stage-dock-btn${gyroActive ? " is-active" : ""}`}
          onClick={() => void toggleGyro()}
          aria-label="体感观卡"
        >
          <Compass size={15} />
          <span>体感观卡</span>
        </button>
        <span className="im-stage-dock-sep" aria-hidden="true" />
        <button
          type="button"
          className="im-stage-dock-btn"
          onClick={onClose}
          aria-label="关闭"
        >
          <X size={15} />
          <span>关闭</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
