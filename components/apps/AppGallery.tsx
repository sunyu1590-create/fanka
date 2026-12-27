"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from "react";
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

const DRAG_CLICK_SUPPRESS_PX = 6;
const DRAG_SNAP_DISTANCE_PX = 48;
const DRAG_SNAP_VELOCITY = 0.35; // px/ms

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
  const [isDragging, setIsDragging] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const activeIdxRef = useRef(0);
  const hoveredRef = useRef(false);
  const wheelCooldownRef = useRef(0);
  const suppressClickRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    active: boolean;
    moved: boolean;
    startIdx: number;
  } | null>(null);

  useEffect(() => {
    activeIdxRef.current = activeIdx;
  }, [activeIdx]);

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

  const findClosestSlideIndex = useCallback(() => {
    const track = trackRef.current;
    if (!track || !track.children.length) return 0;
    let closestIdx = 0;
    let minDiff = Infinity;
    const scrollLeft = track.scrollLeft;
    const trackOffset = track.offsetLeft;
    for (let i = 0; i < track.children.length; i += 1) {
      const child = track.children[i] as HTMLElement;
      const childLeft = child.offsetLeft - trackOffset;
      const diff = Math.abs(childLeft - scrollLeft);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    return closestIdx;
  }, []);

  const scrollToSlide = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    activeIdxRef.current = clamped;
    setActiveIdx(clamped);
    const track = trackRef.current;
    if (!track) return;
    const el = track.children[clamped] as HTMLElement | undefined;
    if (!el) return;
    const targetLeft = Math.max(0, el.offsetLeft - track.offsetLeft);
    track.scrollTo({ left: targetLeft, behavior: "smooth" });
  }, [slides.length]);

  const openSlideInViewer = (slideIndex: number) => {
    if (suppressClickRef.current) return;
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

  const handleTrackScroll = () => {
    if (dragRef.current?.active) return;
    const closestIdx = findClosestSlideIndex();
    if (closestIdx !== activeIdxRef.current) {
      activeIdxRef.current = closestIdx;
      setActiveIdx(closestIdx);
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // 仅拦截鼠标左键拖拽，触控端保留原生横滑与 scroll-snap
    if (e.pointerType !== "mouse" || e.button !== 0 || slides.length <= 1) return;
    const track = trackRef.current;
    if (!track) return;
    suppressClickRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: track.scrollLeft,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocity: 0,
      active: false,
      moved: false,
      startIdx: activeIdxRef.current,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || !track || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    if (!drag.active && Math.abs(dx) > 4) {
      drag.active = true;
      drag.moved = true;
      setIsDragging(true);
      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        /* ignore capture errors */
      }
    }
    if (!drag.active) return;

    e.preventDefault();
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocity = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;
    track.scrollLeft = drag.startScrollLeft - dx;
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const track = trackRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (track && drag.active) {
      try {
        if (track.hasPointerCapture(e.pointerId)) {
          track.releasePointerCapture(e.pointerId);
        }
      } catch {
        /* ignore */
      }
    }
    setIsDragging(false);

    const totalDx = e.clientX - drag.startX;
    if (Math.abs(totalDx) > DRAG_CLICK_SUPPRESS_PX || drag.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      let targetIdx = findClosestSlideIndex();
      if (Math.abs(totalDx) > DRAG_SNAP_DISTANCE_PX || Math.abs(drag.velocity) > DRAG_SNAP_VELOCITY) {
        const direction = totalDx < 0 || drag.velocity < -DRAG_SNAP_VELOCITY ? 1 : -1;
        targetIdx = drag.startIdx + direction;
      }
      scrollToSlide(targetIdx);
    }
  };

  // Shift + 滚轮转换为横向切图；原生触控板横向 deltaX 保持丝滑
  useEffect(() => {
    const track = trackRef.current;
    if (!track || slides.length <= 1) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      const isShiftWheel = e.shiftKey && absY > 0;
      const isHorizontalWheel = absX > absY && absX > 6;
      if (!isShiftWheel && !isHorizontalWheel) return;

      e.preventDefault();
      const now = performance.now();
      if (now - wheelCooldownRef.current < 260) return;
      const delta = isShiftWheel ? e.deltaY : e.deltaX;
      if (Math.abs(delta) < 10) return;
      wheelCooldownRef.current = now;
      const step = delta > 0 ? 1 : -1;
      scrollToSlide(activeIdxRef.current + step);
    };
    track.addEventListener("wheel", onWheel, { passive: false });
    return () => track.removeEventListener("wheel", onWheel);
  }, [slides.length, scrollToSlide]);

  // 未输入且无弹窗时支持键盘 ArrowLeft / ArrowRight 切换（悬浮、聚焦或全局未占焦）
  useEffect(() => {
    if (slides.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const track = trackRef.current;
      const focusedInside = Boolean(track && target && track.contains(target));
      if (!focusedInside && !hoveredRef.current) {
        // 全局未输入状态：如果当前焦点在 body/非交互容器，也允许切换
        if (target && tag && tag !== "body" && tag !== "html" && tag !== "main") return;
      }
      e.preventDefault();
      scrollToSlide(activeIdxRef.current + (e.key === "ArrowRight" ? 1 : -1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slides.length, scrollToSlide]);

  return (
    <div
      className="apps-gallery-wrap"
      onMouseEnter={() => { hoveredRef.current = true; }}
      onMouseLeave={() => { hoveredRef.current = false; }}
    >
      <div
        ref={trackRef}
        className={`apps-gallery-track${isDragging ? " is-dragging" : ""}`}
        tabIndex={0}
        role="region"
        aria-label={`${appName} 应用截图画廊`}
        onScroll={handleTrackScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressClickRef.current = false;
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
                    if (suppressClickRef.current) return;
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
  const [broken] = useState<Record<number, boolean>>({});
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
