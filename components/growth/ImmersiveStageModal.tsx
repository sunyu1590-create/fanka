"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import { registerExploreBackHandler } from "./explore-nav";

/**
 * Fullscreen dark-gallery 3D showcase modal for Posters & Blind-Box Collectible Cards.
 * Supports pointer-drag 3D tilt + mobile gyroscope tilt + rainbow foil sheen.
 * Tap backdrop/stage once to hide minimal chrome for completely clean screenshots.
 */
export default function ImmersiveStageModal({
  open,
  onClose,
  onSave,
  hint = "拖动或轻晃手机体验 3D 倾角 · 轻点隐藏按钮",
  children,
}: {
  open: boolean;
  onClose: () => void;
  onSave?: () => void;
  hint?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setChromeVisible(true);
    const offBack = registerExploreBackHandler(() => {
      onClose();
      return true;
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onOrient = (e: DeviceOrientationEvent) => {
      const el = stageRef.current;
      if (!el) return;
      const beta = Math.max(-28, Math.min(28, (e.beta ?? 40) - 40));
      const gamma = Math.max(-28, Math.min(28, e.gamma ?? 0));
      el.style.setProperty("--im-rx", `${(-beta * 0.42).toFixed(2)}deg`);
      el.style.setProperty("--im-ry", `${(gamma * 0.48).toFixed(2)}deg`);
      el.style.setProperty("--im-gx", `${(50 + gamma * 1.4).toFixed(1)}%`);
      el.style.setProperty("--im-gy", `${(50 + beta * 1.2).toFixed(1)}%`);
    };
    window.addEventListener("deviceorientation", onOrient);
    return () => {
      offBack();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("deviceorientation", onOrient);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  const applyTilt = useCallback((clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    el.style.setProperty("--im-rx", `${(-(py - 0.5) * 24).toFixed(2)}deg`);
    el.style.setProperty("--im-ry", `${((px - 0.5) * 24).toFixed(2)}deg`);
    el.style.setProperty("--im-gx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--im-gy", `${(py * 100).toFixed(1)}%`);
  }, []);

  const resetTilt = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty("--im-rx", "0deg");
    el.style.setProperty("--im-ry", "0deg");
    el.style.setProperty("--im-gx", "50%");
    el.style.setProperty("--im-gy", "30%");
  }, []);

  if (!mounted || !open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="im-stage-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="沉浸全屏观赏"
      onClick={() => setChromeVisible((v) => !v)}
      onPointerMove={(e) => {
        if (e.buttons > 0 || e.pointerType === "mouse") applyTilt(e.clientX, e.clientY);
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (t) applyTilt(t.clientX, t.clientY);
      }}
      onPointerUp={resetTilt}
      onTouchEnd={resetTilt}
    >
      <div className="im-stage-spotlight" aria-hidden="true" />

      {chromeVisible && (
        <div className="im-stage-topbar" onClick={(e) => e.stopPropagation()}>
          {onSave && (
            <button type="button" className="im-stage-pill" onClick={onSave}>
              <Download size={15} />
              <span>保存图片</span>
            </button>
          )}
          <button type="button" className="im-stage-pill is-close" onClick={onClose} aria-label="退出全屏">
            <X size={16} />
            <span>退出</span>
          </button>
        </div>
      )}

      <div ref={stageRef} className="im-stage-3d" onClick={(e) => e.stopPropagation()}>
        <div className="im-stage-inner" onClick={() => setChromeVisible((v) => !v)}>
          {children}
          <div className="im-stage-foil" aria-hidden="true" />
        </div>
      </div>

      {chromeVisible && <p className="im-stage-hint">{hint}</p>}
    </div>,
    document.body,
  );
}
