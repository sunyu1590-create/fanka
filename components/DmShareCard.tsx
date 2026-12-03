"use client";

import { ExternalLink, ImageOff } from "lucide-react";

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
  video: "视频",
  series: "合集",
  ai_resource: "AI 资源",
  profile: "用户主页",
  product: "商城商品",
};

/** 只在值真实存在且不是字符串脏值时返回文本，避免界面出现 null / undefined。 */
function text(value: unknown, max = 160): string {
  if (typeof value !== "string") return "";
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || /^(null|undefined|nan|\[object object\])$/i.test(trimmed)) return "";
  return trimmed.slice(0, max);
}

/**
 * 私信结构化分享卡片
 * 不自动播放视频、不加载第三方资源；封面缺失时用文字占位，避免空框。
 * 作者与描述缺失时不保留空行，也不渲染字符串形式的 null。
 */
export default function DmShareCard({ card, onOpen }: { card: ShareCardData; onOpen?: (url: string) => void }) {
  const snapshot = card.snapshot ?? {};
  const rawTitle = text(snapshot.title, 120);
  const title = rawTitle || "内容不可访问";
  const unavailable = !rawTitle || !card.resourceId;
  const typeLabel = TYPE_LABEL[card.resourceType ?? "post"] ?? "分享";
  const summary = text(snapshot.summary);
  const author = text(snapshot.author, 40);
  const badge = text(snapshot.badge, 20);
  const meta = text(snapshot.meta, 40);
  const metaParts = [meta, badge].filter(Boolean);
  const countLine = typeof snapshot.count === "number" && snapshot.count >= 0 && card.resourceType === "series"
    ? `${snapshot.count} 篇作品`
    : "";
  // 服务端 meta 可能已含「N 篇作品」，与 countLine 重复时只保留一次。
  const metaLine = [...new Set([author, countLine, ...metaParts, "黑卡 HEIKA"].filter(Boolean))].join(" · ");

  const open = () => {
    if (unavailable || !card.url) return;
    if (onOpen) onOpen(card.url);
    else window.location.href = card.url;
  };

  return (
    <div
      className={`share-card${unavailable ? " share-card-unavailable" : ""}${snapshot.cover && !unavailable ? " has-cover" : ""}`}
      role={unavailable ? undefined : "link"}
      tabIndex={unavailable ? -1 : 0}
      onClick={(event) => { event.stopPropagation(); open(); }}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } }}
      aria-label={unavailable ? "内容不可访问" : `打开${typeLabel}：${title}`}
    >
      {snapshot.cover && !unavailable
        ? <img src={snapshot.cover} alt="" loading="lazy" />
        : <span className="share-card-cover-empty" aria-hidden="true">{card.resourceType === "profile" ? <ExternalLink size={17} /> : <ImageOff size={17} />}</span>}
      <span className="share-card-copy">
        <strong>{title}</strong>
        {summary && <span>{summary}</span>}
        <small>
          {metaLine}
          {!unavailable && <ExternalLink size={9} style={{ marginLeft: 3, verticalAlign: "middle" }} />}
        </small>
      </span>
    </div>
  );
}
