"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUp,
  Bookmark,
  ChevronRight,
  ExternalLink,
  Heart,
  MessageCircle,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Share2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import SharePanel from "@/components/SharePanel";
import { openMediaViewer } from "@/lib/media-viewer";
import { cloudRequest, publicRequest } from "@/lib/cloud";
import type { VideoFeedItem } from "@/app/api/v1/posts/video-feed/route";
import "./video-feed.css";

type CommentRow = {
  id: string;
  body: string;
  created_at: string;
  profiles?: { nickname?: string; avatar_url?: string | null } | null;
};

function fmtCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  return String(Math.max(0, n));
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 独立进度条组件：自己监听 video timeupdate，不触发父级 VideoFeedClient 重绘（彻底消除 SharePanel/抽屉抖动） */
const VideoProgressBar = memo(function VideoProgressBar({
  getVideo,
  active,
  isPaused,
  onTogglePlay,
}: {
  getVideo: () => HTMLVideoElement | null;
  active: boolean;
  isPaused: boolean;
  onTogglePlay: () => void;
}) {
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    if (!active) return;
    const v = getVideo();
    if (!v) return;
    const sync = () => {
      setCur(v.currentTime || 0);
      if (Number.isFinite(v.duration) && v.duration > 0) setDur(v.duration);
    };
    sync();
    v.addEventListener("timeupdate", sync);
    v.addEventListener("loadedmetadata", sync);
    return () => {
      v.removeEventListener("timeupdate", sync);
      v.removeEventListener("loadedmetadata", sync);
    };
  }, [active, getVideo]);

  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
  return (
    <div className="vf-progress-wrap">
      <div className="vf-progress-track">
        <div className="vf-progress-fill" style={{ width: `${pct}%` }} />
        <input
          type="range"
          min={0}
          max={Math.max(1, dur)}
          step={0.1}
          value={cur}
          aria-label="播放进度"
          onChange={(e) => {
            const v = getVideo();
            const nextTime = Number(e.target.value);
            if (v) v.currentTime = nextTime;
            setCur(nextTime);
          }}
        />
      </div>
      <button type="button" className="vf-time-chip" onClick={onTogglePlay}>
        {isPaused ? <Play size={11} /> : <Pause size={11} />}
        <span>{fmtTime(cur)} / {fmtTime(dur)}</span>
      </button>
    </div>
  );
});

export default function VideoFeedClient({ initialItems }: { initialItems: VideoFeedItem[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startId = searchParams.get("start") || "";
  const fromPage = searchParams.get("from") || "";

  const [items, setItems] = useState<VideoFeedItem[]>(initialItems);
  const [loading, setLoading] = useState(initialItems.length === 0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [speed2xId, setSpeed2xId] = useState<string | null>(null);
  const [expandedBodyMap, setExpandedBodyMap] = useState<Record<string, boolean>>({});
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState("");

  // 分享（通过 Portal 渲染，避免父层 overflow/backdrop 抖动）
  const [shareItem, setShareItem] = useState<VideoFeedItem | null>(null);

  // 纯净评论抽屉
  const [drawerItem, setDrawerItem] = useState<VideoFeedItem | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const longPressTimerRef = useRef<number | null>(null);
  const longPressActiveRef = useRef<string | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2400);
  }, []);

  const handleBack = useCallback(() => {
    if (fromPage === "mine") {
      router.push("/?tab=mine");
      return;
    }
    if (fromPage === "discover") {
      router.push("/?tab=discover");
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/?tab=discover");
  }, [fromPage, router]);

  useEffect(() => {
    let alive = true;
    const qs = startId ? `?startId=${encodeURIComponent(startId)}` : "";
    void publicRequest<{ items?: VideoFeedItem[] }>(`/api/v1/posts/video-feed${qs}`)
      .then((res) => {
        if (!alive) return;
        const list = res?.items || [];
        if (list.length > 0) setItems(list);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [startId]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.clientHeight) return;
    const next = Math.round(el.scrollTop / el.clientHeight);
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    if (clamped !== activeIndex) setActiveIndex(clamped);
  }, [activeIndex, items.length]);

  useEffect(() => {
    items.forEach((item, idx) => {
      const el = videoRefs.current[item.id];
      if (!el) return;
      if (idx === activeIndex && !pausedMap[item.id]) {
        el.muted = muted;
        el.playbackRate = speed2xId === item.id ? 2 : 1;
        void el.play().catch(() => {
          el.muted = true;
          void el.play().catch(() => {});
        });
      } else {
        el.pause();
      }
    });
  }, [activeIndex, items, muted, pausedMap, speed2xId]);

  const togglePlay = useCallback((id: string) => {
    const el = videoRefs.current[id];
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setPausedMap((prev) => ({ ...prev, [id]: false }));
    } else {
      el.pause();
      setPausedMap((prev) => ({ ...prev, [id]: true }));
    }
  }, []);

  // 长按不松手 → 临时 2× 倍速播放；滑动 >12px 自动取消避免与上下滑冲突
  const clearLongPress = useCallback((id?: string) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (longPressActiveRef.current) {
      const targetId = id || longPressActiveRef.current;
      const el = videoRefs.current[targetId];
      if (el) el.playbackRate = 1;
      longPressActiveRef.current = null;
      setSpeed2xId(null);
      suppressClickRef.current = true;
    }
    pointerStartRef.current = null;
  }, []);

  const onStagePointerDown = useCallback((id: string, e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    suppressClickRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      const el = videoRefs.current[id];
      if (el) {
        if (el.paused) {
          void el.play().catch(() => {});
          setPausedMap((prev) => ({ ...prev, [id]: false }));
        }
        el.playbackRate = 2;
      }
      longPressActiveRef.current = id;
      setSpeed2xId(id);
      if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(14);
    }, 300);
  }, []);

  const onStagePointerMove = useCallback((e: React.PointerEvent) => {
    const start = pointerStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) {
      clearLongPress();
    }
  }, [clearLongPress]);

  const openDrawer = useCallback(async (item: VideoFeedItem) => {
    setDrawerItem(item);
    setComments([]);
    setCommentsLoading(true);
    try {
      const res = await publicRequest<{
        items?: CommentRow[];
        comments?: CommentRow[];
      }>(`/api/v1/posts/${encodeURIComponent(item.id)}/comments`);
      setComments(res?.items || res?.comments || []);
    } catch {
      setComments([]);
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerItem || !commentInput.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      await cloudRequest(`/api/v1/posts/${encodeURIComponent(drawerItem.id)}/comments`, {
        body: commentInput.trim(),
      }, "POST");
      setCommentInput("");
      showToast("评论已发布");
      await openDrawer(drawerItem);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "请先登录后再评论");
    } finally {
      setCommentBusy(false);
    }
  };

  const openMiniPlayer = useCallback((item: VideoFeedItem) => {
    openMediaViewer({
      items: [{ url: item.videoUrl, type: "video", poster: item.posterUrl || undefined, title: item.title }],
      index: 0,
      group: "video-feed",
    });
  }, []);

  const extractFirstLink = (body: string): string | null => {
    const m = body.match(/https?:\/\/[^\s)>"']+/i);
    return m ? m[0] : null;
  };

  // 稳定分享 payload，防止无关重渲染引起 SharePanel 弹跳或重置联系人
  const sharePayload = useMemo(() => {
    if (!shareItem) return null;
    const shareUrl = typeof window !== "undefined"
      ? `${window.location.origin}/videos?start=${encodeURIComponent(shareItem.clientId ?? shareItem.id)}`
      : `https://moonclean.shop/videos?start=${encodeURIComponent(shareItem.clientId ?? shareItem.id)}`;
    return {
      title: shareItem.title || "黑卡视频",
      blurb: shareItem.body.slice(0, 80),
      tag: "视频",
      url: shareUrl,
      text: shareItem.title || "来看看这条黑卡视频",
      cover: shareItem.posterUrl || undefined,
      author: shareItem.authorName,
      source: "黑卡 HEIKA · 视频",
    };
  }, [shareItem]);

  const closeShare = useCallback(() => setShareItem(null), []);

  return (
    <div className="vf-root" role="application" aria-label="黑卡视频模式">
      {/* 顶栏悬浮导航：左上返回来源页，中间「返回发现 / 视频」，右上独立热区静音 */}
      <header className="vf-topbar">
        <button
          type="button"
          className="vf-glass-circle"
          aria-label="返回上一页"
          onClick={(e) => {
            e.stopPropagation();
            handleBack();
          }}
        >
          <ArrowLeft size={18} />
        </button>
        <div className="vf-topbar-pill" role="navigation" aria-label="视频模式切换">
          <Link href="/?tab=discover" className="vf-topbar-tab" onClick={(e) => e.stopPropagation()}>
            返回发现
          </Link>
          <span className="vf-topbar-tab is-active">视频</span>
        </div>
        <button
          type="button"
          className="vf-glass-circle"
          aria-label={muted ? "取消静音" : "静音"}
          onClick={(e) => {
            e.stopPropagation();
            setMuted((v) => !v);
          }}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      </header>

      {speed2xId && (
        <div className="vf-speed-pill" role="status" aria-live="polite">
          2× 倍速播放中
        </div>
      )}

      {loading ? (
        <div className="vf-empty hk-shimmer">正在加载视频流…</div>
      ) : items.length === 0 ? (
        <div className="vf-empty">
          <p>暂无已发布的视频作品</p>
          <Link href="/?tab=discover" className="soft-button">返回发现</Link>
        </div>
      ) : (
        <div ref={scrollerRef} className="vf-scroller" onScroll={handleScroll}>
          {items.map((item, idx) => {
            const shouldMountVideo = Math.abs(idx - activeIndex) <= 1;
            const isPaused = Boolean(pausedMap[item.id]);
            const liked = Boolean(likedMap[item.id]);
            const saved = Boolean(savedMap[item.id]);
            const firstLink = extractFirstLink(item.body);
            const bodyExpanded = Boolean(expandedBodyMap[item.id]);
            const hasLongBody = item.body && item.body.trim() !== item.title.trim();
            const articleHref = `/p/${encodeURIComponent(String(item.clientId ?? item.id))}?view=article`;

            return (
              <section key={item.id} className="vf-slide" aria-label={item.title || "视频"}>
                {item.posterUrl && (
                  <img src={item.posterUrl} alt="" className="vf-ambient" aria-hidden="true" />
                )}

                {/* 底层视频舞台：单击播放/暂停，长按不松手临时 2× 倍速 */}
                <div
                  className="vf-stage"
                  onPointerDown={(e) => onStagePointerDown(item.id, e)}
                  onPointerMove={onStagePointerMove}
                  onPointerUp={() => clearLongPress(item.id)}
                  onPointerCancel={() => clearLongPress(item.id)}
                  onPointerLeave={() => clearLongPress(item.id)}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    togglePlay(item.id);
                  }}
                >
                  {shouldMountVideo ? (
                    <video
                      ref={(el) => { videoRefs.current[item.id] = el; }}
                      src={item.videoUrl}
                      poster={item.posterUrl || undefined}
                      playsInline
                      loop
                      muted={muted}
                      preload={idx === activeIndex ? "auto" : "metadata"}
                      className="vf-video"
                    />
                  ) : item.posterUrl ? (
                    <img src={item.posterUrl} alt={item.title} className="vf-video" />
                  ) : null}

                  {isPaused && (
                    <span className="vf-pause-indicator" aria-hidden="true">
                      <Play size={34} fill="currentColor" />
                    </span>
                  )}
                </div>

                {/* 右侧竖排操作栏 */}
                <aside className="vf-rail" aria-label="视频操作">
                  <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-avatar-wrap" aria-label={item.authorName}>
                    {item.authorAvatar ? (
                      <img src={item.authorAvatar} alt={item.authorName} />
                    ) : (
                      <span>{item.authorName.slice(0, 1)}</span>
                    )}
                    <i className="vf-follow-dot" aria-hidden="true"><Plus size={10} /></i>
                  </Link>

                  <button
                    type="button"
                    className={`vf-rail-btn${liked ? " is-liked" : ""}`}
                    aria-label="点赞"
                    onClick={() => setLikedMap((p) => ({ ...p, [item.id]: !p[item.id] }))}
                  >
                    <Heart size={24} fill={liked ? "currentColor" : "none"} />
                    <span>{fmtCount(item.likeCount + (liked ? 1 : 0))}</span>
                  </button>

                  <button type="button" className="vf-rail-btn" aria-label="评论" onClick={() => void openDrawer(item)}>
                    <MessageCircle size={24} />
                    <span>{fmtCount(item.commentCount)}</span>
                  </button>

                  <button
                    type="button"
                    className={`vf-rail-btn${saved ? " is-saved" : ""}`}
                    aria-label="收藏"
                    onClick={() => setSavedMap((p) => ({ ...p, [item.id]: !p[item.id] }))}
                  >
                    <Bookmark size={24} fill={saved ? "currentColor" : "none"} />
                    <span>{fmtCount(item.bookmarkCount + (saved ? 1 : 0))}</span>
                  </button>

                  <button type="button" className="vf-rail-btn" aria-label="分享" onClick={() => setShareItem(item)}>
                    <Share2 size={23} />
                    <span>分享</span>
                  </button>

                  <button type="button" className="vf-rail-btn" aria-label="小窗播放" onClick={() => openMiniPlayer(item)}>
                    <PictureInPicture2 size={21} />
                    <span>小窗</span>
                  </button>
                </aside>

                {/* 左下角信息区：@作者 → 标题 + 可折叠正文 + 详情入口 → 话题 → 关联应用/链接 */}
                <div className="vf-meta">
                  <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                    @{item.authorName}
                  </Link>
                  <div className="vf-title-row">
                    <strong>{item.title}</strong>
                  </div>
                  {hasLongBody && (
                    <div className={`vf-body-preview${bodyExpanded ? " is-expanded" : ""}`}>
                      <p>{item.body}</p>
                      <div className="vf-body-actions">
                        <button
                          type="button"
                          onClick={() => setExpandedBodyMap((p) => ({ ...p, [item.id]: !p[item.id] }))}
                        >
                          {bodyExpanded ? "收起" : "展开"}
                        </button>
                        <Link href={articleHref}>详情 ↗</Link>
                      </div>
                    </div>
                  )}
                  {!hasLongBody && (
                    <div className="vf-body-actions">
                      <Link href={articleHref}>查看详情 ↗</Link>
                    </div>
                  )}
                  {item.topics.length > 0 && (
                    <div className="vf-topics">
                      {item.topics.map((t) => (
                        <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                      ))}
                    </div>
                  )}

                  {item.linkedApp ? (
                    <Link href={`/apps/${encodeURIComponent(item.linkedApp.slug)}`} className="vf-attach-bar">
                      {item.linkedApp.iconUrl && (
                        <img src={item.linkedApp.iconUrl} alt="" className="vf-attach-icon" />
                      )}
                      <span>应用 · {item.linkedApp.name}</span>
                      <ChevronRight size={14} />
                    </Link>
                  ) : firstLink ? (
                    <Link href={`/link-warning?url=${encodeURIComponent(firstLink)}`} className="vf-attach-bar">
                      <ExternalLink size={13} />
                      <span>打开附带链接</span>
                      <ChevronRight size={14} />
                    </Link>
                  ) : null}
                </div>

                {/* 独立进度条（内部监听 timeupdate，避免父组件高频重绘） */}
                <VideoProgressBar
                  getVideo={() => videoRefs.current[item.id] || null}
                  active={idx === activeIndex}
                  isPaused={isPaused}
                  onTogglePlay={() => togglePlay(item.id)}
                />
              </section>
            );
          })}
        </div>
      )}

      {/* 纯净评论抽屉（对齐详情页评论 UI，发送改为极简向上箭头） */}
      {drawerItem && typeof document !== "undefined" && createPortal(
        <div
          className="vf-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="评论"
          onClick={(e) => { if (e.target === e.currentTarget) setDrawerItem(null); }}
        >
          <div className="vf-drawer hk-jelly-expand">
            <header className="vf-drawer-head">
              <strong>评论 ({comments.length || drawerItem.commentCount})</strong>
              <button type="button" className="icon-button" aria-label="关闭" onClick={() => setDrawerItem(null)}>
                <X size={18} />
              </button>
            </header>

            <div className="vf-drawer-scroll">
              {commentsLoading ? (
                <p className="vf-drawer-muted">加载评论中…</p>
              ) : comments.length === 0 ? (
                <p className="vf-drawer-muted">还没有评论，来抢个沙发</p>
              ) : (
                <ul className="vf-comment-list detail-comment-list">
                  {comments.map((c) => {
                    const name = c.profiles?.nickname || "黑卡成员";
                    return (
                      <li key={c.id} className="vf-comment-item detail-comment-row">
                        <span className="vf-comment-avatar" aria-hidden="true">
                          {c.profiles?.avatar_url ? (
                            <img src={c.profiles.avatar_url} alt="" />
                          ) : (
                            name.slice(0, 1)
                          )}
                        </span>
                        <div className="vf-comment-content">
                          <div className="vf-comment-meta">
                            <strong>{name}</strong>
                            <span>{new Date(c.created_at).toLocaleDateString("zh-CN")}</span>
                          </div>
                          <p>{c.body}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <form className="vf-drawer-input" onSubmit={(e) => void submitComment(e)}>
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="写下你的评论…"
                maxLength={500}
              />
              <button
                type="submit"
                className="vf-send-arrow"
                aria-label="发送评论"
                disabled={commentBusy || !commentInput.trim()}
              >
                <ArrowUp size={17} strokeWidth={2.4} />
              </button>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* 官方 SharePanel 通过 Portal 渲染至 document.body，彻底避免弹跳闪烁 */}
      {shareItem && sharePayload && typeof document !== "undefined" && createPortal(
        <div className="vf-share-portal">
          <SharePanel
            open={true}
            target={{ type: "post", id: shareItem.id }}
            payload={sharePayload}
            onClose={closeShare}
            onNotice={showToast}
          />
        </div>,
        document.body,
      )}

      {toast && <div className="vf-toast" role="status">{toast}</div>}
    </div>
  );
}
