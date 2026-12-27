"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AtSign, Bell, BellRing, BookOpenText, Bookmark, CheckCheck, ChevronRight, Hash, Heart, MessageCircle, Reply, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { cloudFetch, cloudRequest } from "@/lib/cloud";
import { guardedHref } from "./MarkdownContent";
import type { Post } from "@/lib/content";

type NotificationType = "creator_post" | "topic_post" | "series_post" | "series_urge" | "comment" | "reply" | "mention" | "moderation" | "system_announcement" | "help_resolved" | "help_expiring_24h" | "help_expiring_2h" | "help_expired" | "post_rejected" | "appeal_result" | "app_linked" | "explore_arcade" | "like" | "bookmark";
type Item = { id: string; notification_type: NotificationType; title: string; body?: string | null; image_url?: string | null; action_label?: string | null; action_url?: string | null; created_at: string; read_at: string | null; post_id: string | null; actor: { nickname: string; avatar_url?: string | null } | null; post: Post | null };
type FilterKey = "all" | "unread" | "social";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "全部" },
  { key: "unread", label: "未读" },
  { key: "social", label: "互动" },
];

const SOCIAL_TYPES = new Set(["creator_post", "topic_post", "series_post", "series_urge", "comment", "reply", "mention", "like", "bookmark", "app_linked", "explore_arcade"]);
const MODERATION_TYPES = new Set(["moderation", "post_rejected", "appeal_result", "help_resolved", "help_expiring_24h", "help_expiring_2h", "help_expired"]);

function inFilter(item: Item, filter: FilterKey) {
  if (filter === "all") return true;
  if (filter === "unread") return !item.read_at;
  return SOCIAL_TYPES.has(item.notification_type);
}

function TypeIcon({ type }: { type: Item["notification_type"] }) {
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
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [selectedNotice, setSelectedNotice] = useState<Item | null>(null);

  const load = useCallback(async (nextPage = 1, append = false) => {
    if (!accountId) { setItems([]); setUnread(0); setTotal(0); setLoading(false); return; }
    if (append) setLoadingMore(true);
    else if (!items.length) setLoading(true);
    setError("");
    try {
      const response = await cloudFetch(`/api/v1/notifications?page=${nextPage}&limit=20`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "通知加载失败");
      const nextItems: Item[] = result.data.items || [];
      setItems((current) => append ? [...current, ...nextItems.filter((item) => !current.some((row) => row.id === item.id))] : nextItems);
      setUnread(Number(result.data.unread) || 0);
      setTotal(Number(result.data.total) || nextItems.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "通知加载失败");
    } finally {
      setLoading(false); setLoadingMore(false);
    }
  }, [accountId, items.length]);

  useEffect(() => { void load(1, false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [accountId]);

  const counts = useMemo(() => ({
    all: items.length,
    social: items.filter((item) => inFilter(item, "social")).length,
    unread: items.filter((item) => !item.read_at).length,
  }), [items]);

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
    } catch (cause) { setError(cause instanceof Error ? cause.message : "操作失败"); }
  };

  const open = (item: Item) => {
    // 先打开再后台标已读，避免已读请求慢/失败时“点了没反应”。
    if (item.notification_type === "system_announcement") {
      setSelectedNotice(item.read_at ? item : { ...item, read_at: "pending" });
    } else if (item.notification_type === "explore_arcade") {
      runAction("/?mine=explore");
    } else {
      onOpenPost(item);
    }
    if (!item.read_at) {
      void cloudRequest("/api/v1/notifications", { action: "read", id: item.id }).then(() => {
        const now = new Date().toISOString();
        setItems((rows) => rows.map((row) => row.id === item.id ? { ...row, read_at: row.read_at || now } : row));
        setUnread((count) => Math.max(0, count - 1));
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
                  const renderRow = (item: Item) => (
                    <button type="button" key={item.id} className={`nc-card type-${item.notification_type}${item.read_at ? "" : " is-unread"}`} onClick={() => open(item)}>
                      <span className="nc-icon">{item.actor?.avatar_url ? <img src={item.actor.avatar_url} alt="" /> : <TypeIcon type={item.notification_type} />}</span>
                      <span className="nc-copy">
                        <span className="nc-row-meta">
                          <strong>{actorLabel(item)}</strong>
                          <em className="nc-tag">{typeLabel(item.notification_type)}</em>
                          <time>{timeLabel(item.created_at)}</time>
                        </span>
                        <span className="nc-title">{item.title}</span>
                        {item.notification_type === "system_announcement" && item.body && <span className="nc-excerpt">{item.body}</span>}
                        {item.post?.title && <span className="nc-ref">《{item.post.title}》</span>}
                      </span>
                      {!item.read_at && <i className="nc-dot" aria-label="未读" />}
                    </button>
                  );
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
