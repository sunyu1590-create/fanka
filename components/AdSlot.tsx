"use client";

import { CSSProperties, useEffect, useRef, useState } from "react";
import { Megaphone, X } from "lucide-react";
import { adClickUrl, closeAd, isAdClosed, serveAd, trackAdEvent, type ServedAd } from "@/lib/ads-client";

type Variant = "banner" | "native-card" | "badge" | "line";

type Props = {
  slot: string;
  surface: "web" | "app";
  variant: Variant;
  className?: string;
  /** 无填充时是否渲染 null（默认 true）；AD-01 例外由服务端 fallback 公告填充 */
  collapseWhenEmpty?: boolean;
};

const MIN_HEIGHT: Record<Variant, number> = {
  banner: 72,
  "native-card": 120,
  badge: 32,
  line: 28,
};

/**
 * 统一广告位组件（P5）：
 * - 请求带 AbortController，组件卸载即取消
 * - 骨架高度与最终高度一致（按 variant 固定 min-height），避免布局跳动
 * - 无填充渲染 null（不占位）
 * - 曝光：IntersectionObserver 达 50% 可见且持续 1 秒才上报，只报一次
 * - 点击：走 /api/v1/ads/click 中转新窗口打开，同时上报 click
 * - 关闭：localStorage ad-closed:<creativeId> 24h 生效
 * - 商业广告必须有「广告」标识，字号 ≥ 正文 80%，不与背景同色
 */
export default function AdSlot({ slot, surface, variant, className, collapseWhenEmpty = true }: Props) {
  const [ad, setAd] = useState<ServedAd | null>(null);
  const [loaded, setLoaded] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const impressionSent = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void serveAd(slot, surface, controller.signal).then((served) => {
      if (controller.signal.aborted) return;
      // 关闭状态命中：不展示该素材
      if (served?.creativeId && isAdClosed(served.creativeId)) {
        setAd(null);
      } else {
        setAd(served);
      }
      setLoaded(true);
    });
    return () => controller.abort();
  }, [slot, surface]);

  // 曝光上报：50% 可见持续 1 秒，只报一次
  useEffect(() => {
    const node = rootRef.current;
    if (!node || !ad || ad.fallback || !ad.placementId || impressionSent.current) return;
    let visibleSince = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.intersectionRatio >= 0.5) {
            if (!visibleSince) {
              visibleSince = Date.now();
              setTimeout(() => {
                if (visibleSince && Date.now() - visibleSince >= 1000 && !impressionSent.current) {
                  impressionSent.current = true;
                  void trackAdEvent({ placementId: ad.placementId!, creativeId: ad.creativeId!, slot, kind: "impression", surface });
                }
              }, 1000);
            }
          } else {
            visibleSince = 0;
          }
        }
      },
      { threshold: [0.5] }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ad, slot, surface]);

  if (!loaded) {
    // 骨架：固定 min-height，加载完成后高度一致，不跳动
    return <div ref={rootRef} className={`ad-slot ad-slot--${variant} is-loading${className ? ` ${className}` : ""}`} style={{ minHeight: MIN_HEIGHT[variant] } as CSSProperties} aria-hidden="true" />;
  }
  if (!ad) {
    return collapseWhenEmpty ? null : <div ref={rootRef} className={`ad-slot ad-slot--${variant}${className ? ` ${className}` : ""}`} style={{ minHeight: 0 }} aria-hidden="true" />;
  }

  const isCommercial = !ad.fallback;
  const label = isCommercial ? "广告" : "黑卡 · 推荐";

  const handleClick = () => {
    if (isCommercial && ad.placementId) {
      void trackAdEvent({ placementId: ad.placementId, creativeId: ad.creativeId!, slot, kind: "click", surface });
      window.open(adClickUrl(ad.placementId, surface), "_blank", "noopener,noreferrer");
    } else if (ad.landingUrl) {
      window.open(ad.landingUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handleClose = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (ad.creativeId) {
      closeAd(ad.creativeId);
      if (isCommercial && ad.placementId) {
        void trackAdEvent({ placementId: ad.placementId, creativeId: ad.creativeId, slot, kind: "close", surface });
      }
    }
    setAd(null);
  };

  return (
    <div ref={rootRef} className={`ad-slot ad-slot--${variant}${className ? ` ${className}` : ""}`} style={{ minHeight: MIN_HEIGHT[variant] } as CSSProperties}>
      <button type="button" className="ad-slot__body" onClick={handleClick} aria-label={`${label}：${ad.title}`}>
        {ad.image && variant !== "badge" && variant !== "line" ? (
          <img src={ad.image} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.remove(); }} />
        ) : null}
        <span className="ad-slot__copy">
          <small className="ad-slot__label"><Megaphone size={12} aria-hidden="true" /> {label}</small>
          <strong>{ad.title}</strong>
          {ad.body && variant !== "badge" && variant !== "line" ? <span className="ad-slot__desc">{ad.body}</span> : null}
        </span>
      </button>
      {isCommercial && ad.creativeId ? (
        <button type="button" className="ad-slot__close" aria-label="关闭此广告，24 小时内不再显示" onClick={handleClose}>
          <X size={13} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
