"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AppWindow, Check, ChevronDown, Sparkles, X } from "lucide-react";
import { resolvePlatformHref, triggerPlatformTransition } from "@/lib/platform-transition";

export type PlatformId = "heika" | "heika_apps";

const PLATFORMS: {
  id: PlatformId;
  name: string;
  tagline: string;
  href: string;
  previewPoints: string[];
}[] = [
  {
    id: "heika",
    name: "HEIKA · 黑卡",
    tagline: "每日翻卡、深度阅读、AI 精选与创作者社区",
    href: "/",
    previewPoints: ["每日 24h 翻卡", "AI 精选专题", "创作者合集与私信"],
  },
  {
    id: "heika_apps",
    name: "HEIKA APPS",
    tagline: "独立开发者、AI Agent、Skill、工作流与开源应用分发",
    href: "/apps",
    previewPoints: ["编辑精选与即开即用", "100MB 托管与多渠道分发", "无缝接入黑卡商城 1:1 权益"],
  },
];

export function usePlatformSwipe({
  current,
  onNavigate,
}: {
  current: PlatformId;
  onNavigate?: (target: PlatformId, href: string) => void;
}) {
  const router = useRouter();
  const touchRef = useRef<{ x: number; y: number; at: number } | null>(null);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchRef.current = { x: t.clientX, y: t.clientY, at: Date.now() };
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Math.max(1, Date.now() - start.at);
    const velocity = Math.abs(dx) / dt;
    if (Math.abs(dx) < 56 && !(Math.abs(dx) > 36 && velocity > 0.45)) return;
    if (Math.abs(dy) > Math.abs(dx) * 0.6) return;

    if (current === "heika" && dx < 0) {
      const dest = resolvePlatformHref("/apps");
      triggerPlatformTransition({
        direction: "to-apps",
        href: dest,
        navigate: () => {
          if (onNavigate) onNavigate("heika_apps", dest);
          else router.push(dest);
        },
      });
    } else if (current === "heika_apps" && dx > 0) {
      const dest = resolvePlatformHref("/");
      triggerPlatformTransition({
        direction: "to-heika",
        href: dest,
        navigate: () => {
          if (onNavigate) onNavigate("heika", dest);
          else router.push(dest);
        },
      });
    }
  }, [current, onNavigate, router]);

  return { onTouchStart, onTouchEnd };
}

export function PlatformBrandDropdown({
  current,
  compact = false,
  directSwitch = false,
}: {
  current: PlatformId;
  compact?: boolean;
  directSwitch?: boolean;
}) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pressTimer = useRef<number | null>(null);
  const longPressedRef = useRef(false);

  useEffect(() => {
    if (!menuOpen && !fullscreenOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setFullscreenOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen, fullscreenOpen]);

  const switchTo = (p: (typeof PLATFORMS)[number]) => {
    setMenuOpen(false);
    setFullscreenOpen(false);
    if (p.id === current) return;
    const dest = resolvePlatformHref(p.href);
    triggerPlatformTransition({
      direction: p.id === "heika_apps" ? "to-apps" : "to-heika",
      href: dest,
      navigate: () => router.push(dest),
    });
  };

  const currentInfo = PLATFORMS.find((p) => p.id === current) || PLATFORMS[0];
  const switchTarget = PLATFORMS.find((p) => p.id !== current) || PLATFORMS[0];

  const directJump = () => {
    const dest = resolvePlatformHref(switchTarget.href);
    triggerPlatformTransition({
      direction: switchTarget.id === "heika_apps" ? "to-apps" : "to-heika",
      href: dest,
      navigate: () => router.push(dest),
    });
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`heika-brand-switch${directSwitch ? " is-direct" : ""}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={directSwitch ? (current === "heika" ? "进入黑卡应用中心" : "返回黑卡主站") : `切换平台，当前为 ${currentInfo.name}`}
        onClick={() => {
          if (directSwitch) {
            directJump();
            return;
          }
          if (longPressedRef.current) {
            longPressedRef.current = false;
            return;
          }
          setMenuOpen((v) => !v);
        }}
        onPointerDown={() => {
          if (directSwitch) return;
          longPressedRef.current = false;
          pressTimer.current = window.setTimeout(() => {
            longPressedRef.current = true;
            setMenuOpen(false);
            setFullscreenOpen(true);
          }, 480);
        }}
        onPointerUp={() => {
          if (pressTimer.current) window.clearTimeout(pressTimer.current);
        }}
        onPointerCancel={() => {
          if (pressTimer.current) window.clearTimeout(pressTimer.current);
        }}
      >
        <span className="brand">
          <span>黑卡</span>
          {current !== "heika" && <i>应用</i>}
        </span>
        {!compact && !directSwitch && <ChevronDown className="heika-brand-chevron" size={14} aria-hidden="true" />}
      </button>

      {!directSwitch && menuOpen && typeof document !== "undefined" && createPortal(
        <div
          className="choice-select-backdrop is-portal"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setMenuOpen(false);
              triggerRef.current?.focus();
            }
          }}
        >
          <section className="choice-select-panel is-portal" role="menu" aria-label="切换黑卡平台">
            <header className="choice-select-heading">
              <strong>切换平台</strong>
              <button type="button" aria-label="关闭" onClick={() => { setMenuOpen(false); triggerRef.current?.focus(); }}>
                <X size={18} />
              </button>
            </header>
            <div className="choice-select-menu">
              {PLATFORMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={current === p.id}
                  className={`choice-select-option${current === p.id ? " selected" : ""}`}
                  onClick={() => switchTo(p)}
                >
                  <span>
                    <strong>{p.name}</strong>
                    <small>{p.tagline}</small>
                  </span>
                  {current === p.id && <Check size={17} aria-hidden="true" />}
                </button>
              ))}
              <button
                type="button"
                className="choice-select-option"
                onClick={() => {
                  setMenuOpen(false);
                  setFullscreenOpen(true);
                }}
              >
                <span>
                  <strong>浏览全部平台</strong>
                  <small>全屏查看双平台定位与概览</small>
                </span>
              </button>
            </div>
          </section>
        </div>,
        document.body,
      )}

      {!directSwitch && fullscreenOpen && typeof document !== "undefined" && createPortal(
        <div className="fp-overlay" role="dialog" aria-modal="true" aria-label="全部平台选择器">
          <header className="fp-header">
            <span className="fp-brand">HEIKA PLATFORM</span>
            <button
              type="button"
              className="fp-back-btn"
              aria-label="关闭平台选择器"
              onClick={() => { setFullscreenOpen(false); triggerRef.current?.focus(); }}
            >
              <X size={18} />
            </button>
          </header>
          <main className="fp-main" style={{ justifyContent: "center" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, width: "min(760px, 100%)" }}>
              {PLATFORMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => switchTo(p)}
                  style={{
                    textAlign: "left",
                    padding: 20,
                    borderRadius: 16,
                    border: current === p.id ? "1.5px solid var(--action, var(--brand-accent))" : "1px solid var(--line)",
                    background: "var(--surface)",
                    color: "var(--ink)",
                    display: "grid",
                    gap: 10,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 17 }}>
                      {p.id === "heika" ? <Sparkles size={18} /> : <AppWindow size={18} />}
                      {p.name}
                    </span>
                    {current === p.id && <span className="admin-role-badge">当前</span>}
                  </div>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>{p.tagline}</p>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--muted)", display: "grid", gap: 4 }}>
                    {p.previewPoints.map((pt) => <li key={pt}>{pt}</li>)}
                  </ul>
                </button>
              ))}
            </div>
          </main>
        </div>,
        document.body,
      )}
    </>
  );
}
