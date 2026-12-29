"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AtSign, Award, BarChart3, Bell, BellRing, BookOpenText, Bookmark, CheckCheck, ChevronRight, Hash, Heart, MessageCircle, Reply, ShieldCheck, Sparkles, TrendingUp, UserRound, Zap } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { guardedHref } from "./MarkdownContent";
import type { Post } from "@/lib/content";
import "./notifications.css";

type NotificationType = "creator_post" | "topic_post" | "series_post" | "series_urge" | "comment" | "reply" | "mention" | "moderation" | "system_announcement" | "help_resolved" | "help_expiring_24h" | "help_expiring_2h" | "help_expired" | "post_rejected" | "appeal_result" | "app_linked" | "explore_arcade" | "like" | "bookmark" | "creator_incentive" | "creator_daily" | "fan_milestone" | "post_milestone";
type NotificationCategory = "creator" | "interaction" | "system";
type PosterParams = {
  mode?: "fan_milestone" | "post_milestone";
  milestoneId?: string;
  postId?: string;
  metric?: string;
  threshold?: number;
  valueAtTrigger?: number;
  achievedAt?: string;
  badgeLabel?: string;
};
type Item = {
  id: string;
  notification_type: NotificationType;
  category?: NotificationCategory | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown> | null;
  posterMode?: "fan_milestone" | "post_milestone" | null;
  posterParams?: PosterParams | null;
  title: string;
  body?: string | null;
  image_url?: string | null;
  action_label?: string | null;
  actionLabel?: string | null;
  action_url?: string | null;
  actionUrl?: string | null;
  created_at: string;
  read_at: string | null;
  post_id: string | null;
  actor: { nickname: string; avatar_url?: string | null } | null;
  post: Post | null;
};
type FilterKey = "all" | "unread" | "creator" | "social";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "全部" },
  { key: "unread", label: "未读" },
  { key: "creator", label: "创作者" },
  { key: "social", label: "互动" },
];

const CREATOR_TYPES = new Set<string>(["creator_incentive", "creator_daily", "fan_milestone", "post_milestone"]);
const SOCIAL_TYPES = new Set(["creator_post", "topic_post", "series_post", "series_urge", "comment", "reply", "mention", "like", "bookmark", "app_linked", "explore_arcade"]);
const MODERATION_TYPES = new Set(["moderation", "post_rejected", "appeal_result", "help_resolved", "help_expiring_24h", "help_expiring_2h", "help_expired"]);

function inFilter(item: Item, filter: FilterKey) {
  if (filter === "all") return true;
  if (filter === "unread") return !item.read_at;
  if (filter === "creator") return item.category === "creator" || CREATOR_TYPES.has(item.notification_type);
  return item.category === "interaction" || (!CREATOR_TYPES.has(item.notification_type) && item.category !== "creator" && SOCIAL_TYPES.has(item.notification_type));
}

function buildMilestonePosterUrl(item: Item): string {
  const direct = (item.actionUrl || item.action_url || "").trim();
  if (direct.startsWith("/explore/poster")) {
    return direct;
  }
  const meta = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
  const pp = item.posterParams || {};
  const params = new URLSearchParams();
  if (item.notification_type === "fan_milestone" || item.posterMode === "fan_milestone") {
    params.set("mode", "fan_milestone");
    const milestoneId = pp.milestoneId || (typeof meta.milestoneId === "string" ? meta.milestoneId : (typeof item.entity_id === "string" ? item.entity_id : ""));
    if (milestoneId) params.set("milestoneId", milestoneId);
    const threshold = pp.threshold ?? (meta.threshold !== undefined && meta.threshold !== null ? Number(meta.threshold) : undefined);
    if (threshold && Number.isFinite(threshold)) params.set("threshold", String(threshold));
  } else {
    params.set("mode", "post_milestone");
    const milestoneId = pp.milestoneId || (typeof meta.milestoneId === "string" ? meta.milestoneId : "");
    const postId = pp.postId || (typeof meta.postId === "string" ? meta.postId : (item.post_id || ""));
    const metric = pp.metric || (typeof meta.metric === "string" ? meta.metric : "");
    if (milestoneId) params.set("milestoneId", milestoneId);
    if (postId) params.set("postId", postId);
    if (metric) params.set("metric", metric);
    const threshold = pp.threshold ?? (meta.threshold !== undefined && meta.threshold !== null ? Number(meta.threshold) : undefined);
    if (threshold && Number.isFinite(threshold)) params.set("threshold", String(threshold));
  }
  return `/explore/poster?${params.toString()}`;
}

function TypeIcon({ type }: { type: Item["notification_type"] }) {
  if (type === "creator_incentive") return <Zap size={16} />;
  if (type === "creator_daily") return <BarChart3 size={16} />;
  if (type === "fan_milestone") return <Award size={16} />;
  if (type === "post_milestone") return <TrendingUp size={16} />;
  if (type === "creator_post") return <UserRound size={17} />;
  if (type === "topic_post") return <Hash size={17} />;
  if (type === "series_post") return <BookOpenText size={17} />;
  if (type === "series_urge") return <BellRing size={17} />;
  if (type === "moderation" || type === "post_rejected" || type === "appeal_result") return <ShieldCheck size={17} />;
  if (type === "system_announcement" || type === "help_resolved" || type === "help_expiring_24h" || type === "help_expiring_2h" || type === "help_expired" || type === "app_linked") return <Bell size={17} />;
  if (type === "explore_arcade") return <Sparkles size={17} />;
  if (type === "reply") return <Reply size={17} />;
  if (type === "mention") return <AtSign size={17} />;
  if (type === "like") return <Heart size={17} />;
  if (type === "bookmark") return <Bookmark size={17} />;
  return <MessageCircle size={17} />;
}

function typeLabel(type: Item["notification_type"]) {
  if (type === "creator_incentive") return "创作者激励";
  if (type === "creator_daily") return "创作者日报";
  if (type === "fan_milestone") return "粉丝里程碑";
  if (type === "post_milestone") return "作品里程碑";
  if (type === "system_announcement") return "官方公告";
  if (type === "creator_post") return "发布了新内容";
  if (type === "topic_post") return "话题新内容";
  if (type === "series_post") return "系列更新";
  if (type === "series_urge") return "催更提醒";
  if (type === "reply") return "回复了你";
  if (type === "mention") return "提到了你";
  if (type === "moderation") return "审核结果";
  if (type === "post_rejected") return "AI 质量审核";
  if (type === "appeal_result") return "申诉结果";
  if (type === "help_resolved") return "求助已解决";
  if (type === "help_expiring_24h" || type === "help_expiring_2h") return "求助到期提醒";
  if (type === "help_expired") return "求助已归档";
  if (type === "app_linked") return "应用已关联";
  if (type === "explore_arcade") return "探索乐园";
  if (type === "like") return "赞了你的作品";
  if (type === "bookmark") return "收藏了你的作品";
  return "评论了你的内容";
}

function actorLabel(item: Item) {
  if (CREATOR_TYPES.has(item.notification_type)) return "创作者中心";
  if (item.notification_type === "system_announcement") return "黑卡官方";
  if (item.notification_type === "explore_arcade") return "探索乐园";
  if (MODERATION_TYPES.has(item.notification_type)) return "黑卡审核";
  return item.actor?.nickname || "黑卡社区";
}

function startOfDay(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function groupLabel(createdAt: string) {
  const time = new Date(createdAt).getTime();
  const today = startOfDay(new Date());
  const diff = Math.round((today - startOfDay(createdAt)) / 86400000);
  if (Number.isFinite(diff) && diff === 0) return "今天";
  if (Number.isFinite(diff) && diff === 1) return "昨天";
  return new Date(createdAt).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
}

function timeLabel(createdAt: string) {
  const date = new Date(createdAt);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  if (diff >= 0 && diff < 60_000) return "刚刚";
  if (diff >= 0 && diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))} 分钟前`;
  if (startOfDay(date) === startOfDay(now)) return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (startOfDay(now) - startOfDay(date) === 86400000) return `昨天 ${date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  return date.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

export default function NotificationCenter({ accountId, onLogin, onOpenPost, onOpenAction }: { accountId: string | null; onLogin: () => void; onOpenPost: (item: Item) => void; onOpenAction?: (url: string) => boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [creatorUnread, setCreatorUnread] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [creatorFetched, setCreatorFetched] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedNotice, setSelectedNotice] = useState<Item | null>(null);

  const load = useCallback(async (nextPage = 1, append = false, tab: "all" | "creator" = "all") => {
    if (!accountId) { setItems([]); setUnread(0); setCreatorUnread(null); setTotal(0); setLoading(false); return; }
    if (append) setLoadingMore(true);
    else if (!items.length) setLoading(true);
    setError("");
    try {
      const response = await cloudFetch(`/api/v1/notifications?page=${nextPage}&limit=20${tab === "creator" ? "&tab=creator" : ""}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "通知加载失败");
      const nextItems: Item[] = result.data.items || [];
      setItems((current) => append || tab === "creator"
        ? [...current, ...nextItems.filter((item) => !current.some((row) => row.id === item.id))]
        : nextItems);
      setUnread(Number(result.data.unread) || 0);
      if (typeof result.data.creatorUnread === "number") setCreatorUnread(result.data.creatorUnread);
      if (tab === "all") setTotal(Number(result.data.total) || nextItems.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "通知加载失败");
    } finally {
      setLoading(false); setLoadingMore(false);
    }
  }, [accountId, items.length]);

  useEffect(() => { setCreatorFetched(false); void load(1, false, "all"); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [accountId]);

  useEffect(() => {
    if (filter === "creator" && accountId && !creatorFetched) {
      setCreatorFetched(true);
      void load(1, false, "creator");
    }
  }, [filter, accountId, creatorFetched, load]);

  const counts = useMemo(() => ({
    all: items.length,
    creator: creatorUnread ?? items.filter((item) => inFilter(item, "creator") && !item.read_at).length,
    social: items.filter((item) => inFilter(item, "social")).length,
    unread: items.filter((item) => !item.read_at).length,
  }), [items, creatorUnread]);

  const filtered = useMemo(() => items.filter((item) => inFilter(item, filter)), [items, filter]);
  const grouped = useMemo(() => {
    const out: Array<{ label: string; rows: Item[] }> = [];
    for (const item of filtered) {
      const label = groupLabel(item.created_at);
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(item);
      else out.push({ label, rows: [item] });
    }
    return out;
  }, [filtered]);

  const markAll = async () => {
    try {
      await cloudRequest("/api/v1/notifications", { action: "read_all" });
      const now = new Date().toISOString();
      setItems((rows) => rows.map((item) => ({ ...item, read_at: item.read_at || now })));
      setSelectedNotice((current) => current ? { ...current, read_at: current.read_at || now } : current);
      setUnread(0);
      setCreatorUnread(0);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "操作失败"); }
  };

  const open = (item: Item) => {
    // 先打开再后台标已读，避免已读请求慢/失败时“点了没反应”。
    if (item.notification_type === "system_announcement") {
      setSelectedNotice(item.read_at ? item : { ...item, read_at: "pending" });
    } else if (item.notification_type === "explore_arcade") {
      runAction("/?mine=explore");
    } else if (item.notification_type === "fan_milestone" || item.notification_type === "post_milestone") {
      runAction(buildMilestonePosterUrl(item));
    } else if (CREATOR_TYPES.has(item.notification_type) && (item.actionUrl || item.action_url)) {
      runAction((item.actionUrl || item.action_url) as string);
    } else {
      onOpenPost(item);
    }
    if (!item.read_at) {
      void cloudRequest("/api/v1/notifications", { action: "read", id: item.id }).then(() => {
        const now = new Date().toISOString();
        setItems((rows) => rows.map((row) => row.id === item.id ? { ...row, read_at: row.read_at || now } : row));
        setUnread((count) => Math.max(0, count - 1));
        if (CREATOR_TYPES.has(item.notification_type)) {
          setCreatorUnread((count) => (count === null ? null : Math.max(0, count - 1)));
        }
      }).catch(() => { /* 已读失败不阻塞打开 */ });
    }
  };

  const runAction = (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setSelectedNotice(null);
    let target = trimmed;
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.origin !== window.location.origin) {
          window.open(guardedHref(trimmed), "_blank", "noopener,noreferrer");
          return;
        }
        target = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      } catch { return; }
    }
    const isInternal = target.startsWith("/") && !target.startsWith("//");
    if (isInternal) {
      if (onOpenAction?.(target)) return;
      window.location.assign(target);
    }
  };

  const hasMore = items.length < total;

  return (
    <section className="notification-center-page nc-page">
      <header className="nc-head-compact">
        <div className="nc-title-row">
          <h1>通知</h1>
          {unread > 0 ? <span className="nc-unread-pill">{unread} 条未读</span> : <span className="nc-allread-pill">全部已读</span>}
        </div>
        {unread > 0 && <button type="button" className="nc-readall" onClick={() => void markAll()}><CheckCheck size={14} />全部已读</button>}
      </header>

      <div className="nc-tabs" role="tablist" aria-label="通知分类">
        {FILTERS.map((entry) => (
          <button key={entry.key} type="button" role="tab" aria-selected={filter === entry.key} className={`nc-tab${filter === entry.key ? " active" : ""}`} onClick={() => setFilter(entry.key)}>
            {entry.label}
            {entry.key === "unread" && counts.unread > 0 ? <em>{counts.unread}</em> : null}
            {entry.key === "creator" && counts.creator > 0 ? <em>{counts.creator}</em> : null}
          </button>
        ))}
      </div>

      {!accountId ? (
        <div className="nc-empty"><Bell size={26} /><strong>登录后接收通知</strong><span>社区互动、审核结果与官方公告都会汇总在这里。</span><button type="button" onClick={onLogin}>前往登录</button></div>
      ) : loading ? (
        <div className="nc-skeleton-list">{[0, 1, 2, 3].map((key) => <div className="nc-skeleton" key={key}><i /><span><b /><em /></span></div>)}</div>
      ) : error && !items.length ? (
        <div className="nc-empty"><span>{error}</span><button type="button" onClick={() => void load(1, false)}>重新加载</button></div>
      ) : !items.length ? (
        <div className="nc-empty"><Bell size={26} /><strong>暂时没有新通知</strong><span>有创作者更新、收到评论或官方公告时，会在这里提醒你。</span></div>
      ) : !filtered.length ? (
        <div className="nc-empty"><Sparkles size={24} /><strong>{filter === "unread" ? "没有未读通知" : "该分类暂无通知"}</strong><span>换个分类看看全部消息。</span></div>
      ) : (
        <div className="nc-groups">
          {error && <div className="nc-inline-error">{error}</div>}
          {grouped.map((group) => (
            <div className="nc-group" key={group.label}>
              <div className="nc-divider">
                <span>{group.label}</span>
              </div>
              <div className="nc-list">
                {(() => {
                  const arcadeRows = group.rows.filter((r) => r.notification_type === "explore_arcade");
                  const otherRows = group.rows.filter((r) => r.notification_type !== "explore_arcade");
                  const foldKey = `arc:${group.label}`;
                  const foldOpen = Boolean(expandedGroups[foldKey]);
                  const showFold = arcadeRows.length > 1 && !foldOpen;
                  const renderRow = (item: Item) => {
                    const isMilestone = item.notification_type === "fan_milestone" || item.notification_type === "post_milestone";
                    const posterCtaLabel = item.notification_type === "fan_milestone" ? "生成纪念海报" : "生成战报海报";
                    const showBody = (item.notification_type === "system_announcement" || CREATOR_TYPES.has(item.notification_type)) && Boolean(item.body);
                    const inner = (
                      <>
                        <span className="nc-icon">{item.actor?.avatar_url && !CREATOR_TYPES.has(item.notification_type) ? <img src={item.actor.avatar_url} alt="" /> : <TypeIcon type={item.notification_type} />}</span>
                        <span className="nc-copy">
                          <span className="nc-row-meta">
                            <strong>{actorLabel(item)}</strong>
                            <em className="nc-tag">{typeLabel(item.notification_type)}</em>
                            <time>{timeLabel(item.created_at)}</time>
                          </span>
                          <span className="nc-title">{item.title}</span>
                          {showBody && <span className="nc-excerpt">{item.body}</span>}
                          {item.post?.title && <span className="nc-ref">《{item.post.title}》</span>}
                          {isMilestone && (
                            <span className="nc-card-cta-row">
                              <button
                                type="button"
                                className="nc-poster-cta"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (!item.read_at) {
                                    void cloudRequest("/api/v1/notifications", { action: "read", id: item.id }).then(() => {
                                      const now = new Date().toISOString();
                                      setItems((rows) => rows.map((row) => row.id === item.id ? { ...row, read_at: row.read_at || now } : row));
                                      setUnread((count) => Math.max(0, count - 1));
                                    }).catch(() => { /* ignore */ });
                                  }
                                  runAction(buildMilestonePosterUrl(item));
                                }}
                              >
                                <Award size={12} aria-hidden="true" />
                                <span>{posterCtaLabel}</span>
                              </button>
                            </span>
                          )}
                        </span>
                        {!item.read_at && <i className="nc-dot" aria-label="未读" />}
                      </>
                    );
                    if (isMilestone) {
                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          className={`nc-card is-interactive type-${item.notification_type}${item.read_at ? "" : " is-unread"}`}
                          onClick={() => open(item)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              open(item);
                            }
                          }}
                        >
                          {inner}
                        </div>
                      );
                    }
                    return (
                      <button type="button" key={item.id} className={`nc-card type-${item.notification_type}${item.read_at ? "" : " is-unread"}`} onClick={() => open(item)}>
                        {inner}
                      </button>
                    );
                  };
                  return (
                    <>
                      {showFold ? (
                        <button
                          type="button"
                          key={foldKey}
                          className={`nc-card type-explore_arcade${arcadeRows.some((r) => !r.read_at) ? " is-unread" : ""}`}
                          onClick={() => setExpandedGroups((prev) => ({ ...prev, [foldKey]: true }))}
                        >
                          <span className="nc-icon"><Sparkles size={17} /></span>
                          <span className="nc-copy">
                            <span className="nc-row-meta">
                              <strong>探索乐园</strong>
                              <em className="nc-tag">已折叠 {arcadeRows.length} 条</em>
                              <time>{timeLabel(arcadeRows[0].created_at)}</time>
                            </span>
                            <span className="nc-title">{arcadeRows[0].title}</span>
                            <span className="nc-excerpt">点击展开当日全部 {arcadeRows.length} 条探索动态</span>
                          </span>
                          {arcadeRows.some((r) => !r.read_at) && <i className="nc-dot" aria-label="未读" />}
                        </button>
                      ) : (
                        <>
                          {arcadeRows.length > 1 && (
                            <button
                              type="button"
                              className="nc-fold-collapse"
                              onClick={() => setExpandedGroups((prev) => ({ ...prev, [foldKey]: false }))}
                            >
                              收起探索乐园动态（{arcadeRows.length} 条）
                            </button>
                          )}
                          {arcadeRows.map(renderRow)}
                        </>
                      )}
                      {otherRows.map(renderRow)}
                    </>
                  );
                })()}
              </div>
            </div>
          ))}
          {hasMore && <button type="button" className="nc-loadmore" disabled={loadingMore} onClick={() => void load(Math.ceil(items.length / 20) + 1, true)}>{loadingMore ? "正在加载…" : "加载更多通知"}</button>}
        </div>
      )}

      {selectedNotice && typeof document !== "undefined" && createPortal(
        <div className="nc-modal-backdrop" role="presentation" onClick={() => setSelectedNotice(null)}>
          <article className="nc-modal" role="dialog" aria-modal="true" aria-labelledby="nc-modal-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="nc-modal-close" aria-label="关闭" onClick={() => setSelectedNotice(null)}>×</button>
            <span className="nc-modal-badge"><Bell size={13} />官方公告</span>
            <h2 id="nc-modal-title">{selectedNotice.title}</h2>
            <time className="nc-modal-time">{new Date(selectedNotice.created_at).toLocaleString("zh-CN", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
            {selectedNotice.image_url && <img className="nc-modal-image" src={selectedNotice.image_url} alt="" />}
            <div className="nc-modal-body">{selectedNotice.body || selectedNotice.title}</div>
            <div className="nc-modal-actions">
              {selectedNotice.action_url ? (
                <button type="button" className="nc-modal-primary" onClick={() => runAction(selectedNotice.action_url || "")}>{selectedNotice.action_label || "查看详情"}<ChevronRight size={16} /></button>
              ) : null}
              <button type="button" className="nc-modal-secondary" onClick={() => setSelectedNotice(null)}>关闭</button>
            </div>
          </article>
        </div>,
        document.body,
      )}
    </section>
  );
}
