"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { cloudFetch } from "@/lib/cloud";

export type ShareCardData = {
  protocolVersion?: number;
  resourceType?: string;
  resourceId?: string;
  url?: string;
  snapshot?: {
    title?: string | null;
    summary?: string | null;
    cover?: string | null;
    author?: string | null;
    badge?: string | null;
    meta?: string | null;
    verified?: boolean;
    count?: number | null;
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
  const title = rawTitle || "内容不可访问";
  const unavailable = !rawTitle || !card.resourceId || live?.state === "invalid";
  const typeLabel = TYPE_LABEL[card.resourceType ?? "post"] ?? "分享";
  const coverSrc = safeImageSrc(snapshot.cover);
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
