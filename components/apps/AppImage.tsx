"use client";

import { useState, type CSSProperties } from "react";
import { IpApplication } from "./IconParkIcons";

/** 带优雅哑光画板兜底的应用图片组件（绝不显示“图片暂不可用”或生硬黑框）。 */
export function AppImage({
  src,
  alt,
  className,
  style,
  fallbackSize = 22,
  squircle = false,
  artboardTitle,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackSize?: number;
  squircle?: boolean;
  artboardTitle?: string;
}) {
  const [broken, setBroken] = useState(false);
  const mergedClass = [squircle ? "apps-squircle" : "", className || ""].filter(Boolean).join(" ") || undefined;

  if (!src || broken) {
    return (
      <div
        className={`apps-artboard-fallback ${mergedClass || ""}`.trim()}
        aria-label={alt}
        style={style}
      >
        <div className="apps-artboard-inner">
          <IpApplication size={fallbackSize} strokeWidth={2.8} />
          {artboardTitle && <span className="apps-artboard-label">{artboardTitle}</span>}
        </div>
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
