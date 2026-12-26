"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Reliable 3D sticker / blind-box image loader:
 * - Eager + sync decoding so small tray stickers paint immediately (never blank in scroll drawers)
 * - Checks img.complete on mount (avoids SSR hydration race where onLoad fired pre-hydrate)
 * - One-time cache-bust retry on transient deploy/network blip
 * - Gentle fallback glyph if the asset is truly unreachable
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
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const resolvedSrc = attempt === 0 ? src : `${src}${src.includes("?") ? "&" : "?"}r=${attempt}`;

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [resolvedSrc]);

  if (failed) {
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
      className={`${className}${loaded ? " is-sticker-ready" : " is-sticker-loading"}`}
      style={style}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (attempt < 1) {
          setAttempt(1);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
