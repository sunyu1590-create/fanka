"use client";

import { useState, type CSSProperties } from "react";
import { Package } from "lucide-react";

/** 带 onError 优雅降级的应用图片组件，防止外链失效露出浏览器破图框。 */
export function AppImage({
  src,
  alt,
  className,
  style,
  fallbackSize = 22,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackSize?: number;
}) {
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    return (
      <div
        className={className}
        aria-label={alt}
        style={{
          display: "grid",
          placeItems: "center",
          background: "color-mix(in srgb, var(--action, var(--brand-accent)) 12%, var(--bg))",
          color: "var(--muted)",
          flexShrink: 0,
          ...style,
        }}
      >
        <Package size={fallbackSize} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}
