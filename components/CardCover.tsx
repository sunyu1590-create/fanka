"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import ProgressiveImage from "./ProgressiveImage";
import { feedImageSource } from "@/lib/feed-images";

export type CardCoverProps = {
  /** 原始封面图片 URL（完整尺寸，会经 feedImageSource 转换为缩略图） */
  image?: string | null;
  /** 缩略图 URL（已处理的低清版，用于 ProgressiveImage lowSrc） */
  thumbnail?: string | null;
  /** 视频封面 */
  video?: string | null;
  /** 封面预设宽度（已知时跳过 onLoad 测量） */
  imageWidth?: number | null;
  /** 封面预设高度 */
  imageHeight?: number | null;
  /** 无图时的标题（纯文字卡片） */
  title?: string;
  /** 无图时的摘要 */
  excerpt?: string;
  /** 封面上的表层元素（分类标签、评分等），随图片容器定位 */
  overlay?: React.ReactNode;
  /** 封面下方的信息区域 */
  children?: React.ReactNode;
  /** 链接地址 */
  href?: string;
  /** aria-label */
  ariaLabel?: string;
  /** 点击打开回调 */
  onOpen?: (source: HTMLElement) => void;
  /** 指针按下回调（手势预留） */
  onPointerDown?: (source: HTMLElement) => void;
  /** 容器 className */
  className?: string;
  /** 封面容器 className */
  coverClassName?: string;
  /** 封面圆角 */
  borderRadius?: number;
  /** 封面圆角 */
  /** 最小封面高度 */
  minHeight?: number;
  /** Only above-the-fold feed cards should opt into eager decoding. */
  priority?: boolean;
};

/** 统一封面组件：真实宽高比例计算、渐进式加载、无图纯文字、错误重试。 */
export default function CardCover({
  image,
  thumbnail,
  video,
  imageWidth,
  imageHeight,
  title,
  excerpt,
  overlay,
  children,
  href,
  ariaLabel,
  onOpen,
  onPointerDown,
  className = "",
  coverClassName = "",
  borderRadius = 7,
  minHeight = 108,
  priority = false,
}: CardCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const initialRatio = imageWidth && imageHeight ? imageWidth / imageHeight : null;
  const [naturalRatio, setNaturalRatio] = useState<number | null>(
    initialRatio
  );
  const [layoutReady, setLayoutReady] = useState(false);
  const [videoNearViewport, setVideoNearViewport] = useState(priority);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const source = feedImageSource(image || undefined, true);
  const lowSrc = feedImageSource(thumbnail || image || undefined);
  const retrySource = source
    ? source.startsWith("data:")
      ? source
      : `${source}${source.includes("?") ? "&" : "?"}retry=${retryAttempt}`
    : undefined;
  const textOnly = !source && !video;
  const videoOnly = !source && Boolean(video);
  const hasVisual = !!source || !!video;

  useEffect(() => {
    setNaturalRatio(initialRatio);
    setImgFailed(false);
    setRetryAttempt(0);
    setLayoutReady(false);
  }, [image, thumbnail, video, imageWidth, imageHeight, initialRatio]);

  useEffect(() => {
    setVideoNearViewport(priority);
  }, [source, video, priority]);

  useEffect(() => {
    if (!videoOnly || priority || videoNearViewport) return;
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVideoNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVideoNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [videoOnly, priority, videoNearViewport]);

  // 图片加载完成后获取真实宽高比

  const onHighReady = useCallback(() => {
    setImgFailed(false);
    setLayoutReady(true);
  }, []);

  const onHighDimensions = useCallback((width: number, height: number) => {
    if (width > 0 && height > 0) setNaturalRatio(width / height);
  }, []);

  const onHighError = useCallback(() => {
    // 弱网/瞬时失败时自动静默重试一次，避免一闪就变成失败态。
    if (retryAttempt === 0) {
      setRetryAttempt(1);
      return;
    }
    setImgFailed(true);
  }, [retryAttempt]);

  const retryImage = useCallback(() => {
    setImgFailed(false);
    setRetryAttempt((v) => v + 1);
  }, []);

  // 封面容器样式：优先真实比例，否则使用预设或回退值
  const coverStyle: CSSProperties = {};
  const displayRatio = naturalRatio ? Math.max(0.45, Math.min(naturalRatio, 2.4)) : null;
  const extremeRatio = Boolean(naturalRatio && (naturalRatio < 0.45 || naturalRatio > 2.4));
  if (hasVisual && displayRatio) {
    coverStyle.aspectRatio = String(displayRatio);
  } else if (hasVisual && !naturalRatio) {
    // 加载中：使用估算比例作为占位，防止布局抖动
    coverStyle.aspectRatio = "4/5";
    coverStyle.minHeight = minHeight;
  }
  if (!layoutReady && hasVisual) {
    coverStyle.minHeight = minHeight;
  }

  const openDetail = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onOpen?.(event.currentTarget);
  };
  const openWithoutRoute = (event: React.MouseEvent<HTMLButtonElement>) => onOpen?.(event.currentTarget);

  return (
    <div
      ref={containerRef}
      className={`unified-card ${className}`.trim()}
      style={{ borderRadius }}
    >
      {/* 封面区域 */}
      <div
        className={`unified-cover${textOnly ? " is-text-only" : ""}${imgFailed ? " is-failed" : ""}${extremeRatio ? " is-extreme-ratio" : ""} ${coverClassName}`.trim()}
        style={coverStyle}
      >
        {href ? (
          <a
            className="unified-cover-link"
            href={href}
            aria-label={ariaLabel}
            onPointerDown={(e) => onPointerDown?.(e.currentTarget)}
            onClick={openDetail}
          >
            {source && !imgFailed && (
              <ProgressiveImage
                key={retryAttempt}
                src={retrySource || source || ""}
                lowSrc={lowSrc}
                alt=""
                width={imageWidth}
                height={imageHeight}
                fallbackRatio={displayRatio || 4 / 5}
                displayRatio={displayRatio || 4 / 5}
                priority={priority}
                onHighReady={onHighReady}
                onHighDimensions={onHighDimensions}
                onHighError={onHighError}
              />
            )}
            {!source && video && (
              videoNearViewport ? (
                <video src={video} muted playsInline preload="metadata" aria-label="视频作品封面" onLoadedMetadata={(event) => {
                  const { videoWidth, videoHeight } = event.currentTarget;
                  if (videoWidth > 0 && videoHeight > 0) setNaturalRatio(videoWidth / videoHeight);
                  setLayoutReady(true);
                }} />
              ) : (
                <span
                  className="unified-cover-video-placeholder"
                  aria-hidden="true"
                  style={{ display: "block", width: "100%", height: "100%", background: "#141518" }}
                />
              )
            )}
            {imgFailed && source && (
              <span className="unified-cover-error" style={{ background: "radial-gradient(circle at 50% 42%, rgba(255,255,255,0.06), transparent 68%)" }}>
                <span>图片暂时无法加载</span>
              </span>
            )}
            {/* 封面表层元素：分类标签、评分等，绝对定位跟随图片容器 */}
            {overlay}
            {/* 无图：纯文字内容 */}
            {textOnly && title && (
              <span className="unified-text-copy">
                <strong>{title}</strong>
                {excerpt && <span>{excerpt}</span>}
              </span>
            )}
          </a>
        ) : (
          <button type="button" className="unified-cover-link" aria-label={ariaLabel || `打开${title || "内容"}`} onPointerDown={(event) => onPointerDown?.(event.currentTarget)} onClick={openWithoutRoute}>
            {source && !imgFailed && (
              <ProgressiveImage
                key={retryAttempt}
                src={retrySource || source || ""}
                lowSrc={lowSrc}
                alt=""
                width={imageWidth}
                height={imageHeight}
                fallbackRatio={displayRatio || 4 / 5}
                displayRatio={displayRatio || 4 / 5}
                priority={priority}
                onHighReady={onHighReady}
                onHighDimensions={onHighDimensions}
                onHighError={onHighError}
              />
            )}
            {!source && video && (
              videoNearViewport ? (
                <video src={video} muted playsInline preload="metadata" aria-label="视频作品封面" onLoadedMetadata={(event) => {
                  const { videoWidth, videoHeight } = event.currentTarget;
                  if (videoWidth > 0 && videoHeight > 0) setNaturalRatio(videoWidth / videoHeight);
                  setLayoutReady(true);
                }} />
              ) : (
                <span
                  className="unified-cover-video-placeholder"
                  aria-hidden="true"
                  style={{ display: "block", width: "100%", height: "100%", background: "#141518" }}
                />
              )
            )}
            {imgFailed && source && (
              <span className="unified-cover-error" style={{ background: "radial-gradient(circle at 50% 42%, rgba(255,255,255,0.06), transparent 68%)" }}>
                <span>图片暂时无法加载</span>
              </span>
            )}
            {overlay}
            {textOnly && title && (
              <span className="unified-text-copy">
                <strong>{title}</strong>
                {excerpt && <span>{excerpt}</span>}
              </span>
            )}
          </button>
        )}
        {imgFailed && source && (
          <button type="button" className="unified-cover-retry" onClick={retryImage}>
            重试
          </button>
        )}
      </div>
      {/* 封面下方信息区域 */}
      {children}
    </div>
  );
}
