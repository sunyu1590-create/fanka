"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Post } from "@/lib/content";
import type { CardRarityTier } from "@/lib/progression";
import ProgressiveImage from "./ProgressiveImage";
import { feedImageSource } from "@/lib/feed-images";

export type CardContentState = "loading" | "ready" | "error";

type Props = {
  post?: Post;
  /** 已翻开但内容还没就绪（缓存恢复、云端补拉） */
  state: CardContentState;
  rarityLabel?: string;
  rarityTier?: CardRarityTier | null;
  onRetry?: () => void;
};

function plainExcerpt(body: string | undefined, limit = 96) {
  const text = (body || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function ratingText(post: Post) {
  const count = Number(post.ratingCount || 0);
  const average = Number(post.ratingAverage || 0);
  if (!count || !Number.isFinite(average) || average <= 0) return "";
  return average.toFixed(1);
}

/**
 * 已翻开卡片的卡面。
 *
 * 视觉基准来自 APP 首页：图片铺满、标题压在图片上、分类在上、评分在左下，
 * 图片之外用一层从透明到深色的渐变保证文字可读。没有图片时改为文字卡，
 * 分类 / 标题 / 摘要 / 评分占满卡面，而不是留一块空白底色。
 *
 * 三种内容状态互不覆盖：内容未就绪显示骨架，失败可重试，就绪才渲染正文。
 */
export default function CardBackFace({ post, state, rarityLabel, rarityTier, onRetry }: Props) {
  const [imageState, setImageState] = useState<"loading" | "ready" | "failed">("loading");
  const [coverTone, setCoverTone] = useState<"dark" | "light">("dark");
  const image = post?.image;
  useEffect(() => { setImageState(image ? "loading" : "failed"); setCoverTone("dark"); }, [image]);

  // 卡面是固定 3:4 的，摘要能放几行取决于「卡有多宽」。用实际剩余高度除以行高，
  // 取整数行，末行就不会被容器裁掉半行；窗口尺寸变化时同步重算。
  const bodyRef = useRef<HTMLSpanElement | null>(null);
  const excerptRef = useRef<HTMLSpanElement | null>(null);
  const [excerptLines, setExcerptLines] = useState(4);
  useEffect(() => {
    const body = bodyRef.current;
    const excerpt = excerptRef.current;
    if (!body || !excerpt) return;
    const rafId = { current: 0 };
    const measure = () => {
      const style = window.getComputedStyle(excerpt);
      const bodyStyle = window.getComputedStyle(body);
      const lineHeight = Number.parseFloat(style.lineHeight) || 18;
      const rowGap = Number.parseFloat(bodyStyle.rowGap) || 0;
      const padding = (Number.parseFloat(bodyStyle.paddingTop) || 0) + (Number.parseFloat(bodyStyle.paddingBottom) || 0);
      let used = 0;
      for (const child of Array.from(body.children) as HTMLElement[]) {
        if (child !== excerpt) used += child.offsetHeight;
      }
      const gaps = rowGap * Math.max(0, body.children.length - 1);
      // 留 2px 余量吸收行高小数，避免刚好卡在边界上多算一行。
      const available = body.clientHeight - padding - used - gaps - 2;
      const lines = Math.floor(available / lineHeight);
      setExcerptLines(Math.max(1, Math.min(8, lines)));
    };
    const scheduleMeasure = () => {
      if (rafId.current) cancelAnimationFrame(rafId.current);
      rafId.current = requestAnimationFrame(measure);
    };
    scheduleMeasure();
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(body);
    return () => { observer.disconnect(); if (rafId.current) cancelAnimationFrame(rafId.current); };
  }, [post?.id, post?.title, post?.body, imageState]);

  const isAppCard = post?.cardKind === "app";
  const displayImage = post ? (isAppCard ? (post.image || post.appIcon || undefined) : image) : undefined;
  const ambientSrc = displayImage ? (feedImageSource(displayImage) || displayImage) : undefined;

  useEffect(() => {
    if (state !== "ready" || !ambientSrc || typeof window === "undefined") { setCoverTone("dark"); return; }
    let cancelled = false;
    const probe = new Image();
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      if (cancelled) return;
      try {
        const w = 16;
        const h = 8;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const sy = Math.floor(probe.naturalHeight * 0.65);
        const sh = Math.max(1, probe.naturalHeight - sy);
        ctx.drawImage(probe, 0, sy, probe.naturalWidth, sh, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let lumSum = 0;
        const pxCount = w * h;
        for (let i = 0; i < data.length; i += 4) {
          lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        setCoverTone(lumSum / pxCount > 168 ? "light" : "dark");
      } catch {
        // 跨域未开放 CORS 时平滑保持深色柔和托底，避免报错
        setCoverTone("dark");
      }
    };
    probe.onerror = () => { if (!cancelled) setCoverTone("dark"); };
    probe.src = ambientSrc;
    return () => { cancelled = true; };
  }, [state, ambientSrc]);

  if (state !== "ready" || !post) {
    return (
      <span className={`card-flip-face card-flip-back is-placeholder${state === "error" ? " is-error" : ""}`}>
        <span className="card-back-placeholder" role={state === "error" ? "alert" : "status"}>
          {state === "error" ? (
            <>
              <span className="card-back-placeholder-title">卡片内容暂时无法恢复</span>
              <span className="card-back-placeholder-note">已翻开的记录还在，内容没有丢</span>
              {onRetry && (
                <span
                  className="card-back-retry"
                  role="button"
                  tabIndex={0}
                  onClick={(event) => { event.stopPropagation(); onRetry(); }}
                  onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onRetry(); } }}
                >
                  重新加载
                </span>
              )}
            </>
          ) : (
            <>
              <span className="card-back-skeleton is-line w-40" />
              <span className="card-back-skeleton is-line w-80" />
              <span className="card-back-skeleton is-line w-64" />
              <span className="card-back-skeleton is-line w-24" />
              <span className="card-back-placeholder-note">正在恢复卡片内容…</span>
            </>
          )}
        </span>
      </span>
    );
  }

  const hasImage = Boolean(displayImage) && imageState !== "failed";
  const excerpt = isAppCard ? (post.appTagline || plainExcerpt(post.body, 72)) : plainExcerpt(post.body);
  const rating = ratingText(post);

  return (
    <span className={`card-flip-face card-flip-back${hasImage ? " has-image" : " is-text"}${hasImage && coverTone === "light" ? " is-light-cover" : ""}${isAppCard ? " is-app-card" : ""}`}>
      {hasImage && (
        <span className="card-back-media">
          {ambientSrc && (
            <img
              className="card-back-ambient"
              src={ambientSrc}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
            />
          )}
          <ProgressiveImage
            src={displayImage!}
            lowSrc={feedImageSource(displayImage)}
            alt=""
            fallbackRatio={0.75}
            priority={false}
            className="card-back-progressive"
            onHighReady={() => setImageState("ready")}
            onHighError={() => setImageState("failed")}
          />
          {imageState === "loading" && <span className="card-back-skeleton is-media" aria-hidden="true" />}
          <span className="card-back-scrim" aria-hidden="true" />
        </span>
      )}
      {!isAppCard && rarityLabel && <i className={`candidate-rarity-chip rarity-tier-${rarityTier}`} aria-label={`${rarityLabel}稀有卡`}>{rarityLabel}</i>}
      {isAppCard && <i className="candidate-rarity-chip card-back-app-chip" aria-label="应用推荐">应用</i>}
      <span className="card-back-body" ref={bodyRef}>
        <span className="card-back-meta">
          <small>{isAppCard ? (post.tag || "应用") : (post.tag || "黑卡内容")}</small>
          {!isAppCard && post.contentType && post.contentType !== "community_post" && <small className="card-back-kind">AI</small>}
          {isAppCard && post.appIsOpenSource && <small className="card-back-kind">开源</small>}
        </span>
        <span className={isAppCard ? "card-back-app-head" : undefined}>
          {isAppCard && post.appIcon && (
            <img className="card-back-app-icon" src={post.appIcon} alt="" loading="lazy" decoding="async" />
          )}
          <strong className="card-back-title">{post.title || "未命名内容"}</strong>
        </span>
        {(!hasImage || isAppCard) && excerpt && (
          <span className="card-back-excerpt" ref={excerptRef} style={{ "--card-excerpt-lines": isAppCard ? 2 : excerptLines } as CSSProperties}>{excerpt}</span>
        )}
        <span className="card-back-foot">
          {rating ? (
            <span className="card-back-rating" aria-label={`评分 ${rating}`}>
              <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M8 1.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4 4.2 13.4l.7-4.3-3.1-3 4.3-.6z" /></svg>
              {rating}
            </span>
          ) : isAppCard && (post.appAcquisitionCount || 0) > 0 ? (
            <span className="card-back-rating is-pending">{post.appAcquisitionCount} 获取</span>
          ) : (
            <span className="card-back-rating is-pending">{isAppCard ? "新应用" : "待评级"}</span>
          )}
          <span className="card-back-cta">{isAppCard ? "查看应用 ↗" : "阅读 ↗"}</span>
        </span>
      </span>
    </span>
  );
}
