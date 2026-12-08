"use client";

import { useState, type CSSProperties } from "react";
import { Box } from "lucide-react";

/** 带 onError 优雅降级的应用图片组件（统一 Lucide 1.75px 细线图标与苹果超椭圆圆角）。 */
export function AppImage({
  src,
  alt,
  className,
  style,
  fallbackSize = 22,
  squircle = false,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackSize?: number;
  squircle?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const mergedClass = [squircle ? "apps-squircle" : "", className || ""].filter(Boolean).join(" ") || undefined;

  if (!src || broken) {
    return (
      <div
        className={mergedClass}
        aria-label={alt}
        style={{
          display: "grid",
          placeItems: "center",
          background: "color-mix(in srgb, var(--apps-gold, #C5A665) 10%, var(--apps-surface, #14161B))",
          color: "var(--apps-gold, #C5A665)",
          flexShrink: 0,
          ...style,
        }}
      >
        <Box size={fallbackSize} strokeWidth={1.65} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={mergedClass}
      style={style}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}
