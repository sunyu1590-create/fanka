"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { cloudRequest } from "@/lib/cloud";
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
  viewerGroup,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackSize?: number;
  squircle?: boolean;
  artboardTitle?: string;
  viewerGroup?: string;
}) {
  const [broken, setBroken] = useState(false);
  const [resolved, setResolved] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // 草稿素材只在登录态下可读：<img> 不携带鉴权头，失败时换一次签名地址。
  useEffect(() => {
    setBroken(false);
    setResolved(null);
    setRetrying(false);
  }, [src]);

  const retryWithSignature = (current: string) => {
    if (retrying || !current.startsWith("/api/v1/media?")) {
      setBroken(true);
      return;
    }
    setRetrying(true);
    const path = new URL(current, window.location.origin).searchParams.get("path");
    if (!path) {
      setBroken(true);
      return;
    }
    void cloudRequest(`/api/v1/media?path=${encodeURIComponent(path)}`)
      .then((data) => {
        const url = (data as { url?: string } | null)?.url;
        if (url) setResolved(url);
        else setBroken(true);
      })
      .catch(() => setBroken(true));
  };

  const mergedClass = [squircle ? "apps-squircle" : "", className || ""].filter(Boolean).join(" ") || undefined;

  const effectiveSrc = resolved || src;
  if (!effectiveSrc || broken) {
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
      src={effectiveSrc}
      alt={alt}
      className={mergedClass}
      style={style}
      loading="lazy"
      decoding="async"
      {...(viewerGroup ? { "data-heika-viewer": "", "data-heika-viewer-group": viewerGroup } : {})}
      onError={() => retryWithSignature(effectiveSrc)}
    />
  );
}
