"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  Tag,
  X,
} from "lucide-react";
import { cloudRequest } from "@/lib/cloud";
import { userMessage } from "@/lib/user-message";
import { emitGlobalNotice } from "./NoticeCenterProvider";

export type FeedbackStatus = "open" | "in_progress" | "resolved" | "dismissed";
export type FeedbackCategory = "suggestion" | "problem" | "other";

export type ReplyHistoryEntry = {
  at: string;
  actor?: string;
  note: string;
  status?: string;
};

export type FeedbackItem = {
  id: string;
  user_id: string | null;
  author_nickname?: string | null;
  author_avatar_url?: string | null;
  handler_nickname?: string | null;
  category: FeedbackCategory;
  message: string;
  status: FeedbackStatus;
  review_note: string | null;
  attachment_url?: string | null;
  handled_by?: string | null;
  handled_at?: string | null;
  created_at: string;
  tags?: string[];
  linked_version?: string | null;
  resolved_notice_sent_at?: string | null;
  reply_history?: ReplyHistoryEntry[];
};

type FeedbackCounts = {
  open: number;
  in_progress: number;
  resolved: number;
  dismissed: number;
  all: number;
};

type FeedbackResponse = {
  items?: FeedbackItem[];
  counts?: Partial<FeedbackCounts>;
  next_cursor?: string | null;
  has_more?: boolean;
  total?: number;
  all_tags?: string[];
};

type Props = {
  embedded?: boolean;
};

const CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  suggestion: "功能建议",
  problem: "使用问题",
  other: "其他反馈",
};

const STATUS_LABEL: Record<FeedbackStatus, string> = {
  open: "待处理",
  in_progress: "处理中",
  resolved: "已解决",
  dismissed: "已归档",
};

const QUICK_TAGS = ["#缓存导航", "#Live图", "#弱网", "#UI排版", "#闪退", "#账号登录"] as const;

const QUICK_REPLIES = [
  "已记录排查，预计下版本修复",
  "请补充复现录屏或截图",
  "已在最新版本修复，请升级体验",
  "感谢建议，已纳入需求池",
] as const;

const DIAG_MARKER_RE = /\r?\n?\s*-{2,}\s*脱敏诊断\s*-{2,}\s*\r?\n/;

function parseFeedbackMessage(raw: string): {
  cleanMessage: string;
  diagEntries: Array<{ key: string; value: string }>;
  rawDiag: string;
  deviceTag: string | null;
} {
  const match = raw.match(DIAG_MARKER_RE);
  if (!match || match.index === undefined) {
    return { cleanMessage: raw.trim(), diagEntries: [], rawDiag: "", deviceTag: null };
  }
  const cleanMessage = raw.slice(0, match.index).trim();
  const rawDiag = raw.slice(match.index + match[0].length).trim();
  const diagEntries: Array<{ key: string; value: string }> = [];
  for (const line of rawDiag.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const sep = trimmed.match(/^([^:：]{1,16})\s*[:：]\s*(.+)$/);
    if (sep) {
      diagEntries.push({ key: sep[1].trim(), value: sep[2].trim() });
    } else if (/^-{3,}$/.test(trimmed)) {
      break;
    } else if (diagEntries.length > 0) {
      diagEntries[diagEntries.length - 1].value += ` ${trimmed}`;
    } else {
      diagEntries.push({ key: "诊断", value: trimmed });
    }
  }
  const find = (names: string[]) =>
    diagEntries.find((entry) => names.some((name) => entry.key.includes(name)))?.value || "";
  const device = find(["设备", "机型"]);
  const version = find(["版本"]);
  const deviceShort = device ? device.split(/\s+/)[0].slice(0, 14) : "";
  const versionShort = version ? (version.startsWith("v") ? version : `v${version}`).slice(0, 14) : "";
  const deviceTag = [deviceShort, versionShort].filter(Boolean).join(" · ") || null;
  return { cleanMessage, diagEntries, rawDiag, deviceTag };
}

function relativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diff = Date.now() - ts;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}天前`;
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function avatarHue(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const palettes = [
    "linear-gradient(135deg,#3b82f6,#1d4ed8)",
    "linear-gradient(135deg,#8b5cf6,#6d28d9)",
    "linear-gradient(135deg,#10b981,#047857)",
    "linear-gradient(135deg,#f59e0b,#b45309)",
    "linear-gradient(135deg,#ec4899,#be185d)",
    "linear-gradient(135deg,#06b6d4,#0e7490)",
  ];
  return palettes[hash % palettes.length];
}

function normalizeTag(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, "");
  return cleaned ? `#${cleaned.slice(0, 20)}` : "";
}

function UserAvatar({ url, name, seed }: { url?: string | null; name: string; seed: string }) {
  const [broken, setBroken] = useState(false);
  const initial = (name || "匿").trim().slice(0, 1).toUpperCase() || "匿";
  if (url && !broken) {
    return (
      <img
        src={url}
        alt={name}
        className="fb-avatar"
        loading="lazy"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className="fb-avatar fb-avatar--fallback" style={{ background: avatarHue(seed) }} aria-hidden="true">
      {initial}
    </span>
  );
}

export default function FeedbackAdmin({ embedded = false }: Props) {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [counts, setCounts] = useState<FeedbackCounts>({ open: 0, in_progress: 0, resolved: 0, dismissed: 0, all: 0 });
  const [allTags, setAllTags] = useState<string[]>([]);
  const [status, setStatus] = useState<FeedbackStatus | "all">("open");
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tagInputs, setTagInputs] = useState<Record<string, string>>({});
  const [versionInputs, setVersionInputs] = useState<Record<string, string>>({});
  const [copiedDiagId, setCopiedDiagId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyVersion, setNotifyVersion] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [notifyBusy, setNotifyBusy] = useState(false);
  const reqSeqRef = useRef(0);

  const fetchList = useCallback(
    async (opts?: { cursor?: string | null; append?: boolean }) => {
      const append = Boolean(opts?.append && opts?.cursor);
      const seq = ++reqSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const qs = new URLSearchParams({ status, limit: "20" });
        if (appliedQuery) qs.set("q", appliedQuery);
        if (activeTag) qs.set("tag", activeTag);
        if (append && opts?.cursor) qs.set("cursor", opts.cursor);
        const res = (await cloudRequest(`/api/v1/admin/user-feedback?${qs.toString()}`)) as FeedbackResponse | null;
        if (seq !== reqSeqRef.current) return;
        const rows = Array.isArray(res?.items) ? res!.items : [];
        setItems((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...rows.filter((item) => !seen.has(item.id))];
        });
        if (res?.counts) {
          setCounts({
            open: Number(res.counts.open ?? 0),
            in_progress: Number(res.counts.in_progress ?? 0),
            resolved: Number(res.counts.resolved ?? 0),
            dismissed: Number(res.counts.dismissed ?? 0),
            all: Number(res.counts.all ?? res.total ?? 0),
          });
        }
        setAllTags(Array.isArray(res?.all_tags) ? res!.all_tags : []);
        setNextCursor(res?.next_cursor ?? null);
        setHasMore(Boolean(res?.has_more && res?.next_cursor));
        setTotal(Number(res?.total ?? rows.length));
      } catch (cause) {
        if (seq !== reqSeqRef.current) return;
        const msg = userMessage(cause, "反馈列表加载失败");
        setError(msg);
        emitGlobalNotice(msg, { kind: "error" });
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [status, appliedQuery, activeTag],
  );

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  useEffect(() => {
    const applyFocus = (detail?: { section?: string; kind?: string; query?: string; title?: string; id?: string } | null) => {
      if (!detail || (detail.section !== "feedback-admin" && detail.kind !== "feedback")) return false;
      const nextQuery = (detail.query || detail.title || detail.id || "").trim();
      if (nextQuery) {
        setQueryInput(nextQuery);
        setAppliedQuery(nextQuery);
        setStatus("all");
      }
      return true;
    };
    try {
      const stored = window.sessionStorage.getItem("heika-admin-search-focus");
      if (stored) {
        const parsed = JSON.parse(stored) as { section?: string; kind?: string; query?: string; title?: string; id?: string };
        if (applyFocus(parsed)) window.sessionStorage.removeItem("heika-admin-search-focus");
      }
    } catch { /* ignore */ }
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ section?: string; kind?: string; query?: string; title?: string; id?: string }>).detail;
      applyFocus(detail);
    };
    window.addEventListener("heika:admin-search-focus", onFocus);
    return () => window.removeEventListener("heika:admin-search-focus", onFocus);
  }, []);

  const notifyDirty = () => {
    window.dispatchEvent(new Event("heika:admin-badges-dirty"));
  };

  const patchTicket = async (
    item: FeedbackItem,
    payload: {
      action?: "status" | "reply" | "tags" | "link_version";
      status?: FeedbackStatus;
      review_note?: string;
      tags?: string[];
      linked_version?: string | null;
    },
    successMsg: string,
  ) => {
    setBusyId(item.id);
    setError("");
    try {
      const updated = (await cloudRequest(`/api/v1/admin/user-feedback/${item.id}`, payload, "PATCH")) as Partial<FeedbackItem> | null;
      emitGlobalNotice(successMsg, { kind: "success" });
      if (payload.action === "reply") {
        setNotes((curr) => ({ ...curr, [item.id]: "" }));
      }
      if (payload.status && status !== "all" && payload.status !== status) {
        setItems((prev) => prev.filter((row) => row.id !== item.id));
        if (expandedId === item.id) setExpandedId(null);
      } else if (updated) {
        setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, ...updated } : row)));
      }
      notifyDirty();
      await fetchList();
    } catch (cause) {
      const msg = userMessage(cause, "更新反馈失败");
      setError(msg);
      emitGlobalNotice(msg, { kind: "error" });
    } finally {
      setBusyId(null);
    }
  };

  const toggleQuickTag = (item: FeedbackItem, rawTag: string) => {
    const tag = normalizeTag(rawTag);
    if (!tag) return;
    const current = Array.isArray(item.tags) ? item.tags : [];
    const exists = current.some((t) => normalizeTag(t) === tag);
    const nextTags = exists ? current.filter((t) => normalizeTag(t) !== tag) : [...current, tag];
    void patchTicket(item, { action: "tags", tags: nextTags }, exists ? `已移除标签 ${tag}` : `已添加标签 ${tag}`);
  };

  const addCustomTag = (item: FeedbackItem) => {
    const raw = tagInputs[item.id] || "";
    const tag = normalizeTag(raw);
    if (!tag) return;
    const current = Array.isArray(item.tags) ? item.tags : [];
    if (current.some((t) => normalizeTag(t) === tag)) {
      setTagInputs((curr) => ({ ...curr, [item.id]: "" }));
      return;
    }
    setTagInputs((curr) => ({ ...curr, [item.id]: "" }));
    void patchTicket(item, { action: "tags", tags: [...current, tag] }, `已添加标签 ${tag}`);
  };

  const saveLinkedVersion = (item: FeedbackItem) => {
    const value = (versionInputs[item.id] ?? item.linked_version ?? "").trim() || null;
    void patchTicket(
      item,
      { action: "link_version", linked_version: value },
      value ? `已关联版本 ${value}` : "已清除关联版本",
    );
  };

  const copyDiagnostics = async (id: string, rawDiag: string) => {
    try {
      await navigator.clipboard.writeText(rawDiag);
      setCopiedDiagId(id);
      emitGlobalNotice("已复制诊断信息", { kind: "success" });
      window.setTimeout(() => setCopiedDiagId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      emitGlobalNotice("复制失败，请手动选择", { kind: "error" });
    }
  };

  const handleBatchNotify = async (event: React.FormEvent) => {
    event.preventDefault();
    const version = notifyVersion.trim();
    if (!version) {
      emitGlobalNotice("请输入要通知的版本号", { kind: "error" });
      return;
    }
    setNotifyBusy(true);
    try {
      const res = (await cloudRequest(
        "/api/v1/admin/user-feedback",
        { action: "batch_notify_version", version, message: notifyMessage.trim() || undefined },
        "POST",
      )) as { notified?: number; count?: number; affected?: number } | null;
      const count = res?.notified ?? res?.count ?? res?.affected;
      emitGlobalNotice(
        typeof count === "number" ? `已向 ${count} 位用户发送 v${version.replace(/^v/i, "")} 修复通知` : `已触发 v${version.replace(/^v/i, "")} 批量通知`,
        { kind: "success" },
      );
      setNotifyOpen(false);
      setNotifyVersion("");
      setNotifyMessage("");
      notifyDirty();
      await fetchList();
    } catch (cause) {
      emitGlobalNotice(userMessage(cause, "批量通知发送失败"), { kind: "error" });
    } finally {
      setNotifyBusy(false);
    }
  };

  const displayTags = useMemo(() => {
    const set = new Set<string>();
    for (const t of allTags) {
      const norm = normalizeTag(t);
      if (norm) set.add(norm);
    }
    if (activeTag) set.add(normalizeTag(activeTag));
    return [...set];
  }, [allTags, activeTag]);

  const statusTabs: Array<{ key: FeedbackStatus | "all"; label: string; count: number }> = [
    { key: "open", label: "待处理", count: counts.open },
    { key: "in_progress", label: "处理中", count: counts.in_progress },
    { key: "resolved", label: "已解决", count: counts.resolved },
    { key: "dismissed", label: "已归档", count: counts.dismissed },
    { key: "all", label: "全部", count: counts.all },
  ];

  return (
    <section className={`fb-root${embedded ? " is-embedded" : ""}`} aria-label="用户反馈管理">
      <div className="fb-head">
        <div>
          <h2 className="fb-title">用户反馈</h2>
          <p className="fb-subtitle">高密度工单处理 · 自动解析脱敏诊断 · 版本修复批量触达 · 当前筛选 {total} 条</p>
        </div>
        <div className="fb-head-actions">
          <button
            type="button"
            className={`fb-btn fb-btn--accent${notifyOpen ? " is-active" : ""}`}
            onClick={() => setNotifyOpen((v) => !v)}
          >
            <Megaphone size={14} />
            <span>按版本批量通知已修复</span>
          </button>
          <button
            type="button"
            className="fb-icon-btn"
            aria-label="刷新反馈"
            onClick={() => void fetchList()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "fb-spin" : ""} />
          </button>
        </div>
      </div>

      {notifyOpen && (
        <form className="fb-notify-panel" onSubmit={(e) => void handleBatchNotify(e)}>
          <div className="fb-notify-head">
            <strong>按版本批量通知已修复</strong>
            <button type="button" className="fb-icon-btn" aria-label="关闭通知面板" onClick={() => setNotifyOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <p className="fb-notify-hint">将自动向所有「关联版本」匹配且尚未发送修复通知的用户发送站内消息。</p>
          <div className="fb-notify-grid">
            <label className="fb-field">
              <span>修复版本号</span>
              <input
                value={notifyVersion}
                onChange={(e) => setNotifyVersion(e.target.value)}
                placeholder="例如 3.06.0"
                maxLength={32}
              />
            </label>
            <label className="fb-field fb-field--wide">
              <span>自定义通知文案（可选）</span>
              <input
                value={notifyMessage}
                onChange={(e) => setNotifyMessage(e.target.value)}
                placeholder="你反馈的问题已在 v3.06.0 修复，欢迎升级体验"
                maxLength={300}
              />
            </label>
          </div>
          <div className="fb-notify-actions">
            <button type="button" className="fb-btn" onClick={() => setNotifyOpen(false)}>
              取消
            </button>
            <button type="submit" className="fb-btn fb-btn--primary" disabled={notifyBusy || !notifyVersion.trim()}>
              {notifyBusy ? <Loader2 size={14} className="fb-spin" /> : <Send size={14} />}
              <span>{notifyBusy ? "发送中…" : "确认批量通知"}</span>
            </button>
          </div>
        </form>
      )}

      <div className="fb-status-bar" role="tablist" aria-label="反馈状态筛选">
        {statusTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={status === tab.key}
            className={`fb-status-pill${status === tab.key ? " is-active" : ""}${tab.key === "open" && tab.count > 0 ? " has-pending" : ""}`}
            onClick={() => {
              setStatus(tab.key);
              setExpandedId(null);
            }}
          >
            <span>{tab.label}</span>
            <em className="fb-count">{tab.count}</em>
          </button>
        ))}
      </div>

      <div className="fb-toolbar">
        <form
          className="fb-search"
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedQuery(queryInput.trim());
          }}
        >
          <Search size={14} className="fb-search-icon" aria-hidden="true" />
          <input
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="搜索反馈正文、昵称、诊断设备或版本号…"
            aria-label="搜索反馈"
          />
          {(queryInput || appliedQuery) && (
            <button
              type="button"
              className="fb-search-clear"
              aria-label="清空搜索"
              onClick={() => {
                setQueryInput("");
                setAppliedQuery("");
              }}
            >
              <X size={13} />
            </button>
          )}
          <button type="submit" className="fb-btn fb-btn--sm">
            搜索
          </button>
        </form>

        {displayTags.length > 0 && (
          <div className="fb-tag-strip" role="group" aria-label="按标签筛选">
            <Tag size={12} className="fb-tag-strip-icon" aria-hidden="true" />
            {activeTag && (
              <button type="button" className="fb-tag-chip is-clear" onClick={() => setActiveTag("")}>
                全部标签
              </button>
            )}
            {displayTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`fb-tag-chip${normalizeTag(activeTag) === tag ? " is-active" : ""}`}
                onClick={() => setActiveTag((curr) => (normalizeTag(curr) === tag ? "" : tag))}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p className="fb-error">{error}</p>}

      {loading && !items.length ? (
        <div className="fb-empty">
          <Loader2 size={16} className="fb-spin" />
          <span>正在加载反馈工单…</span>
        </div>
      ) : !items.length ? (
        <div className="fb-empty">当前筛选条件下没有反馈工单。</div>
      ) : (
        <div className="fb-list">
          {items.map((item) => {
            const isOpen = expandedId === item.id;
            const nickname = (item.author_nickname || "").trim() || (item.user_id ? "匿名用户" : "已注销用户");
            const parsed = parseFeedbackMessage(item.message || "");
            const summary = (parsed.cleanMessage || item.message || "").replace(/\s+/g, " ").trim() || "（无文字描述）";
            const tags = Array.isArray(item.tags) ? item.tags.map(normalizeTag).filter(Boolean) : [];
            const history = Array.isArray(item.reply_history) ? item.reply_history : [];
            const busy = busyId === item.id;
            const stepIndex = item.status === "open" ? 0 : item.status === "in_progress" ? 1 : 2;
            const noteVal = notes[item.id] ?? "";
            const versionVal = versionInputs[item.id] ?? item.linked_version ?? "";

            return (
              <article className={`fb-ticket${isOpen ? " is-open" : ""}`} key={item.id}>
                <button
                  type="button"
                  className="fb-row"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedId((curr) => (curr === item.id ? null : item.id))}
                >
                  <UserAvatar url={item.author_avatar_url} name={nickname} seed={item.user_id || item.id} />
                  <div className="fb-row-main">
                    <div className="fb-row-top">
                      <strong className="fb-author">{nickname}</strong>
                      <span className={`fb-pill fb-pill--cat-${item.category}`}>{CATEGORY_LABEL[item.category] || "反馈"}</span>
                      <span className={`fb-pill fb-pill--st-${item.status}`}>{STATUS_LABEL[item.status] || item.status}</span>
                      {parsed.deviceTag && <span className="fb-pill fb-pill--device">{parsed.deviceTag}</span>}
                      {item.linked_version && (
                        <span className="fb-pill fb-pill--version">
                          v{item.linked_version.replace(/^v/i, "")}
                          {item.resolved_notice_sent_at ? " · 已通知" : ""}
                        </span>
                      )}
                      {item.attachment_url && (
                        <span className="fb-attach-icon" title="包含附件截图" aria-label="包含附件截图">
                          <Paperclip size={12} />
                        </span>
                      )}
                    </div>
                    <p className="fb-summary">{summary}</p>
                  </div>
                  <div className="fb-row-meta">
                    <time title={formatDateTime(item.created_at)}>{relativeTime(item.created_at)}</time>
                    {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </div>
                </button>

                {isOpen && (
                  <div className="fb-detail">
                    <div className="fb-stepper" aria-label="处理进度">
                      {[
                        { label: "已提交", sub: formatDateTime(item.created_at), done: true, active: stepIndex === 0 },
                        {
                          label: "处理中",
                          sub: stepIndex >= 1 && item.handler_nickname ? item.handler_nickname : stepIndex === 1 ? "跟进中" : "",
                          done: stepIndex >= 1,
                          active: stepIndex === 1,
                        },
                        {
                          label: item.status === "dismissed" ? "已归档" : "已解决",
                          sub: stepIndex === 2 ? [item.handler_nickname, formatDateTime(item.handled_at)].filter(Boolean).join(" · ") : "",
                          done: stepIndex === 2,
                          active: stepIndex === 2,
                          isDismissed: item.status === "dismissed",
                        },
                      ].map((step, idx) => (
                        <div className={`fb-step${step.done ? " is-done" : ""}${step.active ? " is-active" : ""}${step.isDismissed ? " is-muted" : ""}`} key={step.label}>
                          <span className="fb-step-dot">{step.done ? <Check size={10} /> : idx + 1}</span>
                          <div className="fb-step-copy">
                            <strong>{step.label}</strong>
                            {step.sub && <small>{step.sub}</small>}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="fb-body-box">
                      <p className="fb-message">{parsed.cleanMessage || "（无文字描述）"}</p>
                      {item.attachment_url && (
                        <a href={item.attachment_url} target="_blank" rel="noreferrer" className="fb-attachment-link">
                          <img src={item.attachment_url} alt="反馈附件截图" className="fb-attachment-img" />
                          <span>
                            <ImageIcon size={12} /> 查看原图
                          </span>
                        </a>
                      )}
                    </div>

                    {parsed.diagEntries.length > 0 && (
                      <div className="fb-diag-card">
                        <div className="fb-diag-head">
                          <span>脱敏诊断信息</span>
                          <button
                            type="button"
                            className="fb-btn fb-btn--xs"
                            onClick={() => void copyDiagnostics(item.id, parsed.rawDiag)}
                          >
                            {copiedDiagId === item.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedDiagId === item.id ? "已复制" : "复制诊断"}</span>
                          </button>
                        </div>
                        <div className="fb-diag-grid">
                          {parsed.diagEntries.map((entry, idx) => (
                            <span className="fb-diag-pill" key={`${entry.key}-${idx}`}>
                              <em>{entry.key}</em>
                              <strong>{entry.value}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="fb-meta-editor">
                      <div className="fb-meta-group">
                        <span className="fb-mini-label">问题标签</span>
                        <div className="fb-chips">
                          {QUICK_TAGS.map((tag) => {
                            const selected = tags.includes(tag);
                            return (
                              <button
                                key={tag}
                                type="button"
                                disabled={busy}
                                className={`fb-chip${selected ? " is-selected" : ""}`}
                                onClick={() => toggleQuickTag(item, tag)}
                              >
                                {tag}
                              </button>
                            );
                          })}
                          {tags
                            .filter((t) => !(QUICK_TAGS as readonly string[]).includes(t))
                            .map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                disabled={busy}
                                className="fb-chip is-selected"
                                onClick={() => toggleQuickTag(item, tag)}
                                title="点击移除标签"
                              >
                                {tag} ×
                              </button>
                            ))}
                        </div>
                        <div className="fb-inline-add">
                          <input
                            value={tagInputs[item.id] || ""}
                            onChange={(e) => setTagInputs((curr) => ({ ...curr, [item.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addCustomTag(item);
                              }
                            }}
                            placeholder="自定义标签，如 #播放卡顿"
                            maxLength={24}
                          />
                          <button type="button" className="fb-btn fb-btn--xs" disabled={busy} onClick={() => addCustomTag(item)}>
                            添加
                          </button>
                        </div>
                      </div>

                      <div className="fb-meta-group fb-meta-group--version">
                        <span className="fb-mini-label">关联修复版本</span>
                        <div className="fb-inline-add">
                          <input
                            value={versionVal}
                            onChange={(e) => setVersionInputs((curr) => ({ ...curr, [item.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                saveLinkedVersion(item);
                              }
                            }}
                            placeholder="如 3.06.0"
                            maxLength={32}
                          />
                          <button type="button" className="fb-btn fb-btn--xs" disabled={busy} onClick={() => saveLinkedVersion(item)}>
                            保存
                          </button>
                        </div>
                      </div>
                    </div>

                    {history.length > 0 && (
                      <div className="fb-history">
                        <span className="fb-mini-label">回复时间线</span>
                        <ol className="fb-timeline">
                          {history.map((entry, idx) => (
                            <li key={`${entry.at}-${idx}`}>
                              <span className="fb-timeline-dot" aria-hidden="true" />
                              <div className="fb-timeline-content">
                                <div className="fb-timeline-meta">
                                  <strong>{entry.actor || "管理员"}</strong>
                                  {entry.status && STATUS_LABEL[entry.status as FeedbackStatus] && (
                                    <span className={`fb-pill fb-pill--st-${entry.status}`}>
                                      {STATUS_LABEL[entry.status as FeedbackStatus]}
                                    </span>
                                  )}
                                  <time>{formatDateTime(entry.at)}</time>
                                </div>
                                <p>{entry.note}</p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <div className="fb-reply-box">
                      <div className="fb-quick-replies">
                        <span className="fb-mini-label">快捷回复</span>
                        <div className="fb-chips">
                          {QUICK_REPLIES.map((tpl) => (
                            <button
                              key={tpl}
                              type="button"
                              className="fb-chip"
                              onClick={() => setNotes((curr) => ({ ...curr, [item.id]: tpl }))}
                            >
                              {tpl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        value={noteVal}
                        onChange={(e) => setNotes((curr) => ({ ...curr, [item.id]: e.target.value }))}
                        rows={2}
                        maxLength={1000}
                        placeholder={item.review_note ? `上次说明：${item.review_note}` : "输入回复内容或点击上方快捷模板…"}
                      />
                      <div className="fb-detail-actions">
                        <button
                          type="button"
                          className="fb-btn fb-btn--warn"
                          disabled={busy}
                          onClick={() =>
                            void patchTicket(
                              item,
                              { action: "reply", status: "in_progress", review_note: noteVal.trim() || item.review_note || "已收到，正在排查处理" },
                              "已回复并标记为处理中",
                            )
                          }
                        >
                          仅回复并标处理中
                        </button>
                        <button
                          type="button"
                          className="fb-btn fb-btn--ok"
                          disabled={busy}
                          onClick={() =>
                            void patchTicket(
                              item,
                              { action: "reply", status: "resolved", review_note: noteVal.trim() || item.review_note || "问题已处理完成" },
                              "已回复并标记为已解决",
                            )
                          }
                        >
                          <Check size={13} />
                          <span>回复并标记已解决</span>
                        </button>
                        <button
                          type="button"
                          className="fb-btn"
                          disabled={busy}
                          onClick={() =>
                            void patchTicket(
                              item,
                              { action: "status", status: "dismissed", review_note: noteVal.trim() || undefined },
                              "反馈已归档",
                            )
                          }
                        >
                          归档
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="fb-load-more">
          <button
            type="button"
            className="fb-btn"
            disabled={loadingMore}
            onClick={() => void fetchList({ cursor: nextCursor, append: true })}
          >
            {loadingMore ? <Loader2 size={14} className="fb-spin" /> : null}
            <span>{loadingMore ? "正在加载…" : `加载更多（已显示 ${items.length} / ${total}）`}</span>
          </button>
        </div>
      )}

      <style jsx>{`
        .fb-root {
          display: flex;
          flex-direction: column;
          gap: 12px;
          color: var(--ap-ink, #f4f4f5);
        }
        .fb-root.is-embedded {
          padding-top: 2px;
        }
        .fb-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          flex-wrap: wrap;
        }
        .fb-title {
          margin: 0;
          font-size: 16px;
          font-weight: 650;
          letter-spacing: -0.015em;
        }
        .fb-subtitle {
          margin: 3px 0 0;
          font-size: 12px;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-head-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .fb-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          height: 32px;
          padding: 0 12px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          white-space: nowrap;
          transition: background 140ms ease, border-color 140ms ease;
        }
        .fb-btn:hover:not(:disabled) {
          background: var(--ap-surface-3, #1e2028);
        }
        .fb-btn:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .fb-btn--sm {
          height: 28px;
          padding: 0 10px;
          font-size: 12px;
        }
        .fb-btn--xs {
          height: 24px;
          padding: 0 8px;
          font-size: 11px;
        }
        .fb-btn--primary {
          background: var(--ap-primary, #f4f4f5);
          color: var(--ap-on-primary, #09090b);
          border-color: transparent;
        }
        .fb-btn--accent {
          border-color: var(--ap-info-line, rgba(59, 130, 246, 0.3));
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.1));
          color: var(--ap-info-text, #93c5fd);
        }
        .fb-btn--accent.is-active {
          border-color: var(--ap-info, #60a5fa);
        }
        .fb-btn--warn {
          border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.32));
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.11));
          color: var(--ap-warn-text, #fbbf24);
        }
        .fb-btn--ok {
          border-color: var(--ap-ok-line, rgba(34, 197, 94, 0.32));
          background: var(--ap-ok-bg, rgba(34, 197, 94, 0.12));
          color: var(--ap-ok-text, #4ade80);
        }
        .fb-icon-btn {
          width: 32px;
          height: 32px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
          color: var(--ap-ink-2, #b4b4bc);
          cursor: pointer;
        }
        .fb-icon-btn:hover:not(:disabled) {
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
        }
        .fb-notify-panel {
          border: 1px solid var(--ap-info-line, rgba(59, 130, 246, 0.28));
          background: var(--ap-surface, #111216);
          border-radius: var(--ap-r-lg, 8px);
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .fb-notify-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 13px;
        }
        .fb-notify-hint {
          margin: 0;
          font-size: 11.5px;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-notify-grid {
          display: grid;
          grid-template-columns: minmax(140px, 180px) 1fr;
          gap: 10px;
        }
        .fb-field {
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 11.5px;
          color: var(--ap-ink-2, #b4b4bc);
        }
        .fb-field input {
          height: 32px;
          padding: 0 10px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink, #f4f4f5);
          font-size: 12.5px;
        }
        .fb-notify-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
        }
        .fb-status-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .fb-status-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 30px;
          padding: 0 11px;
          border-radius: 999px;
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
          color: var(--ap-ink-2, #b4b4bc);
          font-size: 12px;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .fb-status-pill.is-active {
          border-color: var(--ap-ink, #f4f4f5);
          background: var(--ap-active, rgba(255, 255, 255, 0.08));
          color: var(--ap-ink, #f4f4f5);
          font-weight: 600;
        }
        .fb-status-pill.has-pending .fb-count {
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.16));
          color: var(--ap-warn-text, #fbbf24);
        }
        .fb-count {
          font-style: normal;
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 11px;
          padding: 1px 6px;
          border-radius: 999px;
          background: var(--ap-surface-2, #17181e);
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-toolbar {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .fb-search {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 0 6px 0 10px;
          height: 36px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
        }
        .fb-search:focus-within {
          border-color: var(--ap-line-strong, #2e313b);
        }
        .fb-search-icon {
          color: var(--ap-ink-3, #8e94a0);
          flex: none;
        }
        .fb-search input {
          flex: 1;
          min-width: 0;
          border: 0;
          background: transparent;
          color: var(--ap-ink, #f4f4f5);
          font-size: 12.5px;
          outline: none;
        }
        .fb-search-clear {
          border: 0;
          background: transparent;
          color: var(--ap-ink-3, #8e94a0);
          cursor: pointer;
          padding: 4px;
          display: inline-flex;
        }
        .fb-tag-strip {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
        }
        .fb-tag-strip-icon {
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-tag-chip {
          height: 24px;
          padding: 0 9px;
          border-radius: 999px;
          border: 1px solid var(--ap-line, #1f2128);
          background: transparent;
          color: var(--ap-ink-2, #b4b4bc);
          font-size: 11px;
          cursor: pointer;
        }
        .fb-tag-chip.is-active {
          border-color: var(--ap-info, #60a5fa);
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.12));
          color: var(--ap-info-text, #93c5fd);
        }
        .fb-tag-chip.is-clear {
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-list {
          display: flex;
          flex-direction: column;
          border: 1px solid var(--ap-line, #1f2128);
          border-radius: var(--ap-r-lg, 8px);
          background: var(--ap-surface, #111216);
          overflow: hidden;
        }
        .fb-ticket {
          border-bottom: 1px solid var(--ap-line, #1f2128);
        }
        .fb-ticket:last-child {
          border-bottom: 0;
        }
        .fb-ticket.is-open {
          background: var(--ap-surface-2, #17181e);
        }
        .fb-row {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 12px;
          border: 0;
          background: transparent;
          color: inherit;
          text-align: left;
          cursor: pointer;
          transition: background 120ms ease;
        }
        .fb-row:hover {
          background: var(--ap-hover, rgba(255, 255, 255, 0.035));
        }
        :global(.fb-avatar) {
          width: 30px;
          height: 30px;
          border-radius: 999px;
          object-fit: cover;
          flex: none;
        }
        :global(.fb-avatar--fallback) {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          font-weight: 600;
          color: #fff;
        }
        .fb-row-main {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .fb-row-top {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
        }
        .fb-author {
          font-size: 12.5px;
          font-weight: 600;
          color: var(--ap-ink, #f4f4f5);
        }
        .fb-summary {
          margin: 0;
          font-size: 12px;
          color: var(--ap-ink-2, #b4b4bc);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .fb-row-meta {
          display: flex;
          align-items: center;
          gap: 6px;
          flex: none;
          font-size: 11px;
          color: var(--ap-ink-3, #8e94a0);
          font-family: var(--ap-font-mono, ui-monospace, monospace);
        }
        .fb-pill {
          display: inline-flex;
          align-items: center;
          height: 18px;
          padding: 0 6px;
          border-radius: 4px;
          font-size: 10.5px;
          font-weight: 500;
          border: 1px solid var(--ap-line, #1f2128);
          color: var(--ap-ink-2, #b4b4bc);
          background: var(--ap-surface-2, #17181e);
        }
        .fb-pill--cat-problem {
          color: var(--ap-bad-text, #f87171);
          border-color: var(--ap-bad-line, rgba(239, 68, 68, 0.25));
          background: var(--ap-bad-bg, rgba(239, 68, 68, 0.08));
        }
        .fb-pill--cat-suggestion {
          color: var(--ap-info-text, #93c5fd);
          border-color: var(--ap-info-line, rgba(59, 130, 246, 0.25));
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.08));
        }
        .fb-pill--st-open {
          color: var(--ap-warn-text, #fbbf24);
          border-color: var(--ap-warn-line, rgba(245, 158, 11, 0.26));
          background: var(--ap-warn-bg, rgba(245, 158, 11, 0.1));
        }
        .fb-pill--st-in_progress {
          color: var(--ap-info-text, #93c5fd);
          border-color: var(--ap-info-line, rgba(59, 130, 246, 0.26));
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.1));
        }
        .fb-pill--st-resolved {
          color: var(--ap-ok-text, #4ade80);
          border-color: var(--ap-ok-line, rgba(34, 197, 94, 0.26));
          background: var(--ap-ok-bg, rgba(34, 197, 94, 0.1));
        }
        .fb-pill--st-dismissed {
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-pill--device {
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          font-size: 10px;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-pill--version {
          font-family: var(--ap-font-mono, ui-monospace, monospace);
          color: var(--ap-violet, #a78bfa);
          border-color: rgba(167, 139, 250, 0.3);
          background: rgba(167, 139, 250, 0.1);
        }
        .fb-attach-icon {
          display: inline-flex;
          align-items: center;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-detail {
          border-top: 1px solid var(--ap-line, #1f2128);
          padding: 12px 14px 14px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .fb-stepper {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
          padding: 10px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
        }
        .fb-step {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .fb-step-dot {
          width: 20px;
          height: 20px;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex: none;
          font-size: 10px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-step.is-done .fb-step-dot {
          border-color: var(--ap-ok, #22c55e);
          background: var(--ap-ok-bg, rgba(34, 197, 94, 0.16));
          color: var(--ap-ok-text, #4ade80);
        }
        .fb-step.is-active .fb-step-dot {
          border-color: var(--ap-info, #60a5fa);
          color: var(--ap-info-text, #93c5fd);
        }
        .fb-step.is-muted .fb-step-dot {
          border-color: var(--ap-line-strong, #2e313b);
          background: var(--ap-surface-3, #1e2028);
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-step-copy {
          min-width: 0;
          display: flex;
          flex-direction: column;
        }
        .fb-step-copy strong {
          font-size: 11.5px;
        }
        .fb-step-copy small {
          font-size: 10.5px;
          color: var(--ap-ink-3, #8e94a0);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .fb-body-box {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .fb-message {
          margin: 0;
          font-size: 13px;
          line-height: 1.65;
          white-space: pre-wrap;
          word-break: break-word;
          color: var(--ap-ink, #f4f4f5);
        }
        .fb-attachment-link {
          display: inline-flex;
          flex-direction: column;
          gap: 4px;
          align-self: flex-start;
          text-decoration: none;
          font-size: 11px;
          color: var(--ap-info-text, #93c5fd);
        }
        .fb-attachment-link span {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .fb-attachment-img {
          max-width: 240px;
          max-height: 180px;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line, #1f2128);
          object-fit: cover;
        }
        .fb-diag-card {
          border: 1px solid var(--ap-line, #1f2128);
          background: var(--ap-surface, #111216);
          border-radius: var(--ap-r-md, 6px);
          padding: 9px 10px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .fb-diag-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 11px;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-diag-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .fb-diag-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 8px;
          border-radius: 4px;
          background: var(--ap-surface-2, #17181e);
          border: 1px solid var(--ap-line, #1f2128);
          font-size: 11px;
          font-family: var(--ap-font-mono, ui-monospace, monospace);
        }
        .fb-diag-pill em {
          font-style: normal;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-diag-pill strong {
          font-weight: 500;
          color: var(--ap-ink, #f4f4f5);
        }
        .fb-meta-editor {
          display: grid;
          grid-template-columns: 1fr minmax(180px, 240px);
          gap: 12px;
        }
        .fb-meta-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .fb-mini-label {
          font-size: 11px;
          font-weight: 600;
          color: var(--ap-ink-3, #8e94a0);
        }
        .fb-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
        }
        .fb-chip {
          height: 24px;
          padding: 0 8px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface, #111216);
          color: var(--ap-ink-2, #b4b4bc);
          font-size: 11px;
          cursor: pointer;
          transition: all 120ms ease;
        }
        .fb-chip:hover:not(:disabled) {
          border-color: var(--ap-ink-2, #b4b4bc);
          color: var(--ap-ink, #f4f4f5);
        }
        .fb-chip.is-selected {
          border-color: var(--ap-info, #60a5fa);
          background: var(--ap-info-bg, rgba(59, 130, 246, 0.14));
          color: var(--ap-info-text, #93c5fd);
        }
        .fb-inline-add {
          display: flex;
          gap: 6px;
          align-items: center;
        }
        .fb-inline-add input {
          flex: 1;
          min-width: 0;
          height: 26px;
          padding: 0 8px;
          border-radius: 4px;
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface, #111216);
          color: var(--ap-ink, #f4f4f5);
          font-size: 11.5px;
        }
        .fb-history {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .fb-timeline {
          margin: 0;
          padding: 0;
          list-style: none;
          display: flex;
          flex-direction: column;
          gap: 8px;
          border-left: 1px solid var(--ap-line-strong, #2e313b);
          margin-left: 5px;
          padding-left: 12px;
        }
        .fb-timeline li {
          position: relative;
        }
        .fb-timeline-dot {
          position: absolute;
          left: -16px;
          top: 5px;
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: var(--ap-info, #60a5fa);
        }
        .fb-timeline-meta {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 6px;
          font-size: 11px;
        }
        .fb-timeline-meta time {
          color: var(--ap-ink-3, #8e94a0);
          font-family: var(--ap-font-mono, ui-monospace, monospace);
        }
        .fb-timeline-content p {
          margin: 3px 0 0;
          font-size: 12px;
          color: var(--ap-ink-2, #b4b4bc);
          white-space: pre-wrap;
        }
        .fb-reply-box {
          display: flex;
          flex-direction: column;
          gap: 8px;
          border-top: 1px solid var(--ap-line, #1f2128);
          padding-top: 10px;
        }
        .fb-quick-replies {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .fb-reply-box textarea {
          width: 100%;
          resize: vertical;
          border-radius: var(--ap-r-md, 6px);
          border: 1px solid var(--ap-line-strong, #2e313b);
          background: var(--ap-surface, #111216);
          color: var(--ap-ink, #f4f4f5);
          padding: 8px 10px;
          font-size: 12.5px;
          line-height: 1.5;
        }
        .fb-detail-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .fb-error {
          margin: 0;
          font-size: 12px;
          color: var(--ap-bad-text, #f87171);
        }
        .fb-empty {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 28px 12px;
          border: 1px dashed var(--ap-line-strong, #2e313b);
          border-radius: var(--ap-r-lg, 8px);
          color: var(--ap-ink-3, #8e94a0);
          font-size: 12.5px;
        }
        .fb-load-more {
          display: flex;
          justify-content: center;
        }
        :global(.fb-spin) {
          animation: fbSpin 0.9s linear infinite;
        }
        @keyframes fbSpin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        @media (max-width: 720px) {
          .fb-notify-grid,
          .fb-meta-editor {
            grid-template-columns: 1fr;
          }
          .fb-stepper {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </section>
  );
}
