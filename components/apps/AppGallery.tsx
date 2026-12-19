"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AppImage } from "./AppImage";
import { IpChevronLeft, IpChevronRight, IpClose, IpLayers, IpPreviewOpen, IpSparkles } from "./IconParkIcons";

export type GallerySlide = {
  id: string;
  src?: string | null;
  videoUrl?: string | null;
  isDirectVideo?: boolean;
  caption: string;
  theme: "overview" | "workflow" | "sync";
};

function buildDefaultSlides(appName: string, tagline?: string, features?: string[]): GallerySlide[] {
  const f1 = features?.[0] || "本地优先检索与离线可用";
  const f2 = features?.[1] || "多端加密同步与极速响应";
  return [
    { id: "default-overview", caption: `${appName || "应用"} · 界面总览`, theme: "overview" },
    { id: "default-workflow", caption: f1, theme: "workflow" },
    { id: "default-sync", caption: tagline || f2, theme: "sync" },
  ];
}

function DefaultArtboardSlide({
  slide,
  appName,
  compact = false,
}: {
  slide: GallerySlide;
  appName: string;
  compact?: boolean;
}) {
  const pad = compact ? 10 : 18;
  return (
    <div
      className={`apps-gallery-artboard theme-${slide.theme}`}
      style={{ padding: pad }}
      aria-label={slide.caption}
    >
      <div className="apps-gallery-artboard-top">
        <span className="apps-gallery-dot-row" aria-hidden="true">
          <i /><i /><i />
        </span>
        <span className="apps-gallery-artboard-tag">
          {slide.theme === "overview" ? "界面总览" : slide.theme === "workflow" ? "核心功能" : "多端协同"}
        </span>
      </div>

      {slide.theme === "overview" && (
        <div className="apps-artboard-wireframe">
          <div className="apps-wire-sidebar">
            <span style={{ width: "70%" }} />
            <span style={{ width: "52%" }} />
            <span style={{ width: "64%" }} />
          </div>
          <div className="apps-wire-canvas">
            <strong style={{ fontSize: compact ? 12 : 14.5, fontWeight: 600, color: "var(--apps-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {appName}
            </strong>
            <div className="apps-wire-cards">
              <div className="apps-wire-card" />
              <div className="apps-wire-card accent" />
            </div>
          </div>
        </div>
      )}

      {slide.theme === "workflow" && (
        <div className="apps-artboard-workflow">
          <div className="apps-wire-cmd">
            <IpSparkles size={12} color="var(--apps-gold)" />
            <span style={{ fontSize: compact ? 11 : 12.5, color: "var(--apps-ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {slide.caption}
            </span>
          </div>
          <div className="apps-wire-bars">
            <span style={{ width: "86%" }} />
            <span style={{ width: "68%" }} />
          </div>
        </div>
      )}

      {slide.theme === "sync" && (
        <div className="apps-artboard-sync">
          <div className="apps-wire-device desktop">
            {!compact && <IpLayers size={13} color="var(--apps-ink-2)" />}
            <span style={{ whiteSpace: "nowrap" }}>桌面</span>
          </div>
          <span className="apps-wire-link-line" />
          <div className="apps-wire-device mobile">
            <span style={{ whiteSpace: "nowrap" }}>移动</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppGallery({
  appName,
  tagline,
  coverUrl,
  screenshots,
  features,
  videoUrl,
}: {
  appName: string;
  tagline?: string;
  coverUrl?: string | null;
  screenshots?: string[];
  features?: string[];
  videoUrl?: string | null;
}) {
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [portrait, setPortrait] = useState<Record<string, boolean>>({});
  const [activeIdx, setActiveIdx] = useState(0);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const touchStartX = useRef<number | null>(null);

  const cleanVideoUrl = useMemo(() => (videoUrl && /^https?:\/\//i.test(videoUrl.trim()) ? videoUrl.trim() : null), [videoUrl]);

  const slides = useMemo<GallerySlide[]>(() => {
    const urls = [coverUrl, ...(screenshots || [])]
      .filter((u): u is string => Boolean(u && u.trim()))
      .filter((u, idx, arr) => arr.indexOf(u) === idx);
    const videoSlide: GallerySlide[] = cleanVideoUrl
      ? [{
          id: "video-0",
          src: coverUrl || urls[0] || null,
          videoUrl: cleanVideoUrl,
          isDirectVideo: /\.(mp4|webm|m4v)(\?|$)/i.test(cleanVideoUrl),
          caption: `${appName} 演示视频`,
          theme: "overview",
        }]
      : [];
    const defaults = buildDefaultSlides(appName, tagline, features);
    const imgSlides = urls.length
      ? urls.map((src, i) => ({
          id: `img-${i}`,
          src,
          caption: `${appName} 预览 ${i + 1}`,
          theme: i % 3 === 0 ? "overview" : i % 3 === 1 ? "workflow" : "sync",
        }) as GallerySlide)
      : (videoSlide.length ? [] : defaults);
    return [...videoSlide, ...imgSlides];
  }, [appName, tagline, coverUrl, screenshots, features, cleanVideoUrl]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIdx(null);
      else if (e.key === "ArrowLeft") setLightboxIdx((i) => (i === null ? null : (i - 1 + slides.length) % slides.length));
      else if (e.key === "ArrowRight") setLightboxIdx((i) => (i === null ? null : (i + 1) % slides.length));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIdx, slides.length]);

  const scrollToSlide = (idx: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    setActiveIdx(clamped);
    const el = trackRef.current?.children[clamped] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  };

  const handleTrackScroll = () => {
    const el = trackRef.current;
    if (!el || !el.children.length) return;
    let closestIdx = 0;
    let minDiff = Infinity;
    const scrollLeft = el.scrollLeft;
    for (let i = 0; i < el.children.length; i += 1) {
      const child = el.children[i] as HTMLElement;
      const diff = Math.abs(child.offsetLeft - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    if (closestIdx !== activeIdx) setActiveIdx(closestIdx);
  };

  return (
    <div className="apps-gallery-wrap">
      <div
        ref={trackRef}
        className="apps-gallery-track"
        tabIndex={0}
        role="region"
        aria-label={`${appName} 应用截图画廊`}
        onScroll={handleTrackScroll}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" && activeIdx > 0) {
            e.preventDefault();
            scrollToSlide(activeIdx - 1);
          } else if (e.key === "ArrowRight" && activeIdx < slides.length - 1) {
            e.preventDefault();
            scrollToSlide(activeIdx + 1);
          }
        }}
      >
        {slides.map((slide, idx) => {
          if (slide.videoUrl) {
            return (
              <div
                key={slide.id}
                className="apps-gallery-slide is-video"
                aria-label={slide.caption}
              >
                {slide.isDirectVideo && videoPlaying ? (
                  <video
                    src={slide.videoUrl}
                    poster={slide.src || undefined}
                    controls
                    autoPlay
                    playsInline
                    preload="metadata"
                    className="apps-gallery-video"
                  />
                ) : (
                  <div
                    className="apps-gallery-video-poster"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (slide.isDirectVideo) setVideoPlaying(true);
                      else window.open(slide.videoUrl!, "_blank", "noopener,noreferrer");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (slide.isDirectVideo) setVideoPlaying(true);
                        else window.open(slide.videoUrl!, "_blank", "noopener,noreferrer");
                      }
                    }}
                  >
                    {slide.src ? (
                      <AppImage
                        src={slide.src}
                        alt={slide.caption}
                        className="apps-gallery-img"
                        fallbackSize={26}
                        artboardTitle={appName}
                      />
                    ) : (
                      <DefaultArtboardSlide slide={slide} appName={appName} />
                    )}
                    <span className="apps-gallery-play-badge" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.8-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
                      </svg>
                    </span>
                    <span className="apps-gallery-video-tag">
                      {slide.isDirectVideo ? "演示" : "视频"}
                    </span>
                  </div>
                )}
                <span className="apps-gallery-zoom-hint">
                  <IpPreviewOpen size={12} /> {idx + 1} / {slides.length}
                </span>
              </div>
            );
          }
          const showImg = Boolean(slide.src && !brokenIds[slide.id]);
          return (
            <div
              key={slide.id}
              className={`apps-gallery-slide${portrait[slide.id] ? " is-portrait" : ""}`}
              onClick={showImg ? undefined : () => setLightboxIdx(idx)}
              aria-label={`放大查看 ${slide.caption}`}
            >
              {showImg ? (
                <AppImage
                  src={slide.src!}
                  alt={slide.caption}
                  className="apps-gallery-img"
                  fallbackSize={26}
                  artboardTitle={appName}
                  viewerGroup={`app-gallery-${appName}`}
                />
              ) : (
                <DefaultArtboardSlide slide={slide} appName={appName} />
              )}
              <span className="apps-gallery-zoom-hint">
                <IpPreviewOpen size={12} /> {idx + 1} / {slides.length}
              </span>
            </div>
          );
        })}
      </div>

      <div className="apps-gallery-footer">
        <div className="apps-gallery-thumbs" role="tablist" aria-label="图片定位">
          {slides.map((s, idx) => {
            const hasThumbImg = Boolean(s.src && !brokenIds[s.id]);
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={activeIdx === idx}
                aria-label={`切换到第 ${idx + 1} 张`}
                className={`apps-gallery-thumb-pill${activeIdx === idx ? " active" : ""}`}
                onClick={() => scrollToSlide(idx)}
                style={hasThumbImg ? { padding: 0, overflow: "hidden", width: 36, height: 22 } : undefined}
              >
                {hasThumbImg ? (
                  <AppImage src={s.src!} alt="" fallbackSize={10} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                ) : (
                  idx + 1
                )}
              </button>
            );
          })}
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className="apps-icon-btn"
            style={{ width: 26, height: 26 }}
            disabled={activeIdx <= 0}
            onClick={() => scrollToSlide(activeIdx - 1)}
            aria-label="上一张预览"
          >
            <IpChevronLeft size={12} />
          </button>
          <span style={{ fontSize: 11.5, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }} aria-live="polite">
            {activeIdx + 1} / {slides.length}
          </span>
          <button
            type="button"
            className="apps-icon-btn"
            style={{ width: 26, height: 26 }}
            disabled={activeIdx >= slides.length - 1}
            onClick={() => scrollToSlide(activeIdx + 1)}
            aria-label="下一张预览"
          >
            <IpChevronRight size={12} />
          </button>
        </div>
      </div>

      {lightboxIdx !== null && slides[lightboxIdx] && (
        <div
          className="apps-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="全屏看图"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            className="apps-lightbox-box"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => { touchStartX.current = e.touches[0]?.clientX ?? null; }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const delta = endX - touchStartX.current;
              touchStartX.current = null;
              if (delta > 48) setLightboxIdx((i) => (i === null ? 0 : (i - 1 + slides.length) % slides.length));
              else if (delta < -48) setLightboxIdx((i) => (i === null ? 0 : (i + 1) % slides.length));
            }}
          >
            <div className="apps-lightbox-bar">
              <span style={{ fontSize: 13, fontWeight: 500 }}>{slides[lightboxIdx].caption}</span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: "var(--apps-ink-3)", fontVariantNumeric: "tabular-nums" }}>
                  {lightboxIdx + 1} / {slides.length}
                </span>
                <button type="button" className="apps-icon-btn" onClick={() => setLightboxIdx(null)} aria-label="关闭全屏预览">
                  <IpClose size={15} />
                </button>
              </div>
            </div>
            <div className="apps-lightbox-stage">
              <button
                type="button"
                className="apps-icon-btn"
                onClick={() => setLightboxIdx((i) => (i === null ? 0 : (i - 1 + slides.length) % slides.length))}
                aria-label="上一张"
              >
                <IpChevronLeft size={16} />
              </button>
              <div style={{ flex: 1, minWidth: 0, height: "min(62vh, 420px)", borderRadius: 14, overflow: "hidden", background: "var(--apps-bg)" }}>
                {slides[lightboxIdx].src && !brokenIds[slides[lightboxIdx].id] ? (
                  <AppImage
                    src={slides[lightboxIdx].src!}
                    alt={slides[lightboxIdx].caption}
                    fallbackSize={28}
                    style={{ width: "100%", height: "100%", objectFit: "contain", background: "var(--apps-bg)" }}
                  />
                ) : (
                  <DefaultArtboardSlide slide={slides[lightboxIdx]} appName={appName} />
                )}
              </div>
              <button
                type="button"
                className="apps-icon-btn"
                onClick={() => setLightboxIdx((i) => (i === null ? 0 : (i + 1) % slides.length))}
                aria-label="下一张"
              >
                <IpChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 首页编辑精选卡片内置紧凑多图预览组（优先展示真实封面与截图，缺省自动回退暗夜画板）。 */
export function AppHeroMultiPreview({
  appName,
  tagline,
  coverUrl,
  screenshots,
}: {
  appName: string;
  tagline?: string;
  coverUrl?: string | null;
  screenshots?: string[];
}) {
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const slides = useMemo(() => buildDefaultSlides(appName, tagline), [appName, tagline]);
  const imgs = useMemo(() => {
    const list = [coverUrl, ...(screenshots || [])]
      .filter((u): u is string => Boolean(u && u.trim()))
      .filter((u, idx, arr) => arr.indexOf(u) === idx);
    return [list[0] || null, list[1] || null, list[2] || null];
  }, [coverUrl, screenshots]);

  const renderSlot = (slotIdx: number, compact: boolean) => {
    const src = imgs[slotIdx];
    if (src && !broken[slotIdx]) {
      return (
        <AppImage
          src={src}
          alt={`${appName} 预览 ${slotIdx + 1}`}
          fallbackSize={18}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      );
    }
    return <DefaultArtboardSlide slide={slides[slotIdx]} appName={appName} compact={compact} />;
  };

  return (
    <div className="apps-hero-multi-strip">
      <div className="apps-hero-multi-main">{renderSlot(0, true)}</div>
      <div className="apps-hero-multi-side">
        <div className="apps-hero-multi-tile">{renderSlot(1, true)}</div>
        <div className="apps-hero-multi-tile">{renderSlot(2, true)}</div>
      </div>
    </div>
  );
}
