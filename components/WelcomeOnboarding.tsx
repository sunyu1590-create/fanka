"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Crown,
  FolderKanban,
  Gift,
  Grid2x2,
  Layers,
  LayoutGrid,
  Sparkles,
  X,
} from "lucide-react";

export type OnboardingTopicOption = {
  tag: string;
  title: string;
  description: string;
  image: string;
};

export type WelcomeTourRoute =
  | { tab: "today" }
  | { tab: "discover"; channel: "community" | "ai" | "series" }
  | { tab: "exploration-center" };

export type WelcomeDestination = "home" | "benefits" | "apps";

type Props = {
  isReplay?: boolean;
  initialStep?: number;
  homeMode: "waterfall" | "blackcard";
  interests: string[];
  topicOptions: readonly OnboardingTopicOption[];
  onSelectHomeMode: (mode: "waterfall" | "blackcard") => void;
  onToggleInterest: (tag: string) => void;
  onNavigateStep: (route: WelcomeTourRoute) => void;
  onGoToAppsTour: () => void;
  onComplete: (destination?: WelcomeDestination) => void;
};

type SpotlightRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

type PopoverPosition = {
  top: number;
  placement: "below" | "above";
  arrowLeft: number;
};

type TourStop = {
  id: string;
  label: string;
  route: WelcomeTourRoute;
  kicker: string;
  title: string;
  description: string;
  selectors: string[];
  mode?: "exact" | "first-row";
  pills?: string[];
};

const TOTAL_STEPS = 7;

const MAIN_TOUR_STOPS: readonly TourStop[] = [
  {
    id: "flip",
    label: "黑卡翻刊",
    route: { tab: "today" },
    kicker: "01 / 07 · 黑卡翻刊主页",
    title: "每天 5 张精选黑卡，翻完也能自由逛",
    description:
      "眼前就是真实的黑卡主页。每天优先为你翻开 5 张精选内容；点下方按钮可实时切换「黑卡翻刊」或「瀑布流」主页样式。",
    selectors: ['[data-tour="today-facet"]', '[data-tour="today-feed"]'],
    mode: "first-row",
  },
  {
    id: "discover",
    label: "精选流",
    route: { tab: "discover", channel: "community" },
    kicker: "02 / 07 · 精选信息流",
    title: "真实卡片流与顶部多频道入口",
    description:
      "已切入真实「精选」信息流，支持图文、长文与视频瀑布流；上方频道栏可随时一键切换 AI 专区、合集与商城。",
    selectors: ['[data-tour="discover-tabs"]', ".discover-channel-tabs", ".dtb-nav"],
    mode: "exact",
    pills: ["精选图文与视频", "实时瀑布流", "多频道一键切"],
  },
  {
    id: "ai",
    label: "AI 专区",
    route: { tab: "discover", channel: "ai" },
    kicker: "03 / 07 · AI 内容专区",
    title: "黑卡 AI 内容流与资源中心",
    description:
      "高亮入口可按 Agent、Prompt、Skills 与教程分类浏览 AI 精选内容；登录会员还可直接调用 AI 创作与阅读辅助额度。",
    selectors: ['[data-tour="ai-featured"]', ".ai-space-explore-entry", ".ai-space-nav"],
    mode: "exact",
    pills: ["Agent / Prompt", "Skills 精选", "AI 创作额度"],
  },
  {
    id: "series",
    label: "专题合集",
    route: { tab: "discover", channel: "series" },
    kicker: "04 / 07 · 专题合集",
    title: "系统化专题合集，一键订阅追更",
    description:
      "创作者会把同主题好内容整理成系列合集，点击即可从头按顺序阅读，支持整套收藏与更新提醒。",
    selectors: ['[data-tour="series-featured"]', ".series-hero-main", ".series-featured"],
    mode: "exact",
    pills: ["本周精选合集", "一键订阅", "系统化阅读"],
  },
  {
    id: "explore",
    label: "探索中心",
    route: { tab: "exploration-center" },
    kicker: "05 / 07 · 探索中心与福利入口",
    title: "翻卡足迹、每日任务与福利中心",
    description:
      "高亮卡片就是「福利中心」直达入口；探索中心还汇聚了连续翻卡日历、卡片接龙、好友共探与探索月报。",
    selectors: ['[data-tour="explore-welfare"]', ".explore-welfare-banner"],
    mode: "exact",
    pills: ["福利中心直达", "探索日历", "卡片接龙", "探索月报"],
  },
];

function clampSpotlight(rect: { top: number; left: number; width: number; height: number }): SpotlightRect {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 6;
  const top = Math.max(8, rect.top - pad);
  const left = Math.max(8, rect.left - pad);
  const width = Math.max(40, Math.min(rect.width + pad * 2, vw - left - 8));
  const maxHeight = Math.max(44, Math.min(vh * 0.48, vh - top - 24));
  const height = Math.max(36, Math.min(rect.height + pad * 2, maxHeight));
  return { top, left, width, height };
}

function measureSpotlight(
  selectors: string[],
  mode: "exact" | "first-row" = "exact",
  allowScroll = false,
): SpotlightRect | null {
  if (typeof window === "undefined" || selectors.length === 0) return null;
  for (const selector of selectors) {
    let el: HTMLElement | null = null;
    try {
      el = document.querySelector(selector) as HTMLElement | null;
    } catch {
      continue;
    }
    if (!el) continue;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") continue;

    let targetEl: HTMLElement = el;
    let customRect: { top: number; left: number; width: number; height: number } | null = null;

    if (mode === "first-row" && el.matches('[data-tour="today-feed"]')) {
      const children = Array.from(el.children).filter((node): node is HTMLElement => {
        if (!(node instanceof HTMLElement)) return false;
        const r = node.getBoundingClientRect();
        return r.width > 40 && r.height > 40;
      });
      if (children.length > 0) {
        const first = children[0].getBoundingClientRect();
        const second = children[1]?.getBoundingClientRect();
        if (second && Math.abs(second.top - first.top) < 40) {
          const top = Math.min(first.top, second.top);
          const left = Math.min(first.left, second.left);
          const right = Math.max(first.right, second.right);
          const bottom = Math.max(first.bottom, second.bottom);
          customRect = { top, left, width: right - left, height: bottom - top };
        } else {
          targetEl = children[0];
        }
      }
    }

    if (allowScroll) {
      const checkRect = customRect ?? targetEl.getBoundingClientRect();
      if (checkRect.top < 64 || checkRect.top + checkRect.height > window.innerHeight - 100) {
        targetEl.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "center" });
        if (customRect && el.matches('[data-tour="today-feed"]')) {
          const c0 = el.children[0]?.getBoundingClientRect();
          const c1 = el.children[1]?.getBoundingClientRect();
          if (c0 && c1 && Math.abs(c1.top - c0.top) < 40) {
            customRect = {
              top: Math.min(c0.top, c1.top),
              left: Math.min(c0.left, c1.left),
              width: Math.max(c0.right, c1.right) - Math.min(c0.left, c1.left),
              height: Math.max(c0.bottom, c1.bottom) - Math.min(c0.top, c1.top),
            };
          }
        }
      }
    }

    const rawRect = customRect ?? targetEl.getBoundingClientRect();
    if (rawRect.width < 24 || rawRect.height < 20) continue;
    return clampSpotlight({
      top: rawRect.top,
      left: rawRect.left,
      width: rawRect.width,
      height: rawRect.height,
    });
  }
  return null;
}

function computePopoverPosition(
  spot: SpotlightRect | null,
  cardWidth: number,
  cardHeight: number,
): PopoverPosition | null {
  if (!spot || typeof window === "undefined") return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 16;
  const safeTop = 16;
  const safeBottom = 18;
  const effectiveW = Math.min(cardWidth || 420, vw - 24);
  const effectiveH = cardHeight || 220;

  const spaceBelow = vh - (spot.top + spot.height) - safeBottom;
  const spaceAbove = spot.top - safeTop;

  let placement: "below" | "above" = "below";
  let top = spot.top + spot.height + gap;

  if (spaceBelow >= effectiveH + gap) {
    placement = "below";
    top = spot.top + spot.height + gap;
  } else if (spaceAbove >= effectiveH + gap) {
    placement = "above";
    top = spot.top - effectiveH - gap;
  } else if (spaceAbove > spaceBelow) {
    placement = "above";
    top = Math.max(safeTop, spot.top - effectiveH - gap);
  } else {
    placement = "below";
    top = Math.min(vh - effectiveH - safeBottom, spot.top + spot.height + gap);
  }

  top = Math.max(safeTop, Math.min(top, vh - effectiveH - safeBottom));

  const cardLeft = (vw - effectiveW) / 2;
  const targetCenterX = spot.left + spot.width / 2;
  const arrowLeft = Math.max(28, Math.min(effectiveW - 28, targetCenterX - cardLeft));

  return { top, placement, arrowLeft };
}

export default function WelcomeOnboarding({
  isReplay = false,
  initialStep = 0,
  homeMode,
  interests,
  topicOptions,
  onSelectHomeMode,
  onToggleInterest,
  onNavigateStep,
  onGoToAppsTour,
  onComplete,
}: Props) {
  const safeInitial = Math.max(0, Math.min(MAIN_TOUR_STOPS.length - 1, initialStep));
  const needsTopicsInitially = !isReplay && initialStep === 0 && interests.length < 3;
  const [phase, setPhase] = useState<"topics" | "tour">(
    needsTopicsInitially ? "topics" : "tour",
  );
  const [step, setStep] = useState(safeInitial);
  const [spot, setSpot] = useState<SpotlightRect | null>(null);
  const [cardSize, setCardSize] = useState<{ w: number; h: number }>({ w: 420, h: 230 });

  const cardRef = useRef<HTMLDivElement | null>(null);
  const currentStop = MAIN_TOUR_STOPS[step] ?? MAIN_TOUR_STOPS[0];
  const navigateRef = useRef(onNavigateStep);
  navigateRef.current = onNavigateStep;
  const goToAppsRef = useRef(onGoToAppsTour);
  goToAppsRef.current = onGoToAppsTour;
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  const syncCardSize = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setCardSize((prev) =>
        Math.abs(prev.w - rect.width) > 2 || Math.abs(prev.h - rect.height) > 2
          ? { w: rect.width, h: rect.height }
          : prev,
      );
    }
  }, []);

  useEffect(() => {
    if (phase !== "tour") return;
    navigateRef.current(currentStop.route);

    let cancelled = false;
    let rafId = 0;
    const syncSpot = (allowScroll = false) => {
      if (cancelled) return;
      const next = measureSpotlight(currentStop.selectors, currentStop.mode, allowScroll);
      setSpot(next);
      syncCardSize();
    };

    rafId = window.requestAnimationFrame(() => syncSpot(true));
    const t1 = window.setTimeout(() => syncSpot(true), 150);
    const t2 = window.setTimeout(() => syncSpot(false), 420);
    const t3 = window.setTimeout(() => syncSpot(false), 900);

    // 监听异步渲染（AI 专区、合集、翻卡流加载完成即刻对齐高亮框）
    let mutRaf = 0;
    const observer = new MutationObserver(() => {
      if (mutRaf) return;
      mutRaf = window.requestAnimationFrame(() => {
        mutRaf = 0;
        syncSpot(false);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onViewportChange = () => syncSpot(false);
    window.addEventListener("resize", onViewportChange, { passive: true });
    window.addEventListener("scroll", onViewportChange, { passive: true });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (mutRaf) window.cancelAnimationFrame(mutRaf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      observer.disconnect();
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange);
    };
  }, [phase, step, currentStop, homeMode, syncCardSize]);

  // 桌面端键盘快捷键：左右切换、Esc 退出
  useEffect(() => {
    if (phase !== "tour") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        completeRef.current("home");
      } else if (e.key === "ArrowRight") {
        if (step < MAIN_TOUR_STOPS.length - 1) setStep((s) => s + 1);
        else goToAppsRef.current();
      } else if (e.key === "ArrowLeft" && step > 0) {
        setStep((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase, step]);

  const popoverPos = useMemo(
    () => computePopoverPosition(spot, cardSize.w, cardSize.h),
    [spot, cardSize.w, cardSize.h],
  );

  // Phase 1: 仅首次注册且兴趣不足 3 个时弹出轻量选方向浮窗
  if (phase === "topics") {
    return (
      <div className="hw-overlay hw-overlay-modal" role="dialog" aria-modal="true" aria-label="选择感兴趣的方向">
        <div className="hw-topics-modal">
          <div className="hw-modal-top">
            <span className="hw-kicker">
              <Sparkles size={13} /> 欢迎来到黑卡
            </span>
            <button
              type="button"
              className="hw-close-btn"
              onClick={() => onComplete("home")}
              aria-label="跳过引导"
            >
              跳过
            </button>
          </div>
          <h2>先挑 3 个感兴趣的方向</h2>
          <p className="hw-modal-desc">
            选完后将直接进入真实页面，用悬浮窗带你 30 秒逛完黑卡全部核心板块。
          </p>

          <div className="hw-topic-grid" role="group" aria-label="选择至少 3 个感兴趣的方向">
            {topicOptions.map((item, idx) => {
              const selected = interests.includes(item.tag);
              return (
                <button
                  key={item.tag}
                  type="button"
                  className={`hw-topic-card${selected ? " is-selected" : ""}`}
                  style={{
                    backgroundImage: `linear-gradient(180deg, rgba(11,12,14,0.18) 0%, rgba(11,12,14,0.88) 100%), url(${item.image})`,
                  }}
                  onClick={() => onToggleInterest(item.tag)}
                >
                  <span className="hw-topic-idx">{String(idx + 1).padStart(2, "0")}</span>
                  <span className="hw-topic-check" aria-hidden="true">
                    {selected ? <Check size={13} strokeWidth={2.8} /> : null}
                  </span>
                  <span className="hw-topic-copy">
                    <strong>{item.title}</strong>
                    <small>{item.description}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="hw-modal-foot">
            <span className="hw-topic-counter">
              已选 <b>{interests.length}</b> / 3 个方向
            </span>
            <button
              type="button"
              className="hw-btn-next"
              disabled={interests.length < 3}
              onClick={() => {
                setStep(0);
                setPhase("tour");
              }}
            >
              开始实景导览 <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hw-overlay hw-overlay-tour" role="dialog" aria-modal="true" aria-label="黑卡实景导览">
      {spot ? (
        <div
          className="hw-spotlight-ring"
          style={{
            top: `${spot.top}px`,
            left: `${spot.left}px`,
            width: `${spot.width}px`,
            height: `${spot.height}px`,
          }}
          aria-hidden="true"
        />
      ) : (
        <div className="hw-tour-scrim" aria-hidden="true" />
      )}

      <div
        ref={cardRef}
        className={`hw-coach-card${popoverPos ? " is-dynamic" : " is-bottom"}`}
        style={popoverPos ? { top: `${popoverPos.top}px` } : undefined}
      >
        {popoverPos && (
          <span
            className={`hw-coach-arrow${popoverPos.placement === "below" ? " is-up" : " is-down"}`}
            style={{ left: `${popoverPos.arrowLeft}px` }}
            aria-hidden="true"
          />
        )}

        <div className="hw-coach-head">
          <span className="hw-kicker">
            {currentStop.id === "flip" ? (
              <Layers size={12} />
            ) : currentStop.id === "discover" || currentStop.id === "ai" ? (
              <Sparkles size={12} />
            ) : currentStop.id === "series" ? (
              <FolderKanban size={12} />
            ) : (
              <Compass size={12} />
            )}
            {currentStop.kicker}
          </span>
          <button
            type="button"
            className="hw-icon-close"
            onClick={() => onComplete("home")}
            aria-label="关闭导览"
            title="跳过导览"
          >
            <X size={16} />
          </button>
        </div>

        <h3 className="hw-coach-title">{currentStop.title}</h3>
        <p className="hw-coach-desc">{currentStop.description}</p>

        {currentStop.id === "flip" && (
          <div className="hw-inline-switch" role="group" aria-label="切换首页样式">
            <button
              type="button"
              className={`hw-switch-pill${homeMode === "blackcard" ? " is-active" : ""}`}
              onClick={() => onSelectHomeMode("blackcard")}
            >
              <Layers size={14} /> 黑卡翻刊
            </button>
            <button
              type="button"
              className={`hw-switch-pill${homeMode === "waterfall" ? " is-active" : ""}`}
              onClick={() => onSelectHomeMode("waterfall")}
            >
              <LayoutGrid size={14} /> 瀑布流首页
            </button>
          </div>
        )}

        {currentStop.pills && currentStop.pills.length > 0 && (
          <div className="hw-coach-pills">
            {currentStop.pills.map((pill) => (
              <span key={pill}>{pill}</span>
            ))}
          </div>
        )}

        <div className="hw-coach-foot">
          <div className="hw-dots" role="tablist" aria-label="导览步骤切换">
            {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={idx === step}
                aria-label={`跳到第 ${idx + 1} 步`}
                className={`hw-dot${idx === step ? " is-current" : ""}${idx < step ? " is-done" : ""}`}
                onClick={() => {
                  if (idx < MAIN_TOUR_STOPS.length) setStep(idx);
                  else onGoToAppsTour();
                }}
              />
            ))}
          </div>
          <div className="hw-coach-btns">
            {step > 0 && (
              <button
                type="button"
                className="hw-btn-ghost"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <ArrowLeft size={14} /> 上一步
              </button>
            )}
            <button
              type="button"
              className="hw-btn-next"
              onClick={() => {
                if (step < MAIN_TOUR_STOPS.length - 1) {
                  setStep((s) => s + 1);
                } else {
                  onGoToAppsTour();
                }
              }}
            >
              {step === MAIN_TOUR_STOPS.length - 1 ? "去看应用中心" : "下一步"} <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ===== 应用中心页面（/apps?welcome_tour=apps）实景导览衔接浮窗 ===== */
export function WelcomeAppsTourOverlay({
  onBackToExplore,
  onFinish,
}: {
  onBackToExplore: () => void;
  onFinish: (destination: "home" | "benefits" | "apps") => void;
}) {
  const [subStep, setSubStep] = useState<"apps" | "gift">("apps");
  const [spot, setSpot] = useState<SpotlightRect | null>(null);
  const [cardSize, setCardSize] = useState<{ w: number; h: number }>({ w: 420, h: 230 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  const syncCardSize = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setCardSize((prev) =>
        Math.abs(prev.w - rect.width) > 2 || Math.abs(prev.h - rect.height) > 2
          ? { w: rect.width, h: rect.height }
          : prev,
      );
    }
  }, []);

  useEffect(() => {
    if (subStep !== "apps") {
      setSpot(null);
      return;
    }
    let cancelled = false;
    const sync = (allowScroll = false) => {
      if (cancelled) return;
      setSpot(
        measureSpotlight(
          ['[data-tour="apps-showcase"]', ".apc-spotlight-section", ".apps-grid-section"],
          "exact",
          allowScroll,
        ),
      );
      syncCardSize();
    };
    const raf = window.requestAnimationFrame(() => sync(true));
    const t1 = window.setTimeout(() => sync(true), 240);
    const t2 = window.setTimeout(() => sync(false), 680);
    const t3 = window.setTimeout(() => sync(false), 1200);

    let mutRaf = 0;
    const observer = new MutationObserver(() => {
      if (mutRaf) return;
      mutRaf = window.requestAnimationFrame(() => {
        mutRaf = 0;
        sync(false);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onViewport = () => sync(false);
    window.addEventListener("resize", onViewport, { passive: true });
    window.addEventListener("scroll", onViewport, { passive: true });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      if (mutRaf) window.cancelAnimationFrame(mutRaf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      observer.disconnect();
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onViewport);
    };
  }, [subStep, syncCardSize]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFinish("apps");
      else if (e.key === "ArrowRight" && subStep === "apps") setSubStep("gift");
      else if (e.key === "ArrowLeft") {
        if (subStep === "gift") setSubStep("apps");
        else onBackToExplore();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [subStep, onBackToExplore, onFinish]);

  const popoverPos = useMemo(
    () => (subStep === "apps" ? computePopoverPosition(spot, cardSize.w, cardSize.h) : null),
    [subStep, spot, cardSize.w, cardSize.h],
  );

  return (
    <div
      className={`hw-overlay${subStep === "gift" ? " hw-overlay-modal" : " hw-overlay-tour"}`}
      role="dialog"
      aria-modal="true"
      aria-label="应用中心实景导览"
    >
      {subStep === "apps" ? (
        spot ? (
          <div
            className="hw-spotlight-ring"
            style={{
              top: `${spot.top}px`,
              left: `${spot.left}px`,
              width: `${spot.width}px`,
              height: `${spot.height}px`,
            }}
            aria-hidden="true"
          />
        ) : (
          <div className="hw-tour-scrim" aria-hidden="true" />
        )
      ) : null}

      <div
        ref={cardRef}
        className={`hw-coach-card${subStep === "gift" ? " is-centered" : popoverPos ? " is-dynamic" : " is-bottom"}`}
        style={subStep === "apps" && popoverPos ? { top: `${popoverPos.top}px` } : undefined}
      >
        {subStep === "apps" && popoverPos && (
          <span
            className={`hw-coach-arrow${popoverPos.placement === "below" ? " is-up" : " is-down"}`}
            style={{ left: `${popoverPos.arrowLeft}px` }}
            aria-hidden="true"
          />
        )}

        <div className="hw-coach-head">
          <span className="hw-kicker">
            {subStep === "apps" ? <Grid2x2 size={12} /> : <Gift size={12} />}
            {subStep === "apps" ? "06 / 07 · 黑卡应用中心" : "07 / 07 · 新人见面礼"}
          </span>
          <button
            type="button"
            className="hw-icon-close"
            onClick={() => onFinish("apps")}
            aria-label="关闭导览"
            title="退出导览"
          >
            <X size={16} />
          </button>
        </div>

        {subStep === "apps" ? (
          <>
            <h3 className="hw-coach-title">独立应用、AI Agent 与开源工具精选</h3>
            <p className="hw-coach-desc">
              眼前就是真实的应用中心，支持 Web 在线体验、托管直装与应用黑卡币抵扣；平时在首页点左上角「黑卡」品牌栏即可随时切入。
            </p>
            <div className="hw-coach-pills">
              <span>独立应用与 Agent</span>
              <span>开源精选</span>
              <span>应用黑卡币抵扣</span>
            </div>
            <div className="hw-coach-foot">
              <div className="hw-dots" role="tablist" aria-label="导览步骤切换">
                {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={idx === 5}
                    aria-label={`跳到第 ${idx + 1} 步`}
                    className={`hw-dot${idx === 5 ? " is-current" : ""}${idx < 5 ? " is-done" : ""}`}
                    onClick={() => {
                      if (idx < 5) window.location.assign(`/?welcome_step=${idx}`);
                      else if (idx === 6) setSubStep("gift");
                    }}
                  />
                ))}
              </div>
              <div className="hw-coach-btns">
                <button type="button" className="hw-btn-ghost" onClick={onBackToExplore}>
                  <ArrowLeft size={14} /> 上一步
                </button>
                <button type="button" className="hw-btn-next" onClick={() => setSubStep("gift")}>
                  下一步 <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <h3 className="hw-coach-title">别忘了去福利中心领 7 天 Pro 会员</h3>
            <p className="hw-coach-desc">
              新账号可在福利中心手动随时激活 7 天 Pro 体验；每周签到领 200 应用黑卡币，邀请好友注册双方同享奖励。
            </p>
            <div className="hw-gift-compact">
              <div className="hw-gift-banner">
                <Crown size={18} />
                <div>
                  <strong>免费领取 7 天 Pro 会员</strong>
                  <small>手动随时激活 · 每周签到再领 200 应用黑卡币</small>
                </div>
              </div>
              <div className="hw-gift-actions">
                <button
                  type="button"
                  className="hw-cta-primary"
                  onClick={() => onFinish("benefits")}
                >
                  <Gift size={15} /> 去福利中心领取
                </button>
                <button
                  type="button"
                  className="hw-cta-secondary"
                  onClick={() => onFinish("home")}
                >
                  返回首页使用
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
