"use client";

import { ExternalLink, ImageOff } from "lucide-react";

export type ShareCardData = {
  protocolVersion?: number;
  resourceType?: string;
  resourceId?: string;
  url?: string;
  snapshot?: {
    title?: string;
    summary?: string | null;
    cover?: string | null;
    author?: string | null;
    badge?: string | null;
    meta?: string | null;
    verified?: boolean;
  };
};

const TYPE_LABEL: Record<string, string> = {
  post: "作品",
  video: "视频",
  series: "合集",
  ai_resource: "AI 资源",
  profile: "用户主页",
};

/**
 * 私信结构化分享卡片
 * 不自动播放视频、不加载第三方资源；封面缺失时用文字占位，避免空框。
 */
export default function DmShareCard({ card, onOpen }: { card: ShareCardData; onOpen?: (url: string) => void }) {
  const snapshot = card.snapshot ?? {};
  const title = snapshot.title || "内容不可访问";
  const unavailable = title === "内容不可访问" || !card.resourceId;
  const typeLabel = TYPE_LABEL[card.resourceType ?? "post"] ?? "分享";

  const open = () => {
    if (unavailable || !card.url) return;
    if (onOpen) onOpen(card.url);
    else window.location.href = card.url;
  };

  return (
    <div
      className={`share-card${unavailable ? " share-card-unavailable" : ""}`}
      role={unavailable ? undefined : "link"}
      tabIndex={unavailable ? -1 : 0}
      onClick={(event) => { event.stopPropagation(); open(); }}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } }}
      aria-label={unavailable ? "内容不可访问" : `打开${typeLabel}：${title}`}
    >
      {snapshot.cover && !unavailable
        ? <img src={snapshot.cover} alt="" loading="lazy" />
        : <span className="share-card-cover-empty" aria-hidden="true"><ImageOff size={18} /></span>}
      <span className="share-card-copy">
        <strong>{title}</strong>
        {snapshot.summary && <span>{snapshot.summary}</span>}
        <small>
          {snapshot.author ? `${snapshot.author}${snapshot.verified ? " · 官方认证" : ""} · ` : ""}
          {snapshot.meta || typeLabel} · 黑卡 HEIKA
          {!unavailable && <ExternalLink size={9} style={{ marginLeft: 3, verticalAlign: "middle" }} />}
        </small>
      </span>
    </div>
  );
}
