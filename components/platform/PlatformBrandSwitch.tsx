"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Layers, X } from "lucide-react";
import { listPlatforms } from "@/lib/platform/registry";
import { createSwipeTracker, resolveBottomCapsuleSwipe, updateSwipeLock, type SwipeTracker } from "@/lib/platform/gesture";
import type { PlatformId } from "@/lib/platform/types";

const GESTURE_HINT_KEY = "heika-apps-gesture-hint-seen";

export function PlatformBrandSwitch({
  currentPlatformId,
  variant = "heika",
}: {
  currentPlatformId: PlatformId;
  variant?: "heika" | "apps";
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<PlatformId | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const longPressTimer = useRef<number | null>(null);
  const longPressFired = useRef(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const platforms = listPlatforms();

  useEffect(() => {
    if (!menuOpen && !switcherOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSwitcherOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, switcherOpen]);

  async function navigateToPlatform(targetId: PlatformId) {
    setMenuOpen(false);
    setSwitcherOpen(false);
    setSwitchError(null);
    if (targetId === currentPlatformId) return;

    const target = platforms.find((p) => p.id === targetId);
    if (!target) return;

    setSwitchingTo(targetId);
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    await new Promise((r) => setTimeout(r, reducedMotion ? 120 : 480));
    setSwitchingTo(null);
    router.push(target.rootRoute);
  }

  function startLongPress() {
    longPressFired.current = false;
    longPressTimer.current = window.setTimeout(() => {
      longPressFired.current = true;
      setMenuOpen(false);
      setSwitcherOpen(true);
    }, 480);
  }

  function clearLongPress() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  return (
    <div className="platform-brand-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="platform-brand-trigger"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="切换平台"
        onPointerDown={startLongPress}
        onPointerUp={clearLongPress}
        onPointerCancel={clearLongPress}
        onClick={() => {
          if (longPressFired.current) {
            longPressFired.current = false;
            return;
          }
          setMenuOpen((o) => !o);
        }}
      >
        {variant === "heika" ? (
          <span className="brand"><span>黑卡</span><i>HEIKA</i></span>
        ) : (
          <span className="brand"><span>HEIKA</span><i>APPS</i></span>
        )}
        <ChevronDown size={13} className="platform-brand-chevron" aria-hidden="true" />
      </button>

      {menuOpen && (
        <>
          <button
            type="button"
            className="platform-menu-scrim"
            aria-label="关闭平台菜单"
            onClick={() => setMenuOpen(false)}
          />
          <div className="platform-glass-menu" role="menu" aria-label="选择平台">
            {platforms.map((p) => {
              const active = p.id === currentPlatformId;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className="platform-menu-item"
                  onClick={() => void navigateToPlatform(p.id)}
                >
                  <div>
                    <strong>{p.brand.name}</strong>
                    <small>{p.brand.tagline}</small>
                  </div>
                  {active ? <Check size={16} aria-hidden="true" /> : null}
                </button>
              );
            })}
            <div className="platform-menu-divider" />
            <button
              type="button"
              role="menuitem"
              className="platform-menu-all"
              onClick={() => {
                setMenuOpen(false);
                setSwitcherOpen(true);
              }}
            >
              <span>浏览全部平台</span>
              <Layers size={15} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {switcherOpen && (
        <div className="platform-switcher-overlay" role="dialog" aria-modal="true" aria-label="全部平台">
          <div className="platform-switcher-head">
            <div>
              <strong style={{ fontSize: 18 }}>选择平台</strong>
              <p style={{ fontSize: 12, opacity: 0.68 }}>单点卡片立即切换，预览已做隐私脱敏</p>
            </div>
            <button
              type="button"
              className="platform-switcher-close"
              aria-label="关闭平台选择器"
              onClick={() => setSwitcherOpen(false)}
            >
              <X size={18} />
            </button>
          </div>
          <div className="platform-switcher-grid">
            {platforms.map((p) => {
              const active = p.id === currentPlatformId;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`platform-card${active ? " is-active" : ""}`}
                  onClick={() => void navigateToPlatform(p.id)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 17 }}>{p.brand.name}</strong>
                    {active && <span style={{ fontSize: 12, opacity: 0.8 }}>当前所在</span>}
                  </div>
                  <p style={{ fontSize: 13, opacity: 0.75 }}>{p.brand.tagline}</p>
                  <div className="platform-card-preview" aria-hidden="true">
                    <span>安全界面快照（已隐藏私信、订单与账号信息）</span>
                    <span>入口：{p.rootRoute}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {switchingTo && (
        <div className="platform-transition-veil" role="status" aria-live="polite">
          <div style={{ textAlign: "center" }}>
            <strong style={{ fontSize: 16 }}>
              正在切换至 {platforms.find((p) => p.id === switchingTo)?.brand.name}
            </strong>
          </div>
        </div>
      )}

      {switchError && (
        <div className="platform-gesture-hint" role="alert">
          <span>{switchError}</span>
          <button type="button" onClick={() => setSwitchError(null)}>关闭</button>
        </div>
      )}
    </div>
  );
}

/**
 * 仅绑定在主平台底栏四图标胶囊（nav.bottom-nav）上的横向手势：
 * - 不拦截垂直滚动、图标点击或右侧加号；
 * - 向左滑动进入 HEIKA APPS；首次展示可关闭的一次性引导。
 */
export function useBottomCapsuleSwipe(onTrigger: (target: PlatformId) => void) {
  const trackerRef = useRef<SwipeTracker | null>(null);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    try {
      if (!localStorage.getItem(GESTURE_HINT_KEY)) {
        setShowHint(true);
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  function dismissHint() {
    setShowHint(false);
    try {
      localStorage.setItem(GESTURE_HINT_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  const handlers = {
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      trackerRef.current = createSwipeTracker(t.clientX, t.clientY);
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (!trackerRef.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      updateSwipeLock(trackerRef.current, t.clientX, t.clientY);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!trackerRef.current || !e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const target = resolveBottomCapsuleSwipe(trackerRef.current, t.clientX, t.clientY);
      trackerRef.current = null;
      if (target) {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try { navigator.vibrate(10); } catch { /* ignore */ }
        }
        dismissHint();
        onTrigger(target);
      }
    },
    onTouchCancel: () => {
      trackerRef.current = null;
    },
  };

  return { handlers, showHint, dismissHint };
}
