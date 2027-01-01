"use client";

import { useEffect, useRef, useState, type CSSProperties, type SyntheticEvent } from "react";
import { cloudRequest } from "@/lib/cloud";

const MONOGRAM_GRADIENTS = [
  ["#2c3545", "#181d27"],
  ["#332d23", "#1b1813"],
  ["#243532", "#141e1c"],
  ["#342838", "#1d1620"],
  ["#2b303a", "#171a20"],
  ["#392d29", "#201916"],
];

function monogramMeta(label: string) {
  const clean = String(label || "").trim();
  const match = clean.match(/[A-Za-z0-9\u4e00-\u9fa5]/);
  const ch = (match ? match[0] : "A").toUpperCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const pair = MONOGRAM_GRADIENTS[hash % MONOGRAM_GRADIENTS.length];
  return { ch, bg: `linear-gradient(145deg, ${pair[0]} 0%, ${pair[1]} 100%)` };
}

/** 带 Apple 风格首字母兜底的应用图片组件（绝不显示空黑框或粗糙线框图标）。 */
export function AppImage({
  src,
  alt,
  className,
  style,
  fallbackSize = 22,
  squircle = false,
  artboardTitle,
  viewerGroup,
  skipVariant = false,
  onLoad,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallbackSize?: number;
  squircle?: boolean;
  artboardTitle?: string;
  viewerGroup?: string;
  skipVariant?: boolean;
  onLoad?: (e: SyntheticEvent<HTMLImageElement>) => void;
}) {
  const [broken, setBroken] = useState(false);
  const [resolved, setResolved] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setBroken(false);
    setResolved(null);
    setRetrying(false);
    setLoaded(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [src]);

  const retryWithSignature = (current: string) => {
    if (retrying) {
      setBroken(true);
      return;
    }
    let path: string | null = null;
    try {
      const parsed = new URL(current, window.location.origin);
      if (parsed.pathname === "/api/v1/media") {
        path = parsed.searchParams.get("path");
      }
    } catch {
      path = null;
    }
    if (!path) {
      setBroken(true);
      return;
    }
    setRetrying(true);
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
  // 非查看器场景下对站内 /api/v1/media 图片自动请求轻量 WebP 缩略图（跳过动图与已指定 variant）。
  const renderSrc = (() => {
    if (!effectiveSrc || viewerGroup || skipVariant) return effectiveSrc;
    if (effectiveSrc.startsWith("blob:") || effectiveSrc.startsWith("data:")) return effectiveSrc;
    if (!effectiveSrc.includes("/api/v1/media?") || !effectiveSrc.includes("redirect=1") || effectiveSrc.includes("variant=")) {
      return effectiveSrc;
    }
    if (/\.gif(\b|&|$)/i.test(effectiveSrc)) return effectiveSrc;
    // 草稿/暂存区图片未发布，追加 variant=feed 会命中 publishedOnly 分支返回 404
    if (/(?:staging|draft)(?:%2f|\/)/i.test(effectiveSrc)) return effectiveSrc;
    return `${effectiveSrc}&variant=feed`;
  })();
  if (!effectiveSrc || broken) {
    const meta = monogramMeta(artboardTitle || alt);
    const fontSize = squircle
      ? Math.max(14, Math.round(fallbackSize * 1.05))
      : Math.max(22, Math.round(fallbackSize * 1.35));
    return (
      <div
        className={`apps-artboard-fallback apps-monogram-fallback ${mergedClass || ""}`.trim()}
        aria-label={alt}
        style={{
          ...style,
          background: meta.bg,
        }}
      >
        <div className="apps-monogram-inner">
          <span
            className="apps-monogram-glyph"
            style={{ fontSize }}
          >
            {meta.ch}
          </span>
          {artboardTitle && <span className="apps-monogram-title">{artboardTitle}</span>}
        </div>
      </div>
    );
  }

  return (
    <img
      ref={imgRef}
      src={renderSrc || effectiveSrc}
      alt={alt}
      className={[mergedClass || "", "apps-img-fade", loaded ? "is-loaded" : ""].filter(Boolean).join(" ")}
      style={style}
      loading="lazy"
      decoding="async"
      {...(viewerGroup ? { "data-heika-viewer": "", "data-heika-viewer-group": viewerGroup } : {})}
      onLoad={(e) => {
        setLoaded(true);
        onLoad?.(e);
      }}
      onError={() => {
        // 缩略图失败时先退回原图地址，再走签名重试。
        if (renderSrc && renderSrc !== effectiveSrc && !resolved) {
          setResolved(effectiveSrc);
          return;
        }
        retryWithSignature(effectiveSrc);
      }}
    />
  );
}
