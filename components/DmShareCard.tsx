"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

export type ShareCardData = {
  protocolVersion?: number;
  resourceType?: string;
  resourceId?: string;
  url?: string;
  commentId?: string | null;
  commentSnippet?: string | null;
  commentAuthor?: string | null;
  thumbUrl?: string | null;
  snapshot?: {
    title?: string | null;
    summary?: string | null;
    cover?: string | null;
    author?: string | null;
    badge?: string | null;
    meta?: string | null;
    verified?: boolean;
    count?: number | null;
    commentId?: string | null;
    commentSnippet?: string | null;
    commentAuthor?: string | null;
    thumbUrl?: string | null;
  };
};

const TYPE_LABEL: Record<string, string> = {
  post: "作品",
  knowledge_article: "知识文章",
  ai_tool: "AI 工具",
  agent: "智能体",
  collection: "合集",
  video: "视频",
  comment: "视频评论",
  series: "合集",
  ai_resource: "AI 资源",
  profile: "用户主页",
  product: "商城商品",
  app: "应用",
  developer: "开发者",
};

function safeNavUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function safeImageSrc(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
  if (trimmed.startsWith("blob:")) return trimmed;
  return safeNavUrl(trimmed);
}

/** 只在值真实存在且不是字符串脏值时返回文本，避免界面出现 null / undefined。 */
function text(value: unknown, max = 160): string {
  if (typeof value !== "string") return "";
  const trimmed = value
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[>*_~`]/g, "")
    .replace(/\s+/g, " ").trim();
  if (!trimmed || /^(null|undefined|nan|\[object object\])$/i.test(trimmed)) return "";
  return trimmed.slice(0, max);
}

function displayMeta(value: unknown): string {
  const meta = text(value, 48);
  if (!meta) return "";
  return TYPE_LABEL[meta] ?? (/^[a-z][a-z0-9_]*$/.test(meta) ? "" : meta);
}

/**
 * 私信结构化分享卡片
 * 不自动播放视频、不加载第三方资源；封面缺失时用文字占位，避免空框。
 * 作者与描述缺失时不保留空行，也不渲染字符串形式的 null。
 */
export default function DmShareCard({ card, onOpen }: { card: ShareCardData; onOpen?: (url: string) => void }) {
  const snapshot = card.snapshot ?? {};
  // 商品卡片打开时校准一次真实状态：下架/封禁立即显示失效，价格以服务端为准。
  // 历史消息里的价格只用于展示，购买时详情页会再次向服务端确认。
  const [live, setLive] = useState<{ state: "ok" | "invalid"; price?: number } | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  useEffect(() => {
    if (card.resourceType !== "product" || !card.resourceId) return;
    let alive = true;
    void cloudFetch(`/api/v1/store?view=product&id=${encodeURIComponent(card.resourceId)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!alive) return;
        if (response.status === 401) return;
        if (!response.ok) { setLive({ state: "invalid" }); return; }
        const json = await response.json().catch(() => null);
        const price = Number((json as { data?: { product?: { pricePoints?: number } } } | null)?.data?.product?.pricePoints);
        setLive({ state: "ok", ...(Number.isFinite(price) ? { price } : {}) });
      })
      .catch(() => { /* 网络失败保留历史快照，点击时再重试 */ });
    return () => { alive = false; };
  }, [card.resourceType, card.resourceId]);
  const rawTitle = text(snapshot.title, 120);
  const rawCommentId = text(card.commentId ?? snapshot.commentId, 80);
  const rawCommentSnippet = text(card.commentSnippet ?? snapshot.commentSnippet, 120);
  const isCommentCard = card.resourceType === "comment" || Boolean(rawCommentId || rawCommentSnippet);
  const commentAuthor = text(card.commentAuthor ?? snapshot.commentAuthor ?? snapshot.author, 40) || "黑卡成员";
  const derivedCommentSnippet = rawCommentSnippet
    || (isCommentCard && rawTitle ? rawTitle.replace(/^「[^」]+」\s*/, "").slice(0, 120) : "");
  const title = rawTitle || (isCommentCard ? derivedCommentSnippet || "视频评论" : "内容不可访问");
  const unavailable = (isCommentCard ? (!rawCommentId && !card.resourceId && !derivedCommentSnippet) : (!rawTitle || !card.resourceId)) || live?.state === "invalid";
  const typeLabel = TYPE_LABEL[isCommentCard ? "comment" : (card.resourceType ?? "post")] ?? "分享";
  const coverSrc = safeImageSrc(card.thumbUrl ?? snapshot.thumbUrl ?? snapshot.cover);
  const showCover = Boolean(coverSrc && !unavailable && !coverFailed);
  const summary = text(snapshot.summary);
  const author = text(snapshot.author, 40);
  const badge = text(snapshot.badge, 20);
  const livePrice = live?.price;
  const meta = livePrice !== undefined
    ? (livePrice > 0 ? `${livePrice.toLocaleString("zh-CN")} 积分` : "免费")
    : displayMeta(snapshot.meta);
  const metaParts = card.resourceType === "product" ? [] : [meta, badge].filter(Boolean);
  const countLine = typeof snapshot.count === "number" && snapshot.count >= 0 && card.resourceType === "series"
    ? `${snapshot.count} 篇作品`
    : "";
  // 服务端 meta 可能已含「N 篇作品」，与 countLine 重复时只保留一次。
  const metaLine = card.resourceType === "product"
    ? [author, meta, "HEIKA · 商城"].filter(Boolean).join(" · ")
    : [...new Set([author, countLine, ...metaParts, "黑卡 HEIKA"].filter(Boolean))].join(" · ");

  const open = () => {
    const safeUrl = safeNavUrl(card.url);
    if (unavailable || !safeUrl) return;
    if (onOpen) onOpen(safeUrl);
    else window.location.href = safeUrl;
  };

  if (isCommentCard) {
    return (
      <div
        className={`share-card share-card-comment${unavailable ? " share-card-unavailable" : ""}${showCover ? " has-cover" : ""}`}
        role={unavailable ? undefined : "link"}
        tabIndex={unavailable ? -1 : 0}
        onClick={(event) => { event.stopPropagation(); open(); }}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } }}
        aria-label={unavailable ? "评论不可访问" : `跳转查看 ${commentAuthor} 的评论`}
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: 10,
          padding: "9px 10px",
          borderRadius: 12,
          borderLeft: "2.5px solid color-mix(in srgb, var(--ink) 28%, transparent)",
          background: "color-mix(in srgb, var(--ink) 4%, transparent)",
          cursor: unavailable ? "default" : "pointer",
        }}
      >
        <span className="share-card-copy" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
          <small style={{ fontSize: 10.5, opacity: 0.78, display: "flex", alignItems: "center", gap: 4 }}>
            <strong style={{ fontSize: 11, fontWeight: 600 }}>@{commentAuthor}</strong>
            <span>· 评论{summary ? ` · ${summary}` : ""}</span>
          </small>
          <span
            style={{
              fontSize: 12.5,
              lineHeight: 1.45,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              whiteSpace: "normal",
              color: "var(--ink)",
            }}
          >
            {derivedCommentSnippet || title}
          </span>
          <small style={{ fontSize: 10, opacity: 0.68 }}>
            点击直达原视频评论
            {!unavailable && <ExternalLink size={9} style={{ marginLeft: 3, verticalAlign: "middle" }} />}
          </small>
        </span>
        {showCover && coverSrc && (
          <img
            src={coverSrc}
            alt=""
            loading="lazy"
            onError={() => setCoverFailed(true)}
            style={{ width: 52, height: 68, flex: "none", borderRadius: 8, objectFit: "cover" }}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={`share-card${card.resourceType === "product" ? " share-card-product" : ""}${unavailable ? " share-card-unavailable" : ""}${showCover ? " has-cover" : ""}`}
      role={unavailable ? undefined : "link"}
      tabIndex={unavailable ? -1 : 0}
      onClick={(event) => { event.stopPropagation(); open(); }}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } }}
      aria-label={unavailable ? "内容不可访问" : `打开${typeLabel}：${title}`}
    >
      {showCover && coverSrc && <img src={coverSrc} alt="" loading="lazy" onError={() => setCoverFailed(true)} />}
      <span className="share-card-copy">
        <strong>{unavailable && card.resourceType === "product" ? "商品已下架或不可访问" : title}</strong>
        {summary && <span>{summary}</span>}
        <small>
          {metaLine}
          {!unavailable && <ExternalLink size={9} style={{ marginLeft: 3, verticalAlign: "middle" }} />}
        </small>
      </span>
    </div>
  );
}
