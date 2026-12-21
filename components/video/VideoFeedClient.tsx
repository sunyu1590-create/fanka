"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  ChevronRight,
  ExternalLink,
  Heart,
  MessageCircle,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Send,
  Share2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import SharePanel from "@/components/SharePanel";
import { MarkdownContent } from "@/components/MarkdownContent";
import { LinkedAppsStrip } from "@/components/apps/LinkedAppsStrip";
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
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return String(Math.max(0, n));
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function VideoFeedClient({ initialItems }: { initialItems: VideoFeedItem[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startId = searchParams.get("start") || "";

  const [items, setItems] = useState<VideoFeedItem[]>(initialItems);
  const [loading, setLoading] = useState(initialItems.length === 0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
  const [progressMap, setProgressMap] = useState<Record<string, { cur: number; dur: number }>>({});
  const [toast, setToast] = useState("");

  // 官方分享面板
  const [shareItem, setShareItem] = useState<VideoFeedItem | null>(null);

  // 「先正文后评论」抽屉
  const [drawerItem, setDrawerItem] = useState<VideoFeedItem | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2400);
  }, []);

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

  // 根据滚动位置切换当前活跃视频（iOS 吸附手感）
  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.clientHeight) return;
    const next = Math.round(el.scrollTop / el.clientHeight);
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    if (clamped !== activeIndex) setActiveIndex(clamped);
  }, [activeIndex, items.length]);

  // 只播放当前活跃项，其余暂停归位
  useEffect(() => {
    items.forEach((item, idx) => {
      const vid = videoRefs.current[item.id];
      if (!vid) return;
      vid.muted = muted;
      if (idx === activeIndex && !pausedMap[item.id]) {
        void vid.play().catch(() => {
          vid.muted = true;
          void vid.play().catch(() => {});
        });
      } else {
        vid.pause();
      }
    });
  }, [activeIndex, items, muted, pausedMap]);

  // 页面切后台自动静音暂停
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        Object.values(videoRefs.current).forEach((v) => v?.pause());
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const togglePlay = (id: string) => {
    setPausedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
    if (!drawerItem || commentBusy || !commentInput.trim()) return;
    setCommentBusy(true);
    try {
      await cloudRequest(`/api/v1/posts/${encodeURIComponent(drawerItem.id)}/comments`, {
        body: commentInput.trim(),
      });
      setCommentInput("");
      await openDrawer(drawerItem);
      showToast("评论已发布");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "请先登录后再评论");
    } finally {
      setCommentBusy(false);
    }
  };

  const openMiniPlayer = (item: VideoFeedItem) => {
    // 严格复用全站统一自研媒体查看器（含悬浮小窗）
    openMediaViewer({
      items: [{ url: item.videoUrl, type: "video", poster: item.posterUrl || undefined, title: item.title }],
      index: 0,
      group: "video-feed",
    });
  };

  const extractFirstLink = (body: string): string | null => {
    const m = body.match(/https?:\/\/[^\s)>"']+/i);
    return m ? m[0] : null;
  };

  return (
    <div className="vf-root" role="application" aria-label="黑卡视频模式">
      {/* 顶栏悬浮导航（无弹幕，极简玻璃） */}
      <header className="vf-topbar">
        <button type="button" className="vf-glass-circle" aria-label="返回" onClick={() => router.back()}>
          <ArrowLeft size={18} />
        </button>
        <div className="vf-topbar-pill">
          <Link href="/" className="vf-topbar-tab">首页</Link>
          <span className="vf-topbar-tab is-active">视频</span>
        </div>
        <button type="button" className="vf-glass-circle" aria-label={muted ? "取消静音" : "静音"} onClick={() => setMuted((v) => !v)}>
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
      </header>

      {loading ? (
        <div className="vf-empty hk-shimmer">正在加载视频流…</div>
      ) : items.length === 0 ? (
        <div className="vf-empty">
          <p>暂无已发布的视频作品</p>
          <Link href="/" className="soft-button">返回首页</Link>
        </div>
      ) : (
        <div ref={scrollerRef} className="vf-scroller" onScroll={handleScroll}>
          {items.map((item, idx) => {
            const shouldMountVideo = Math.abs(idx - activeIndex) <= 1;
            const isPaused = Boolean(pausedMap[item.id]);
            const prog = progressMap[item.id] || { cur: 0, dur: 0 };
            const pct = prog.dur > 0 ? Math.min(100, (prog.cur / prog.dur) * 100) : 0;
            const liked = Boolean(likedMap[item.id]);
            const saved = Boolean(savedMap[item.id]);
            const firstLink = extractFirstLink(item.body);

            return (
              <section key={item.id} className="vf-slide" aria-label={item.title || "视频"}>
                {/* 背景同帧氛围模糊（横屏居中时消除黑边） */}
                {item.posterUrl && (
                  <img src={item.posterUrl} alt="" className="vf-ambient" aria-hidden="true" />
                )}

                {/* 底层视频画面（无浏览器原生 controls，无 requestFullscreen） */}
                <div className="vf-stage" onClick={() => togglePlay(item.id)}>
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
                      onTimeUpdate={(e) => {
                        if (idx !== activeIndex) return;
                        const v = e.currentTarget;
                        setProgressMap((prev) => ({
                          ...prev,
                          [item.id]: { cur: v.currentTime || 0, dur: v.duration || 0 },
                        }));
                      }}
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

                {/* 右侧竖排操作栏（抖音布局 + 按压膨大，无弹幕） */}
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

                  <button type="button" className="vf-rail-btn" aria-label="正文与评论" onClick={() => void openDrawer(item)}>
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

                  {/* 严格调用黑卡官方分享面板 */}
                  <button type="button" className="vf-rail-btn" aria-label="分享" onClick={() => setShareItem(item)}>
                    <Share2 size={23} />
                    <span>分享</span>
                  </button>

                  <button type="button" className="vf-rail-btn" aria-label="小窗播放" onClick={() => openMiniPlayer(item)}>
                    <PictureInPicture2 size={21} />
                    <span>小窗</span>
                  </button>
                </aside>

                {/* 左下角极简信息区（无弹幕；点击标题展开正文+评论抽屉） */}
                <div className="vf-meta">
                  <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                    @{item.authorName}
                  </Link>
                  <button type="button" className="vf-title-btn" onClick={() => void openDrawer(item)}>
                    <strong>{item.title || "查看正文与评论"}</strong>
                  </button>
                  {item.topics.length > 0 && (
                    <div className="vf-topics">
                      {item.topics.map((t) => (
                        <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                      ))}
                    </div>
                  )}

                  {/* 关联应用 / 链接紧凑胶囊（取代抖音「相关搜索」） */}
                  {item.linkedApp ? (
                    <Link href={`/apps/${encodeURIComponent(item.linkedApp.slug)}`} className="vf-attach-bar">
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

                {/* 底部超细可拖拽进度条 */}
                <div className="vf-progress-wrap">
                  <div className="vf-progress-track">
                    <div className="vf-progress-fill" style={{ width: `${pct}%` }} />
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, prog.dur)}
                      step={0.1}
                      value={prog.cur}
                      aria-label="播放进度"
                      onChange={(e) => {
                        const v = videoRefs.current[item.id];
                        const nextTime = Number(e.target.value);
                        if (v) v.currentTime = nextTime;
                      }}
                    />
                  </div>
                  <button type="button" className="vf-time-chip" onClick={() => togglePlay(item.id)}>
                    {isPaused ? <Play size={11} /> : <Pause size={11} />}
                    <span>{fmtTime(prog.cur)} / {fmtTime(prog.dur)}</span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* 「先正文后评论」抽屉（严格遵守顺序要求） */}
      {drawerItem && (
        <div
          className="vf-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="正文与评论"
          onClick={(e) => { if (e.target === e.currentTarget) setDrawerItem(null); }}
        >
          <div className="vf-drawer hk-jelly-expand">
            <header className="vf-drawer-head">
              <strong>@{drawerItem.authorName}</strong>
              <button type="button" className="icon-button" aria-label="关闭" onClick={() => setDrawerItem(null)}>
                <X size={18} />
              </button>
            </header>

            <div className="vf-drawer-scroll">
              {/* 第一部分：用户正文 + 关联应用 */}
              <article className="vf-drawer-body">
                {drawerItem.title && <h3>{drawerItem.title}</h3>}
                {drawerItem.body ? (
                  <MarkdownContent source={drawerItem.body} />
                ) : (
                  <p className="vf-drawer-muted">作者未填写额外正文</p>
                )}
                <LinkedAppsStrip postId={drawerItem.id} />
              </article>

              <hr className="vf-drawer-divider" />

              {/* 第二部分：评论内容 */}
              <section className="vf-drawer-comments" aria-label="评论列表">
                <div className="vf-comments-head">
                  <strong>评论 ({comments.length || drawerItem.commentCount})</strong>
                </div>
                {commentsLoading ? (
                  <p className="vf-drawer-muted">加载评论中…</p>
                ) : comments.length === 0 ? (
                  <p className="vf-drawer-muted">还没有评论，来抢个沙发</p>
                ) : (
                  <ul className="vf-comment-list">
                    {comments.map((c) => (
                      <li key={c.id} className="vf-comment-item">
                        <div className="vf-comment-meta">
                          <strong>{c.profiles?.nickname || "用户"}</strong>
                          <span>{new Date(c.created_at).toLocaleDateString("zh-CN")}</span>
                        </div>
                        <p>{c.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <form className="vf-drawer-input" onSubmit={(e) => void submitComment(e)}>
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="写下评论…"
                maxLength={500}
              />
              <button type="submit" className="primary-button" disabled={commentBusy || !commentInput.trim()}>
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 严格复用黑卡官方 SharePanel */}
      {shareItem && (
        <SharePanel
          open={Boolean(shareItem)}
          target={{ type: "post", id: shareItem.id }}
          payload={{
            title: shareItem.title || "黑卡视频",
            blurb: shareItem.body.slice(0, 80),
            tag: "视频",
            url: typeof window !== "undefined" ? `${window.location.origin}/videos?start=${encodeURIComponent(shareItem.id)}` : `https://moonclean.shop/videos?start=${encodeURIComponent(shareItem.id)}`,
            text: shareItem.title || "来看看这条黑卡视频",
            cover: shareItem.posterUrl || undefined,
            source: "黑卡 HEIKA · 视频",
          }}
          onClose={() => setShareItem(null)}
          onNotice={showToast}
        />
      )}

      {toast && <div className="vf-toast" role="status">{toast}</div>}
    </div>
  );
}
