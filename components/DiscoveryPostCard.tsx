"use client";

import { useCallback, useMemo } from "react";
import { ArrowRight, Eye, Heart, MoreHorizontal, Play, Star } from "lucide-react";
import type { Post } from "@/lib/content";
import { markdownToText } from "./MarkdownContent";
import { ProfileBadgeMarks } from "./ProfileBadgeList";
import CardCover from "./CardCover";
import "./live-photo.css";

type DiscoveryPostCardProps = {
  post: Post;
  rating?: { average: number; count: number };
  liked: boolean;
  likeBusy: boolean;
  onLike: () => void;
  onOpen: (sourceElement: Element) => void;
  onAuthorOpen: (authorId: string) => void;
  onPointerDown?: (sourceElement: HTMLElement) => void;
  priority?: boolean;
  showLike?: boolean;
  showViews?: boolean;
  statusLabel?: string;
  /** Null marks a private draft that opens the composer rather than a public route. */
  href?: string | null;
  /** When supplied (e.g. profile "我的作品"), replaces corner arrow with a "更多" button. */
  onMore?: () => void;
};

function formatExposureCount(count: number): string {
  const value = Math.max(0, Math.floor(count));
  if (value >= 10000) {
    const wan = value / 10000;
    return `${wan >= 100 ? Math.round(wan) : Number(wan.toFixed(1))}万`;
  }
  return String(value);
}

export default function DiscoveryPostCard({
  post,
  rating,
  liked,
  likeBusy,
  onLike,
  onOpen,
  onAuthorOpen,
  onPointerDown,
  priority = false,
  showLike = true,
  showViews = false,
  statusLabel,
  href,
  onMore,
}: DiscoveryPostCardProps) {
  const textExcerpt = useMemo(
    () => markdownToText(post.body || "").replace(/\s+/g, " ").trim().slice(0, 300),
    [post.body]
  );
  const detailHref = href === undefined ? `/p/${post.id}` : href || undefined;
  const size = post.imageSizes?.[0];

  const hasVideo = Boolean(post.video || post.videos?.[0]);
  const liveMeta = post as Post & { hasLivePhoto?: boolean; mediaItems?: { kind?: string }[] };
  const hasLivePhoto = Boolean(liveMeta.hasLivePhoto || liveMeta.mediaItems?.some((item) => item?.kind === "live_photo"));
  const hasVisual = Boolean(post.image || post.images?.[0] || post.videoPoster || post.video || post.videos?.[0]);
  /** 精选专区严格保护：分类标签（左上）+ 评分标识（右上），有实况时在左下角叠加静默哑光 LIVE 标识 */
  const featuredOverlay = (
    <>
      <span className="discovery-cover-labels" aria-hidden="true">
        <span
          className="discovery-glass-label discovery-category-label"
          title={post.tag}
        >
          {post.tag}
        </span>
        <span
          className="discovery-glass-label discovery-rating-label"
          title={
            rating?.count
              ? `社区评分 ${rating.average.toFixed(1)}，${rating.count} 人评分`
              : "待评级"
          }
        >
          {hasVideo ? <Play size={10} fill="currentColor" aria-hidden="true" /> : <Star size={11} aria-hidden="true" />}
          {hasVideo ? "视频" : rating?.count ? rating.average.toFixed(1) : "待评级"}
        </span>
      </span>
      {hasLivePhoto && hasVisual ? (
        <span className="discovery-live-badge" style={{ position: "absolute", left: 8, bottom: 8, zIndex: 2, pointerEvents: "none" }} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <circle cx="12" cy="12" r="9.2" strokeDasharray="2.4 2.4" strokeOpacity="0.9" />
            <circle cx="12" cy="12" r="5.6" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
          </svg>
          LIVE
        </span>
      ) : null}
    </>
  );

  const handleOpen = useCallback(
    (source: HTMLElement) => {
      onOpen(source);
    },
    [onOpen]
  );

  return (
    <article
      className={`post-card editorial-post discover-content-card heika-discovery-card${hasVisual ? "" : " is-text-only"}`}
      data-discover-id={post.id}
    >
      <CardCover
        image={post.image || post.images?.[0] || post.videoPoster}
        thumbnail={post.thumbnailImages?.[0] || post.videoPoster}
        video={post.video || post.videos?.[0]}
        imageWidth={size?.width ?? null}
        imageHeight={size?.height ?? null}
        title={post.title}
        excerpt={textExcerpt}
        overlay={featuredOverlay}
        href={detailHref}
        ariaLabel={`阅读：${post.title}`}
        onOpen={handleOpen}
        onPointerDown={onPointerDown}
        priority={priority}
        className="discovery-unified-card"
        coverClassName="discovery-unified-cover"
        borderRadius={9}
      >
        {/* 有封面图/视频时才在底部展示标题；纯文本卡片已在封面区展示完整标题与摘要，不再重复渲染第二遍标题 */}
        {hasVisual ? (
          <div className="discovery-post-body">
            {detailHref ? (
              <a
                className="discovery-post-title"
                href={detailHref}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                  event.preventDefault();
                  onOpen(event.currentTarget);
                }}
              >{post.title}</a>
            ) : (
              <button type="button" className="discovery-post-title" onClick={(event) => onOpen(event.currentTarget)}>{post.title}</button>
            )}
          </div>
        ) : null}
        {/* 封面下方元信息与互动区域 */}
        <div className="discovery-post-meta">
          {post.authorId ? (
            <button
              type="button"
              className="discovery-author"
              onClick={() => onAuthorOpen(post.authorId!)}
              aria-label={`查看作者 ${post.author}`}
            >
              <span className="discovery-author-name">
                {post.author || "探索者"}
              </span>
              <ProfileBadgeMarks badges={post.authorBadges || []} compact />
            </button>
          ) : (
            <span className="discovery-author discovery-author-static">
              <span className="discovery-author-name">
                {post.author || "探索者"}
              </span>
              <ProfileBadgeMarks badges={post.authorBadges || []} compact />
            </span>
          )}
          <span className="discovery-post-actions">
            {showViews ? (
              <span
                className="discovery-like-count discovery-view-count"
                aria-label={`${Math.max(0, Math.floor(post.viewCount ?? 0))} 次曝光`}
              >
                <Eye size={13} aria-hidden="true" />
                {formatExposureCount(post.viewCount ?? 0)}
              </span>
            ) : (
              <>
                {showLike && <button
                  type="button"
                  className={`discovery-like${liked ? " is-liked" : ""}`}
                  aria-label={liked ? "取消点赞" : "点赞"}
                  aria-pressed={liked}
                  disabled={likeBusy}
                  onClick={onLike}
                >
                  <Heart
                    size={15}
                    fill={liked ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                </button>}
                {typeof post.likeCount === "number" && (
                  <span
                    className="discovery-like-count"
                    aria-label={`${post.likeCount} 个赞`}
                  >
                    {post.likeCount}
                  </span>
                )}
              </>
            )}
            {statusLabel && <span className="discovery-card-status">{statusLabel}</span>}
            {onMore ? <button
              type="button"
              className="discovery-read"
              aria-label={`更多操作：${post.title}`}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onMore();
              }}
            ><MoreHorizontal size={16} aria-hidden="true" /></button> : detailHref ? <a
              className="discovery-read"
              href={detailHref}
              aria-label={`打开详情：${post.title}`}
              onClick={(event) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0
                ) return;
                event.preventDefault();
                onOpen(event.currentTarget);
              }}
            ><ArrowRight size={15} aria-hidden="true" /></a> : <button
              type="button"
              className="discovery-read"
              aria-label={`编辑草稿：${post.title}`}
              onClick={(event) => onOpen(event.currentTarget)}
            ><ArrowRight size={15} aria-hidden="true" /></button>}
          </span>
        </div>
      </CardCover>
    </article>
  );
}
