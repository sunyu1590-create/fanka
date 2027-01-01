"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import {
  ArrowLeft,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Eye,
  Heart,
  ImagePlus,
  LayoutGrid,
  List,
  PenSquare,
  Plus,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";
import SharePanel from "@/components/SharePanel";
import SharePosterSheet from "@/components/SharePosterSheet";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import {
  formatTopicCount,
  getTopicAmbientAccent,
  TOPIC_COVER_PRESETS,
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
  const [shareOpen, setShareOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [coverCandidates, setCoverCandidates] = useState<{ postId: string; title: string; coverUrl: string }[]>([]);
  const [coverDesc, setCoverDesc] = useState(initialDetail?.topic.description || "");
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverTab, setCoverTab] = useState<"post" | "preset">("post");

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

  const shareTopic = () => {
    setShareOpen(true);
  };

  const openCoverEditor = async () => {
    if (!detail?.topic.canEditCover) return;
    setCoverDesc(detail.topic.description || "");
    setCoverOpen(true);
    try {
      const res = await cloudFetch(`/api/v1/topics/${encodeURIComponent(detail.topic.name)}/cover`, { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json?.data?.candidates)) {
        setCoverCandidates(json.data.candidates);
        if (!json.data.candidates.length) setCoverTab("preset");
      }
    } catch {}
  };

  const applyCoverJson = async (body: Record<string, unknown>) => {
    if (!detail) return;
    setCoverBusy(true);
    try {
      const saved = (await cloudRequest(`/api/v1/topics/${detail.topic.id}/cover`, body)) as {
        coverUrl?: string | null;
        accent?: string | null;
        templateId?: string | null;
        description?: string | null;
      };
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              topic: {
                ...prev.topic,
                coverUrl: saved.coverUrl ?? null,
                coverAccent: saved.accent ?? null,
                coverTemplateId: saved.templateId ?? null,
                description: saved.description ?? "",
              },
            }
          : prev,
      );
      showToast("话题装扮已更新");
      setCoverOpen(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "保存失败");
    } finally {
      setCoverBusy(false);
    }
  };

  const uploadCoverFile = async (file: File) => {
    if (!detail) return;
    setCoverBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      if (coverDesc.trim()) form.append("description", coverDesc.trim());
      const res = await cloudFetch(`/api/v1/topics/${detail.topic.id}/cover`, { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "上传失败");
      const saved = json.data || {};
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              topic: {
                ...prev.topic,
                coverUrl: saved.coverUrl ?? null,
                coverAccent: saved.accent ?? null,
                coverTemplateId: null,
                description: saved.description ?? prev.topic.description,
              },
            }
          : prev,
      );
      showToast("封面已上传");
      setCoverOpen(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "上传失败");
    } finally {
      setCoverBusy(false);
    }
  };

  const resetCover = async () => {
    if (!detail) return;
    setCoverBusy(true);
    try {
      const res = await cloudFetch(`/api/v1/topics/${detail.topic.id}/cover`, { method: "DELETE" });
      if (!res.ok) throw new Error("重置失败");
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              topic: { ...prev.topic, coverUrl: null, coverAccent: null, coverTemplateId: null, description: "" },
            }
          : prev,
      );
      showToast("已恢复默认氛围");
      setCoverOpen(false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "重置失败");
    } finally {
      setCoverBusy(false);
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
          <HeikaPageMotion variant="push">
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
          </HeikaPageMotion>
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
              onClick={() => goBack(router, TOPICS_HUB_HREF, { dir: "pop" })}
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
            {topic?.canEditCover && (
              <button
                type="button"
                className="hk-topic-btn hk-topic-btn--icon"
                aria-label="自定义封面"
                onClick={() => void openCoverEditor()}
              >
                <ImagePlus size={15} />
              </button>
            )}
            <button
              type="button"
              className="hk-topic-btn hk-topic-btn--icon"
              aria-label="分享话题"
              onClick={shareTopic}
            >
              <Share2 size={15} />
            </button>
          </div>
        </div>
      </header>

      <HeikaPageMotion variant="push">
      {topic && (() => {
        const accentHex = getTopicAmbientAccent(topic.iconKey, topic.coverAccent);
        const preset = TOPIC_COVER_PRESETS.find((item) => item.id === topic.coverTemplateId);
        return (
          <div className="hk-topic-ambient-wrap">
            <div className="hk-topic-container hk-topic-hero-container">
              <section className="hk-topic-hero hk-topic-hero--card" aria-label="话题信息">
                <div
                  className="hk-topic-ambient-bg"
                  style={{
                    background: topic.coverUrl
                      ? undefined
                      : preset
                        ? preset.gradient
                        : `radial-gradient(ellipse 85% 95% at 12% 0%, ${accentHex}40 0%, transparent 62%), radial-gradient(ellipse 70% 85% at 92% 10%, ${accentHex}24 0%, transparent 60%)`,
                  }}
                >
                  {topic.coverUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={topic.coverUrl} alt="" />
                  )}
                </div>
                <div className="hk-topic-ambient-scrim" />
                <div className="hk-topic-hero-inner">
                  <div className="hk-topic-hero-main">
                    <TopicIcon name={topic.name} iconKey={topic.iconKey} size="hero" variant="badge" />
                    <div className="hk-topic-hero-copy">
                      <div className="hk-topic-hero-title-row">
                        <h1>{topic.name}</h1>
                        {topic.isCustom && <span className="hk-topic-tag-chip">自定义</span>}
                      </div>
                      {topic.description ? (
                        <p className="hk-topic-hero-desc">{topic.description}</p>
                      ) : null}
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
                      {topic.following ? <BellRing size={14} /> : <Bell size={14} />}
                      <span>{topic.following ? "已订阅" : "订阅"}</span>
                    </button>
                    <Link href={composeHref} className="hk-topic-btn">
                      <PenSquare size={14} />
                      <span>参与发布</span>
                    </Link>
                    <button
                      type="button"
                      className="hk-topic-btn hk-topic-btn--icon"
                      aria-label="生成海报"
                      title="生成海报"
                      onClick={() => setPosterOpen(true)}
                    >
                      <ImagePlus size={15} />
                    </button>
                  </div>
                </div>
              </section>
            </div>
          </div>
        );
      })()}

      <main className="hk-topic-container">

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
      </HeikaPageMotion>

      {topic && (
        <SharePanel
          open={shareOpen}
          target={{ type: "topic", id: String(topic.id) }}
          payload={{
            title: `#${topic.name}`,
            blurb: `${formatTopicCount(topic.postCount)} 篇内容 · ${formatTopicCount(topic.followerCount)} 人订阅`,
            tag: "话题",
            url: typeof window !== "undefined" ? `${window.location.origin}${topicHref(topic.name)}` : topicHref(topic.name),
            text: `来黑卡看看话题 #${topic.name}`,
            cover: topic.coverUrl || undefined,
            source: "黑卡 HEIKA · 话题",
          }}
          onClose={() => setShareOpen(false)}
          onNotice={showToast}
        />
      )}

      {topic && (
        <SharePosterSheet
          open={posterOpen}
          input={{
            kindLabel: "HEIKA · 话题",
            title: `#${topic.name}`,
            subtitle: topic.description || "围绕这个话题，发现新的内容与观察。",
            author: "黑卡话题广场",
            url: typeof window !== "undefined" ? `${window.location.origin}${topicHref(topic.name)}` : `https://heika.cloud${topicHref(topic.name)}`,
            coverUrl: topic.coverUrl || undefined,
            stats: [
              { label: "内容", value: formatTopicCount(topic.postCount) },
              { label: "参与", value: formatTopicCount(topic.participantCount) },
              { label: "订阅", value: formatTopicCount(topic.followerCount) },
            ],
          }}
          defaultTemplate={topic.coverUrl ? "fusion" : "showcase"}
          onClose={() => setPosterOpen(false)}
          onNotice={showToast}
        />
      )}

      {coverOpen && topic && (
        <div className="hk-topic-cover-sheet-backdrop" onClick={() => setCoverOpen(false)}>
          <div className="hk-topic-cover-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="hk-topic-cover-head">
              <strong>自定义话题封面</strong>
              <button type="button" className="hk-topic-btn hk-topic-btn--icon" style={{ height: 30, width: 30 }} onClick={() => setCoverOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="hk-topic-tabs" style={{ width: "fit-content" }}>
              <button type="button" className={`hk-topic-tab${coverTab === "post" ? " is-active" : ""}`} onClick={() => setCoverTab("post")}>作品图</button>
              <button type="button" className={`hk-topic-tab${coverTab === "preset" ? " is-active" : ""}`} onClick={() => setCoverTab("preset")}>预设氛围</button>
            </div>

            {coverTab === "post" ? (
              coverCandidates.length ? (
                <div className="hk-topic-cover-candidates">
                  {coverCandidates.map((cand) => (
                    <button
                      key={cand.postId}
                      type="button"
                      className="hk-topic-cover-cand"
                      disabled={coverBusy}
                      onClick={() => void applyCoverJson({ mode: "post", postId: cand.postId, coverUrl: cand.coverUrl, description: coverDesc })}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={cand.coverUrl} alt={cand.title} />
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: "var(--muted)" }}>话题下暂无可用图片，可直接上传或选预设。</div>
              )
            ) : (
              <div className="hk-topic-cover-presets">
                {TOPIC_COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="hk-topic-cover-preset"
                    style={{ background: preset.gradient }}
                    disabled={coverBusy}
                    onClick={() => void applyCoverJson({ mode: "preset", templateId: preset.id, accent: preset.accent, description: coverDesc })}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              className="hk-topic-cover-input"
              placeholder="可选：一句话简介（留空不显示）"
              maxLength={120}
              value={coverDesc}
              onChange={(event) => setCoverDesc(event.target.value)}
            />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <label className="hk-topic-btn" style={{ cursor: coverBusy ? "not-allowed" : "pointer" }}>
                <ImagePlus size={14} />
                <span>上传图片</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  disabled={coverBusy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadCoverFile(file);
                    event.target.value = "";
                  }}
                />
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="hk-topic-btn" disabled={coverBusy} onClick={() => void resetCover()}>
                  <RotateCcw size={13} />
                  <span>默认</span>
                </button>
                <button
                  type="button"
                  className="hk-topic-btn hk-topic-btn--primary"
                  disabled={coverBusy}
                  onClick={() => void applyCoverJson({ mode: "meta", description: coverDesc })}
                >
                  保存简介
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="hk-topic-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
