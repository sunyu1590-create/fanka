"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Crown,
  Gift,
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

export type WelcomeTourTab = "today" | "discover" | "exploration-center";
export type WelcomeDestination = "home" | "benefits" | "explore" | "ai" | "apps";

type Props = {
  isReplay?: boolean;
  homeMode: "waterfall" | "blackcard";
  interests: string[];
  topicOptions: readonly OnboardingTopicOption[];
  onSelectHomeMode: (mode: "waterfall" | "blackcard") => void;
  onToggleInterest: (tag: string) => void;
  onNavigateStep: (tab: WelcomeTourTab) => void;
  onComplete: (destination?: WelcomeDestination) => void;
};

type SpotlightRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

type TourStop = {
  id: string;
  tab: WelcomeTourTab;
  kicker: string;
  title: string;
  description: string;
  selectors: string[];
  pills?: string[];
  isGift?: boolean;
};

const TOUR_STOPS: readonly TourStop[] = [
  {
    id: "flip",
    tab: "today",
    kicker: "01 / 04 · 黑卡翻刊主页",
    title: "每天 5 张精选黑卡，翻完也能自由逛",
    description:
      "眼前就是真实的黑卡主页。每天优先为你翻开 5 张精选内容；点下方按钮可实时切换「黑卡翻刊」或「瀑布流」主页样式。",
    selectors: [
      ".editorial-home .card-stage",
      ".editorial-home .deck-stack",
      ".editorial-home .waterfall-grid",
      ".editorial-home",
    ],
  },
  {
    id: "discover",
    tab: "discover",
    kicker: "02 / 04 · 精选信息流",
    title: "真实卡片流、AI 专区与应用中心都在这里",
    description:
      "已直接切入真实「精选」流。上方频道栏可一键切到 AI 专区、合集与商城；点左上角「黑卡」品牌栏（或桌面顶栏）还能直达应用中心。",
    selectors: [
      ".discover-channel-tabs",
      ".dtb-nav",
      ".app-discover .discover-feed",
      ".app-discover",
    ],
    pills: ["精选图文与视频", "AI 专区", "合集与商城", "应用中心入口"],
  },
  {
    id: "explore",
    tab: "exploration-center",
    kicker: "03 / 04 · 探索中心",
    title: "探索日历、每日任务与福利中心入口",
    description:
      "这里汇总你的探索足迹：查看连续翻卡日历、每日任务与月度回望，也能从顶部直接进入「福利中心」领取黑卡币与会员权益。",
    selectors: [
      ".ec-hero",
      ".ec-page",
      ".exploration-center",
      ".app-views",
    ],
    pills: ["探索日历", "每日任务", "月度回望", "福利中心"],
  },
  {
    id: "gift",
    tab: "today",
    kicker: "04 / 04 · 新人见面礼",
    title: "别忘了去福利中心领 7 天 Pro 会员",
    description:
      "新账号可在福利中心手动随时激活 7 天 Pro 体验；每周签到领 200 应用黑卡币，邀请好友注册双方同享奖励。",
    selectors: [],
    isGift: true,
  },
];

function measureTarget(selectors: string[]): SpotlightRect | null {
  if (typeof window === "undefined" || selectors.length === 0) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  for (const selector of selectors) {
    const el = document.querySelector(selector) as HTMLElement | null;
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 20) continue;
    if (rect.bottom < 0 || rect.top > vh) continue;
    const pad = 6;
    const top = Math.max(8, rect.top - pad);
    const left = Math.max(8, rect.left - pad);
    const maxW = vw - left - 8;
    const maxH = Math.min(vh * 0.48, vh - top - 16);
    return {
      top,
      left,
      width: Math.min(rect.width + pad * 2, maxW),
      height: Math.max(36, Math.min(rect.height + pad * 2, maxH)),
    };
  }
  return null;
}

export default function WelcomeOnboarding({
  isReplay = false,
  homeMode,
  interests,
  topicOptions,
  onSelectHomeMode,
  onToggleInterest,
  onNavigateStep,
  onComplete,
}: Props) {
  const needsTopicsInitially = !isReplay && interests.length < 3;
  const [phase, setPhase] = useState<"topics" | "tour">(
    needsTopicsInitially ? "topics" : "tour",
  );
  const [step, setStep] = useState(0);
  const [spot, setSpot] = useState<SpotlightRect | null>(null);

  const currentStop = TOUR_STOPS[step] ?? TOUR_STOPS[0];
  const navigateRef = useRef(onNavigateStep);
  navigateRef.current = onNavigateStep;

  // 切换到对应真实页面并测量高亮区域
  useEffect(() => {
    if (phase !== "tour") return;
    navigateRef.current(currentStop.tab);

    let cancelled = false;
    const syncSpot = () => {
      if (cancelled) return;
      setSpot(measureTarget(currentStop.selectors));
    };

    const raf = window.requestAnimationFrame(syncSpot);
    const t1 = window.setTimeout(syncSpot, 140);
    const t2 = window.setTimeout(syncSpot, 360);

    window.addEventListener("resize", syncSpot, { passive: true });
    window.addEventListener("scroll", syncSpot, { passive: true });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", syncSpot);
      window.removeEventListener("scroll", syncSpot);
    };
  }, [phase, step, currentStop, homeMode]);

  const placeAtTop = useMemo(() => {
    if (!spot || typeof window === "undefined") return false;
    return spot.top > window.innerHeight * 0.56;
  }, [spot]);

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
            选完后将直接进入真实页面，用悬浮窗带你 30 秒认识黑卡核心玩法。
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

  // Phase 2: 实景聚光灯 + 悬浮窗导览
  return (
    <div
      className={`hw-overlay${currentStop.isGift ? " hw-overlay-modal" : " hw-overlay-tour"}`}
      role="dialog"
      aria-modal="true"
      aria-label="黑卡实景导览"
    >
      {/* 聚光灯高亮框（非礼物收尾页时展示） */}
      {!currentStop.isGift && spot ? (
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
      ) : !currentStop.isGift ? (
        <div className="hw-tour-scrim" aria-hidden="true" />
      ) : null}

      {/* 悬浮窗卡片 */}
      <div
        className={`hw-coach-card${currentStop.isGift ? " is-centered" : placeAtTop ? " is-top" : " is-bottom"}`}
      >
        <div className="hw-coach-head">
          <span className="hw-kicker">
            {currentStop.id === "flip" ? (
              <Layers size={12} />
            ) : currentStop.id === "discover" ? (
              <Sparkles size={12} />
            ) : currentStop.id === "explore" ? (
              <Compass size={12} />
            ) : (
              <Gift size={12} />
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

        {/* Stop 1：直接实时切换真实主页样式 */}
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

        {/* Stop 2 & 3：轻量功能标签 */}
        {currentStop.pills && currentStop.pills.length > 0 && (
          <div className="hw-coach-pills">
            {currentStop.pills.map((pill) => (
              <span key={pill}>{pill}</span>
            ))}
          </div>
        )}

        {/* Stop 4：新人礼高亮卡与直达入口 */}
        {currentStop.isGift ? (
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
                onClick={() => onComplete("benefits")}
              >
                <Gift size={15} /> 去福利中心领取
              </button>
              <button
                type="button"
                className="hw-cta-secondary"
                onClick={() => onComplete("home")}
              >
                直接开始使用
              </button>
            </div>
          </div>
        ) : (
          <div className="hw-coach-foot">
            <div className="hw-dots" aria-hidden="true">
              {TOUR_STOPS.map((item, idx) => (
                <span
                  key={item.id}
                  className={`hw-dot${idx === step ? " is-current" : ""}${idx < step ? " is-done" : ""}`}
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
                onClick={() => setStep((s) => Math.min(TOUR_STOPS.length - 1, s + 1))}
              >
                下一步 <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
