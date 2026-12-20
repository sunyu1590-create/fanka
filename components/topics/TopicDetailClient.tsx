"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Eye,
  Heart,
  LayoutGrid,
  List,
  PenSquare,
  Plus,
  Share2,
} from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import {
  formatTopicCount,
  topicHref,
  TOPICS_HUB_HREF,
  type TopicChannelFilter,
  type TopicDetailPayload,
  type TopicEventSummary,
  type TopicSort,
} from "@/lib/topics";
import { TopicIcon } from "@/components/TopicIcon";
import "./topics.css";

const SORT_OPTIONS: { key: TopicSort; label: string }[] = [
  { key: "latest", label: "最新" },
  { key: "hot", label: "最热" },
  { key: "featured", label: "精选" },
];

const CHANNEL_OPTIONS: { key: TopicChannelFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "community", label: "社区" },
  { key: "ai", label: "AI" },
];

export default function TopicDetailClient({
  topicName,
  initialDetail,
}: {
  topicName: string;
  initialDetail: TopicDetailPayload | null;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<TopicDetailPayload | null>(initialDetail);
  const [sort, setSort] = useState<TopicSort>(initialDetail?.sort || "latest");
  const [channel, setChannel] = useState<TopicChannelFilter>(initialDetail?.channel || "all");
  const [layout, setLayout] = useState<"grid" | "single">("grid");
  const [loading, setLoading] = useState(!initialDetail);
  const [loadingMore, setLoadingMore] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [eventBusyId, setEventBusyId] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [toast, setToast] = useState("");
  const [creating, setCreating] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const fetchDetail = useCallback(
    async (
      nextSort: TopicSort,
      nextChannel: TopicChannelFilter,
      page = 1,
      append = false,
    ) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const key = encodeURIComponent(topicName);
        const res = await cloudFetch(
          `/api/v1/topics/${key}?sort=${nextSort}&channel=${nextChannel}&page=${page}&limit=12`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          if (res.status === 404) setDetail(null);
          return;
        }
        const payload = (await res.json()) as { data?: TopicDetailPayload };
        const next = payload?.data;
        if (!next) return;
        setDetail((prev) =>
          append && prev
            ? {
                ...next,
                items: [
                  ...prev.items,
                  ...next.items.filter(
                    (item) => !prev.items.some((existing) => existing.cloudId === item.cloudId),
                  ),
                ],
              }
            : next,
        );
      } catch {
        // Keep current rendered content on transient errors.
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [topicName],
  );

  // Sync auth-specific state (following, joined events) on mount.
  useEffect(() => {
    let alive = true;
    const topicId = initialDetail?.topic.id;
    if (!initialDetail) {
      void fetchDetail("latest", "all", 1, false);
    }
    void cloudFetch("/api/v1/topic-follows", { cache: "no-store" })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 401) {
          setSignedIn(false);
          return;
        }
        if (!res.ok) return;
        setSignedIn(true);
        const payload = await res.json();
        if (topicId && Array.isArray(payload?.data?.items)) {
          const isFollowing = payload.data.items.some(
            (item: { topic_id: number }) => Number(item.topic_id) === topicId,
          );
          setDetail((prev) =>
            prev ? { ...prev, topic: { ...prev.topic, following: isFollowing } } : prev,
          );
        }
      })
      .catch(() => {});

    if (initialDetail?.activeEvents.length) {
      void cloudFetch("/api/v1/topic-events", { cache: "no-store" })
        .then(async (res) => {
          if (!alive || !res.ok) return;
          const payload = await res.json();
          const list = Array.isArray(payload?.data?.items) ? payload.data.items : [];
          const joinedMap = new Map<string, boolean>(
            list.map((ev: { id: string; joined?: boolean }) => [ev.id, Boolean(ev.joined)]),
          );
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  activeEvents: prev.activeEvents.map((ev) => ({
                    ...ev,
                    joined: joinedMap.get(ev.id) ?? ev.joined,
                  })),
                }
              : prev,
          );
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, [fetchDetail, initialDetail]);

  const handleSortChange = (next: TopicSort) => {
    if (next === sort) return;
    setSort(next);
    void fetchDetail(next, channel, 1, false);
  };

  const handleChannelChange = (next: TopicChannelFilter) => {
    if (next === channel) return;
    setChannel(next);
    void fetchDetail(sort, next, 1, false);
  };

  const toggleFollow = async () => {
    if (!detail || followBusy) return;
    if (signedIn === false) {
      showToast("登录后可订阅话题");
      router.push("/?login=1");
      return;
    }
    const next = !detail.topic.following;
    setFollowBusy(true);
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            topic: {
              ...prev.topic,
              following: next,
              followerCount: Math.max(0, prev.topic.followerCount + (next ? 1 : -1)),
            },
          }
        : prev,
    );
    try {
      await cloudRequest("/api/v1/topic-follows", { topicId: detail.topic.id, follow: next });
      setSignedIn(true);
      showToast(next ? `已订阅 #${detail.topic.name}，有新内容会通知你` : "已取消订阅");
    } catch (error) {
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              topic: {
                ...prev.topic,
                following: !next,
                followerCount: Math.max(0, prev.topic.followerCount + (next ? -1 : 1)),
              },
            }
          : prev,
      );
      showToast(error instanceof Error ? error.message : "请先登录后再订阅");
    } finally {
      setFollowBusy(false);
    }
  };

  const toggleEvent = async (event: TopicEventSummary) => {
    if (eventBusyId) return;
    if (signedIn === false) {
      showToast("登录后可参加话题共创");
      router.push("/?login=1");
      return;
    }
    setEventBusyId(event.id);
    try {
      const result = (await cloudRequest("/api/v1/topic-events", { eventId: event.id })) as {
        joined: boolean;
      };
      setSignedIn(true);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              activeEvents: prev.activeEvents.map((item) =>
                item.id === event.id
                  ? {
                      ...item,
                      joined: result.joined,
                      participantCount: Math.max(
                        0,
                        item.participantCount + (result.joined ? 1 : -1),
                      ),
                    }
                  : item,
              ),
            }
          : prev,
      );
      showToast(result.joined ? "已加入共创活动" : "已退出共创活动");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "操作失败，请先登录");
    } finally {
      setEventBusyId(null);
    }
  };

  const shareTopic = async () => {
    const name = detail?.topic.name || topicName;
    const url = typeof window !== "undefined" ? `${window.location.origin}${topicHref(name)}` : "";
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: `#${name} · HEIKA`, url });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard && url) {
        await navigator.clipboard.writeText(url);
        showToast("已复制话题链接");
      }
    } catch {
      if (url) showToast("已取消分享");
    }
  };

  const createMissingTopic = async () => {
    setCreating(true);
    try {
      await cloudRequest("/api/v1/topics", { name: topicName });
      showToast(`已创建 #${topicName}`);
      void fetchDetail("latest", "all", 1, false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "创建失败，请先登录");
    } finally {
      setCreating(false);
    }
  };

  const composeHref = `/?compose=1&topic=${encodeURIComponent(detail?.topic.name || topicName)}`;

  if (!detail && !loading) {
    return (
      <div className="hk-topic-shell">
        <header className="hk-topic-topbar">
          <div className="hk-topic-topbar-inner">
            <div className="hk-topic-nav-left">
              <Link href={TOPICS_HUB_HREF} className="hk-topic-back">
                <ArrowLeft size={16} />
                <span>话题广场</span>
              </Link>
            </div>
          </div>
        </header>
        <main className="hk-topic-container" style={{ paddingTop: 48 }}>
          <div className="hk-topic-empty">
            <TopicIcon name={topicName} size="hero" variant="badge" />
            <strong style={{ fontSize: 18, color: "var(--ink)" }}>#{topicName}</strong>
            <span>该话题暂未创建</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <button
                type="button"
                className="hk-topic-btn hk-topic-btn--primary"
                disabled={creating}
                onClick={() => void createMissingTopic()}
              >
                <Plus size={15} />
                <span>{creating ? "创建中…" : "创建此话题"}</span>
              </button>
              <Link href={TOPICS_HUB_HREF} className="hk-topic-btn">
                浏览全部话题
              </Link>
            </div>
          </div>
        </main>
        {toast && (
          <div className="hk-topic-toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>
    );
  }

  const topic = detail?.topic;
  const hasMore = Boolean(detail && detail.items.length < detail.total);

  return (
    <div className="hk-topic-shell">
      <header className="hk-topic-topbar">
        <div className="hk-topic-topbar-inner">
          <div className="hk-topic-nav-left">
            <button
              type="button"
              className="hk-topic-back"
              onClick={() => {
                if (typeof window !== "undefined" && window.history.length > 1) {
                  router.back();
                } else {
                  router.push(TOPICS_HUB_HREF);
                }
              }}
            >
              <ArrowLeft size={16} />
              <span>返回</span>
            </button>
            <span className="hk-topic-topbar-title">
              <TopicIcon
                name={topic?.name || topicName}
                iconKey={topic?.iconKey}
                size="sm"
                variant="inline"
              />
              <span>{topic?.name || topicName}</span>
            </span>
          </div>
          <div className="hk-topic-nav-right">
            <Link href={TOPICS_HUB_HREF} className="hk-topic-btn">
              广场
            </Link>
            <button
              type="button"
              className="hk-topic-btn hk-topic-btn--icon"
              aria-label="分享话题"
              onClick={() => void shareTopic()}
            >
              <Share2 size={15} />
            </button>
          </div>
        </div>
      </header>

      <main className="hk-topic-container">
        {topic && (
          <section className="hk-topic-hero" aria-label="话题信息">
            <div className="hk-topic-hero-main">
              <TopicIcon name={topic.name} iconKey={topic.iconKey} size="hero" variant="badge" />
              <div className="hk-topic-hero-copy">
                <div className="hk-topic-hero-title-row">
                  <h1>{topic.name}</h1>
                  {topic.isCustom && <span className="hk-topic-tag-chip">自定义</span>}
                </div>
                {topic.description && !topic.isCustom && (
                  <p className="hk-topic-hero-desc">{topic.description}</p>
                )}
                <div className="hk-topic-stats">
                  <span>
                    <strong>{formatTopicCount(topic.postCount)}</strong>篇内容
                  </span>
                  <span>
                    <strong>{formatTopicCount(topic.participantCount)}</strong>位创作者
                  </span>
                  <span>
                    <strong>{formatTopicCount(topic.followerCount)}</strong>人订阅
                  </span>
                </div>
              </div>
            </div>

            <div className="hk-topic-hero-actions">
              <button
                type="button"
                className={`hk-topic-btn${topic.following ? "" : " hk-topic-btn--primary"}`}
                aria-pressed={topic.following}
                disabled={followBusy}
                onClick={() => void toggleFollow()}
              >
                {topic.following ? <BellRing size={15} /> : <Bell size={15} />}
                <span>{topic.following ? "已订阅" : "订阅"}</span>
              </button>
              <Link href={composeHref} className="hk-topic-btn">
                <PenSquare size={15} />
                <span>参与发布</span>
              </Link>
            </div>
          </section>
        )}

        {detail && detail.activeEvents.length > 0 && (
          <section className="hk-topic-events" aria-label="话题共创活动">
            {detail.activeEvents.map((event) => (
              <article key={event.id} className="hk-topic-event-card">
                <div className="hk-topic-event-copy">
                  <span className="hk-topic-event-kicker">
                    <CalendarClock size={12} />
                    共创活动 · 截止 {new Date(event.endsAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}
                  </span>
                  <strong>{event.title}</strong>
                  <small>
                    {formatTopicCount(event.participantCount)} 人参加 · {formatTopicCount(event.postCount)} 篇投稿
                  </small>
                </div>
                <div style={{ display: "flex", gap: 8, flex: "none" }}>
                  <button
                    type="button"
                    className={`hk-topic-btn${event.joined ? "" : " hk-topic-btn--primary"}`}
                    disabled={eventBusyId === event.id}
                    onClick={() => void toggleEvent(event)}
                  >
                    {event.joined ? <Check size={14} /> : <Plus size={14} />}
                    <span>{event.joined ? "已加入" : "加入共创"}</span>
                  </button>
                  {event.joined && (
                    <Link href={composeHref} className="hk-topic-btn hk-topic-btn--primary">
                      去创作
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}

        {detail && (detail.topCreators.length > 0 || detail.relatedTopics.length > 0) && (
          <section
            className={`hk-topic-meta-strip${
              detail.topCreators.length && detail.relatedTopics.length ? "" : " is-single"
            }`}
          >
            {detail.topCreators.length > 0 && (
              <div className="hk-topic-strip-group">
                <span className="hk-topic-strip-label">活跃</span>
                <div className="hk-topic-avatars">
                  {detail.topCreators.map((creator) => (
                    <Link
                      key={creator.id}
                      href={`/u/${creator.id}`}
                      className="hk-topic-creator"
                    >
                      {creator.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={creator.avatar} alt="" />
                      ) : (
                        <span className="hk-topic-creator-fallback">
                          {(creator.nickname || "黑").slice(0, 1)}
                        </span>
                      )}
                      <span>{creator.nickname}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {detail.relatedTopics.length > 0 && (
              <div className="hk-topic-strip-group">
                <span className="hk-topic-strip-label">相关</span>
                <div className="hk-topic-related">
                  {detail.relatedTopics.map((rel) => (
                    <Link key={rel.id} href={topicHref(rel.name)} className="hk-topic-chip">
                      <TopicIcon name={rel.name} iconKey={rel.iconKey} size="xs" variant="inline" />
                      <span>{rel.name}</span>
                      <small>{formatTopicCount(rel.postCount)}</small>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <div className="hk-topic-toolbar">
          <div className="hk-topic-tabs" role="tablist" aria-label="排序方式">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                role="tab"
                aria-selected={sort === option.key}
                className={`hk-topic-tab${sort === option.key ? " is-active" : ""}`}
                onClick={() => handleSortChange(option.key)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="hk-topic-filters">
            {CHANNEL_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={channel === opt.key}
                className={`hk-topic-seg-btn${channel === opt.key ? " is-active" : ""}`}
                onClick={() => handleChannelChange(opt.key)}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              className="hk-topic-seg-btn"
              aria-label={layout === "grid" ? "切换为单列" : "切换为网格"}
              onClick={() => setLayout((cur) => (cur === "grid" ? "single" : "grid"))}
            >
              {layout === "grid" ? <List size={15} /> : <LayoutGrid size={15} />}
            </button>
          </div>
        </div>

        {loading && !detail?.items.length ? (
          <div className="hk-topic-empty">正在加载内容…</div>
        ) : detail && detail.items.length > 0 ? (
          <>
            <div className={`hk-topic-grid${layout === "single" ? " is-single" : ""}`}>
              {detail.items.map((post) => {
                const thumb = post.thumbnailImages?.[0] || post.image || post.imageRetina;
                return (
                  <Link key={post.cloudId} href={`/p/${post.id}`} className="hk-topic-post-card">
                    <div className="hk-topic-post-media">
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumb} alt={post.title} loading="lazy" />
                      ) : (
                        <div className="hk-topic-post-cover-text">{post.cover || post.title}</div>
                      )}
                    </div>
                    <div className="hk-topic-post-body">
                      <h2 className="hk-topic-post-title">{post.title}</h2>
                      <div className="hk-topic-post-meta">
                        <span className="hk-topic-post-author">{post.author || "黑卡用户"}</span>
                        <span className="hk-topic-post-metrics">
                          {typeof post.likeCount === "number" && post.likeCount > 0 && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <Heart size={11} />
                              {formatTopicCount(post.likeCount)}
                            </span>
                          )}
                          {typeof post.viewCount === "number" && post.viewCount > 0 && (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <Eye size={11} />
                              {formatTopicCount(post.viewCount)}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {hasMore && (
              <div className="hk-topic-load-more">
                <button
                  type="button"
                  className="hk-topic-btn"
                  disabled={loadingMore}
                  onClick={() => void fetchDetail(sort, channel, detail.page + 1, true)}
                >
                  {loadingMore ? "加载中…" : "加载更多"}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="hk-topic-empty">
            <TopicIcon
              name={topic?.name || topicName}
              iconKey={topic?.iconKey}
              size="lg"
              variant="badge"
            />
            <span>该话题下暂无公开内容</span>
            <Link href={composeHref} className="hk-topic-btn hk-topic-btn--primary">
              <PenSquare size={14} />
              <span>发布第一篇</span>
            </Link>
          </div>
        )}
      </main>

      {toast && (
        <div className="hk-topic-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
