"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Reliable 3D sticker / blind-box image loader with refined soft cross-fade reveal:
 * - Eager + sync decoding so small tray stickers paint promptly
 * - Checks img.complete on mount (avoids SSR hydration race where onLoad fired pre-hydrate)
 * - Resets fade cleanly whenever src swaps so icon changes dissolve smoothly instead of hard cutting
 * - One-time cache-bust retry on transient deploy/network blip
 */
export default function SafeStickerImg({
  src,
  alt,
  className = "",
  width,
  height,
  style,
  draggable = false,
}: {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  style?: CSSProperties;
  draggable?: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string>("");
  const [failedSrc, setFailedSrc] = useState<string>("");

  const resolvedSrc = attempt === 0 ? src : `${src}${src.includes("?") ? "&" : "?"}r=${attempt}`;
  const isLoaded = loadedSrc === resolvedSrc;
  const isFailed = failedSrc === resolvedSrc;

  useEffect(() => {
    setAttempt(0);
  }, [src]);

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoadedSrc(resolvedSrc);
    }
  }, [resolvedSrc]);

  if (isFailed) {
    return (
      <span
        className={`safe-sticker-fallback ${className}`}
        style={style}
        role="img"
        aria-label={alt}
      >
        ✦
      </span>
    );
  }

  return (
    <img
      ref={ref}
      src={resolvedSrc}
      alt={alt}
      width={width}
      height={height}
      loading="eager"
      decoding="sync"
      draggable={draggable}
      className={`${className} ea-sticker-img${isLoaded ? " is-sticker-ready" : " is-sticker-loading"}`}
      style={style}
      onLoad={() => setLoadedSrc(resolvedSrc)}
      onError={() => {
        if (attempt < 1) {
          setAttempt(1);
        } else {
          setFailedSrc(resolvedSrc);
        }
      }}
    />
  );
}
