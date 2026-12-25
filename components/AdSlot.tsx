"use client";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { Megaphone, MoreHorizontal, X } from "lucide-react";
import { adClickUrl, closeAd, hideAd, isAdClosed, reportAd, serveAd, trackAdEvent, type ServedAd } from "@/lib/ads-client";

/**
 * 统一广告位组件（L2）：
 * - 八种形态：banner / native-card / badge / line / sidebar / native-comment / product-card / sponsored
 * - 请求带 AbortController，卸载即取消；骨架 min-height 与最终高度一致，无布局跳动
 * - 无填充（含会员策略过滤、全局总开关关闭、素材失败）一律渲染 null，不占位不留白
 * - 曝光：50% 可见并持续 1 秒上报一次；点击走服务端中转并记录
 * - 三点操作菜单（黑卡玻璃材质）：不感兴趣 / 隐藏此广告 / 举报广告（二级选择原因）/ 关于此广告
 * - 商业广告必须展示「广告」或「赞助」标识，字号不小于正文 80%
 */

type Variant =
  | "banner"
  | "native-card"
  | "badge"
  | "line"
  | "sidebar"
  | "native-comment"
  | "product-card"
  | "sponsored"
  | "app-card"
  | "recommend-card"
  | "stream-card";

type Props = {
  slot: string;
  surface: "web" | "app";
  variant: Variant;
  className?: string;
  /** 无填充时是否渲染 null（默认 true） */
  collapseWhenEmpty?: boolean;
};

const MIN_HEIGHT: Record<Variant, number> = {
  banner: 72,
  "native-card": 120,
  badge: 32,
  line: 28,
  sidebar: 260,
  "native-comment": 96,
  "product-card": 96,
  sponsored: 120,
  "app-card": 68,
  "recommend-card": 76,
  "stream-card": 140,
};

const REPORT_REASONS = ["虚假宣传", "诱导点击", "低俗内容", "违法违禁", "侵犯隐私", "其他"];

export default function AdSlot({ slot, surface, variant, className, collapseWhenEmpty = true }: Props) {
  const [ad, setAd] = useState<ServedAd | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSending, setReportSending] = useState(false);
  const [reportDone, setReportDone] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const impressionSent = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void serveAd(slot, surface, controller.signal).then((served) => {
      if (controller.signal.aborted) return;
      if (served?.creativeId && isAdClosed(served.creativeId)) setAd(null);
      else setAd(served);
      setLoaded(true);
    });
    return () => controller.abort();
  }, [slot, surface]);

  // 曝光：50% 可见且持续 1 秒，只报一次；后台预览与公告回退不计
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
              window.setTimeout(() => {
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

  // 菜单外点与 Esc 关闭
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setReportOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setReportOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (!loaded) {
    return (
      <div
        ref={rootRef}
        className={`ad-slot ad-slot--${variant} is-loading${className ? ` ${className}` : ""}`}
        style={{ minHeight: MIN_HEIGHT[variant] } as CSSProperties}
        aria-hidden="true"
      />
    );
  }
  if (!ad) {
    return collapseWhenEmpty
      ? null
      : <div ref={rootRef} className={`ad-slot ad-slot--${variant}${className ? ` ${className}` : ""}`} style={{ minHeight: 0 }} aria-hidden="true" />;
  }

  const isCommercial = !ad.fallback;
  const label = !isCommercial ? "黑卡 · 推荐" : "推广";

  const openLanding = () => {
    if (isCommercial && ad.placementId) {
      void trackAdEvent({ placementId: ad.placementId, creativeId: ad.creativeId!, slot, kind: "click", surface });
      window.open(adClickUrl(ad.placementId, surface), "_blank", "noopener,noreferrer");
    } else if (ad.landingUrl) {
      window.open(ad.landingUrl, "_blank", "noopener,noreferrer");
    }
  };

  const dismiss = () => {
    if (ad.creativeId) {
      closeAd(ad.creativeId);
      if (isCommercial && ad.placementId) {
        void trackAdEvent({ placementId: ad.placementId, creativeId: ad.creativeId, slot, kind: "close", surface });
      }
    }
    setAd(null);
    setMenuOpen(false);
  };

  const notInterested = () => {
    if (ad.creativeId) void hideAd(ad, "hide");
    if (isCommercial && ad.placementId) {
      void trackAdEvent({ placementId: ad.placementId, creativeId: ad.creativeId!, slot, kind: "close", surface });
    }
    setAd(null);
    setMenuOpen(false);
  };

  const submitReport = async (reason: string) => {
    setReportSending(true);
    const ok = await reportAd(ad, reason);
    setReportSending(false);
    setReportDone(ok);
    if (ok) {
      window.setTimeout(() => {
        setMenuOpen(false);
        setReportOpen(false);
      }, 900);
    }
  };

  const thumb =
    ad.image && variant !== "badge" && variant !== "line" ? (
      <img src={ad.image} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.remove(); }} />
    ) : null;

  const labelNode = (
    <small className="ad-slot__label">
      <Megaphone size={12} aria-hidden="true" /> {label}
    </small>
  );

  const menu = isCommercial ? (
    <div className="ad-slot__actions" ref={menuRef}>
      <button
        type="button"
        className="ad-slot__more"
        aria-label="广告操作"
        aria-expanded={menuOpen}
        onClick={(event) => {
          event.stopPropagation();
          setMenuOpen((v) => !v);
          setReportOpen(false);
        }}
      >
        <MoreHorizontal size={14} aria-hidden="true" />
      </button>
      {menuOpen ? (
        <div className="ad-slot__menu heika-glass-strong" role="menu" onClick={(event) => event.stopPropagation()}>
          {reportDone ? (
            <p className="ad-slot__menu-note">举报已提交，我们会尽快处理。</p>
          ) : reportOpen ? (
            <>
              <p className="ad-slot__menu-title">举报原因</p>
              {REPORT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  role="menuitem"
                  className="ad-slot__menu-item"
                  disabled={reportSending}
                  onClick={() => void submitReport(reason)}
                >
                  {reason}
                </button>
              ))}
              <button type="button" role="menuitem" className="ad-slot__menu-item is-muted" onClick={() => setReportOpen(false)}>
                返回
              </button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" className="ad-slot__menu-item" onClick={notInterested}>不感兴趣</button>
              <button type="button" role="menuitem" className="ad-slot__menu-item" onClick={dismiss}>隐藏此广告</button>
              <button type="button" role="menuitem" className="ad-slot__menu-item" onClick={() => setReportOpen(true)}>举报广告</button>
              <p className="ad-slot__menu-note">广告位 {slot} · 商业推广内容由广告主提供</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  ) : null;

  if (variant === "sidebar") {
    return (
      <div ref={rootRef} className={`ad-slot ad-slot--sidebar${className ? ` ${className}` : ""}`}>
        <button type="button" className="ad-slot__poster" onClick={openLanding} aria-label={`${label}：${ad.title}`}>
          {ad.image ? <img src={ad.image} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.remove(); }} /> : null}
          <span className="ad-slot__copy">
            {labelNode}
            <strong>{ad.title}</strong>
            {ad.body ? <span className="ad-slot__desc">{ad.body}</span> : null}
          </span>
        </button>
        {menu}
      </div>
    );
  }

  if (variant === "native-comment") {
    return (
      <div ref={rootRef} className={`ad-slot ad-slot--native-comment${className ? ` ${className}` : ""}`}>
        <div className="ad-slot__avatar" aria-hidden="true">
          <Megaphone size={14} />
        </div>
        <div className="ad-slot__comment">
          <div className="ad-slot__comment-head">
            {labelNode}
            <strong>{ad.title}</strong>
          </div>
          {ad.body ? <p className="ad-slot__desc">{ad.body}</p> : null}
          {ad.image ? (
            <img className="ad-slot__comment-image" src={ad.image} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.remove(); }} />
          ) : null}
          <button type="button" className="ad-slot__cta" onClick={openLanding}>了解更多</button>
        </div>
        {menu}
      </div>
    );
  }

  if (variant === "product-card") {
    return (
      <div ref={rootRef} className={`ad-slot ad-slot--product-card${className ? ` ${className}` : ""}`}>
        <button type="button" className="ad-slot__body" onClick={openLanding} aria-label={`${label}：${ad.title}`}>
          {thumb}
          <span className="ad-slot__copy">
            {labelNode}
            <strong>{ad.title}</strong>
            {ad.body ? <span className="ad-slot__desc">{ad.body}</span> : null}
          </span>
        </button>
        <button type="button" className="ad-slot__cta ad-slot__cta--inline" onClick={openLanding}>查看详情</button>
        {menu}
      </div>
    );
  }

  if (variant === "app-card") {
    const meta = ad.extraMeta || {};
    const iconSrc = meta.iconUrl || ad.image;
    const tagline = meta.tagline || ad.body || "";
    const cat = meta.categoryName || "精选";
    const cta = meta.ctaLabel || "获取";
    return (
      <div ref={rootRef} className={`ad-slot ad-slot--app-card${className ? ` ${className}` : ""}`}>
        <button type="button" className="ad-slot__app-row" onClick={openLanding} aria-label={`${label}：${ad.title}`}>
          <span className="ad-slot__app-icon">
            {iconSrc ? <img src={iconSrc} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.remove(); }} /> : ad.title.slice(0, 1)}
          </span>
          <span className="ad-slot__app-copy">
            <span className="ad-slot__app-title-line">
              <strong>{ad.title}</strong>
              <i className="ad-slot__promo-tag">{label}</i>
            </span>
            {tagline ? <small>{tagline}</small> : null}
            <span className="ad-slot__app-meta">
              {cat}
              {meta.ratingDisplay ? ` · ★ ${meta.ratingDisplay}` : ""}
              {meta.downloadsDisplay ? ` · ${meta.downloadsDisplay}` : ""}
            </span>
          </span>
          <span className="ad-slot__app-cta">{cta}</span>
        </button>
        {menu}
      </div>
    );
  }

  if (variant === "recommend-card") {
    return (
      <div ref={rootRef} className={`ad-slot ad-slot--recommend-card drp-card${className ? ` ${className}` : ""}`}>
        <button type="button" className="ad-slot__rec-row" onClick={openLanding} aria-label={`${label}：${ad.title}`}>
          <span className="drp-card-cover ad-slot__rec-cover">
            {ad.image ? <img src={ad.image} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.remove(); }} /> : <span className="drp-no-cover" />}
          </span>
          <span className="drp-card-body ad-slot__rec-body">
            <span className="drp-card-title">
              {ad.title}
            </span>
            <span className="drp-card-reason">
              <i className="ad-slot__promo-tag">{label}</i>
              {ad.body ? ` ${ad.body}` : ""}
            </span>
          </span>
        </button>
        {menu}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`ad-slot ad-slot--${variant}${className ? ` ${className}` : ""}`} style={{ minHeight: MIN_HEIGHT[variant] } as CSSProperties}>
      <button type="button" className="ad-slot__body" onClick={openLanding} aria-label={`${label}：${ad.title}`}>
        {thumb}
        <span className="ad-slot__copy">
          {labelNode}
          <strong>{ad.title}</strong>
          {ad.body && variant !== "badge" && variant !== "line" ? <span className="ad-slot__desc">{ad.body}</span> : null}
        </span>
      </button>
      {menu}
      {isCommercial && ad.creativeId ? (
        <button
          type="button"
          className="ad-slot__close"
          aria-label="关闭此广告，24 小时内不再显示"
          onClick={(event) => {
            event.stopPropagation();
            dismiss();
          }}
        >
          <X size={13} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
