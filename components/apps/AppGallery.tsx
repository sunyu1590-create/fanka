"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
import { openMediaViewer, type MediaViewerItem } from "@/lib/media-viewer";
import { AppImage } from "./AppImage";
import { IpChevronLeft, IpChevronRight, IpLayers, IpPreviewOpen, IpSparkles } from "./IconParkIcons";

export function isDirectVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("blob:")) return true;
  if (/\.(mp4|webm|m4v|mov)(\?|$)/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed, "https://heika.local");
    const mediaPath = parsed.searchParams.get("path") || parsed.pathname;
    return /\.(mp4|webm|m4v|mov)$/i.test(decodeURIComponent(mediaPath));
  } catch {
    return /\.(mp4|webm|m4v|mov)(?:[?&#]|$)/i.test(trimmed);
  }
}

export type GallerySlide = {
  id: string;
  src?: string | null;
  videoUrl?: string | null;
  isDirectVideo?: boolean;
  isAnimatedShot?: boolean;
  caption: string;
  theme: "overview" | "workflow" | "sync";
};

function AnimatedShotVideo({
  src,
  active,
  caption,
  onRatio,
  onError,
}: {
  src: string;
  active: boolean;
  caption: string;
  onRatio: (ratio: number) => void;
  onError: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting && entry.intersectionRatio >= 0.35);
      },
      { threshold: [0, 0.35, 0.7] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const syncPlayback = () => {
      const shouldPlay = active && inView && (typeof document === "undefined" || !document.hidden);
      if (shouldPlay) {
        el.muted = true;
        const p = el.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } else {
        el.pause();
      }
    };
    syncPlayback();
    if (typeof document === "undefined") return;
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
      el.pause();
    };
  }, [active, inView]);

  return (
    <video
      ref={videoRef}
      src={src}
      className="apps-gallery-video apps-gallery-anim-video"
      muted
      loop
      playsInline
      preload={active ? "auto" : "metadata"}
      aria-label={caption}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (v.videoWidth > 0 && v.videoHeight > 0) {
          const clamped = Math.max(0.42, Math.min(2.2, Number((v.videoWidth / v.videoHeight).toFixed(4))));
          onRatio(clamped);
        }
      }}
      onError={onError}
    />
  );
}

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
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [activeIdx, setActiveIdx] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const handleImgLoad = (slideId: string) => (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (!img.naturalWidth || !img.naturalHeight) return;
    const raw = img.naturalWidth / img.naturalHeight;
    const clamped = Math.max(0.42, Math.min(2.2, Number(raw.toFixed(4))));
    setRatios((prev) => (prev[slideId] === clamped ? prev : { ...prev, [slideId]: clamped }));
  };

  const cleanVideoUrl = useMemo(() => {
    const raw = videoUrl?.trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw) || raw.startsWith("/api/v1/media?") || raw.startsWith("blob:")) return raw;
    return null;
  }, [videoUrl]);

  const slides = useMemo<GallerySlide[]>(() => {
    const urls = [coverUrl, ...(screenshots || [])]
      .filter((u): u is string => Boolean(u && u.trim()))
      .filter((u, idx, arr) => arr.indexOf(u) === idx);
    const firstStaticCover = [coverUrl, ...urls].find((u) => Boolean(u && !isDirectVideoUrl(u))) || null;
    const videoSlide: GallerySlide[] = cleanVideoUrl
      ? [{
          id: "video-0",
          src: firstStaticCover,
          videoUrl: cleanVideoUrl,
          isDirectVideo: isDirectVideoUrl(cleanVideoUrl),
          isAnimatedShot: false,
          caption: `${appName} 演示视频`,
          theme: "overview",
        }]
      : [];
    const defaults = buildDefaultSlides(appName, tagline, features);
    const imgSlides = urls.length
      ? urls.map((src, i) => {
          const theme = i % 3 === 0 ? "overview" : i % 3 === 1 ? "workflow" : "sync";
          if (isDirectVideoUrl(src)) {
            return {
              id: `anim-${i}`,
              src: null,
              videoUrl: src,
              isDirectVideo: true,
              isAnimatedShot: true,
              caption: `${appName} 动图预览 ${i + 1}`,
              theme,
            } as GallerySlide;
          }
          return {
            id: `img-${i}`,
            src,
            caption: `${appName} 预览 ${i + 1}`,
            theme,
          } as GallerySlide;
        })
      : (videoSlide.length ? [] : defaults);
    return [...videoSlide, ...imgSlides];
  }, [appName, tagline, coverUrl, screenshots, features, cleanVideoUrl]);

  const openSlideInViewer = (slideIndex: number) => {
    const viewerEntries: { slideIdx: number; item: MediaViewerItem }[] = [];
    slides.forEach((s, idx) => {
      if (s.videoUrl && s.isDirectVideo) {
        viewerEntries.push({
          slideIdx: idx,
          item: { url: s.videoUrl, type: "video", poster: s.src || undefined, title: s.caption },
        });
      } else if (s.src && !brokenIds[s.id]) {
        viewerEntries.push({
          slideIdx: idx,
          item: { url: s.src, type: "image", title: s.caption },
        });
      }
    });
    if (!viewerEntries.length) return;
    const found = viewerEntries.findIndex((e) => e.slideIdx === slideIndex);
    openMediaViewer({
      items: viewerEntries.map((e) => e.item),
      index: found >= 0 ? found : 0,
      group: `app-gallery-${appName}`,
    });
  };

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
          const ratio = ratios[slide.id];
          const orientClass = ratio
            ? ratio < 0.92
              ? " is-portrait"
              : ratio <= 1.15
                ? " is-square"
                : " is-landscape"
            : "";
          const slideStyle = ratio
            ? ({ "--slide-ratio": String(ratio) } as CSSProperties)
            : undefined;

          if (slide.isAnimatedShot && slide.videoUrl) {
            const isBroken = Boolean(brokenIds[slide.id]);
            return (
              <div
                key={slide.id}
                className={`apps-gallery-slide is-video is-animated-shot${orientClass}`}
                style={slideStyle}
                role="button"
                tabIndex={0}
                onClick={() => openSlideInViewer(idx)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openSlideInViewer(idx);
                  }
                }}
                aria-label={`放大查看 ${slide.caption}`}
              >
                {!isBroken ? (
                  <AnimatedShotVideo
                    src={slide.videoUrl}
                    active={activeIdx === idx}
                    caption={slide.caption}
                    onRatio={(r) => setRatios((prev) => (prev[slide.id] === r ? prev : { ...prev, [slide.id]: r }))}
                    onError={() => setBrokenIds((prev) => ({ ...prev, [slide.id]: true }))}
                  />
                ) : (
                  <DefaultArtboardSlide slide={slide} appName={appName} />
                )}
                <span className="apps-gallery-anim-tag">
                  <i className="apps-gallery-anim-dot" aria-hidden="true" /> 动图
                </span>
                <span className="apps-gallery-zoom-hint">
                  <IpPreviewOpen size={12} /> {idx + 1} / {slides.length}
                </span>
              </div>
            );
          }

          if (slide.videoUrl) {
            return (
              <div
                key={slide.id}
                className="apps-gallery-slide is-video"
                aria-label={slide.caption}
              >
                <div
                  className="apps-gallery-video-poster"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (slide.isDirectVideo) openSlideInViewer(idx);
                    else window.open(slide.videoUrl!, "_blank", "noopener,noreferrer");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (slide.isDirectVideo) openSlideInViewer(idx);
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
              className={`apps-gallery-slide${orientClass}`}
              style={slideStyle}
              role="button"
              tabIndex={0}
              onClick={() => openSlideInViewer(idx)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openSlideInViewer(idx);
                }
              }}
              aria-label={`放大查看 ${slide.caption}`}
            >
              {showImg ? (
                <AppImage
                  src={slide.src!}
                  alt={slide.caption}
                  className="apps-gallery-img"
                  fallbackSize={26}
                  artboardTitle={appName}
                  onLoad={handleImgLoad(slide.id)}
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
                ) : s.isAnimatedShot ? (
                  `动图 ${idx + 1}`
                ) : (
                  idx + 1
                )}
              </button>
            );
          })}
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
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
      .filter((u): u is string => Boolean(u && u.trim() && !isDirectVideoUrl(u)))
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
