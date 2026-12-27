"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronUp, Link2, Plus, Search, X } from "lucide-react";
import { cloudRequest } from "@/lib/cloud";

export type QuickLinkAppItem = {
  id: string;
  slug?: string | null;
  name: string;
  tagline?: string | null;
  iconUrl?: string | null;
  status?: string | null;
  isMine?: boolean;
};

type LinkedAppsPayload = {
  linked?: QuickLinkAppItem[];
  candidates?: QuickLinkAppItem[];
};

const MAX_LINKED_APPS = 5;

function normalizeAppItem(raw: unknown): QuickLinkAppItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : typeof r.appId === "string" ? r.appId : "";
  if (!id) return null;
  return {
    id,
    slug: typeof r.slug === "string" ? r.slug : null,
    name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : "未命名应用",
    tagline: typeof r.tagline === "string" ? r.tagline : "",
    iconUrl: typeof r.iconUrl === "string" ? r.iconUrl : typeof r.icon_url === "string" ? r.icon_url : null,
    status: typeof r.status === "string" ? r.status : null,
    isMine: Boolean(r.isMine ?? r.is_mine),
  };
}

export default function PostLinkedAppsModal({
  open,
  postId,
  postTitle,
  onClose,
  onSaved,
  onNotice,
}: {
  open: boolean;
  postId: string;
  postTitle: string;
  onClose: () => void;
  onSaved?: (apps: QuickLinkAppItem[]) => void;
  onNotice: (msg: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [linked, setLinked] = useState<QuickLinkAppItem[]>([]);
  const [candidates, setCandidates] = useState<QuickLinkAppItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retrySeed, setRetrySeed] = useState(0);
  const hydratedPostRef = useRef<string | null>(null);
  const onNoticeRef = useRef(onNotice);
  onNoticeRef.current = onNotice;

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setDebouncedQuery("");
    setLinked([]);
    setCandidates([]);
    setLoadFailed(false);
    hydratedPostRef.current = null;
  }, [open, postId]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), trimmed ? 260 : 0);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  useEffect(() => {
    if (!open || !postId) return;
    let alive = true;
    const isFirstLoad = hydratedPostRef.current !== postId;
    if (isFirstLoad) setInitialLoading(true);
    else setSearching(true);
    setLoadFailed(false);

    const qs = debouncedQuery ? `?q=${encodeURIComponent(debouncedQuery)}` : "";
    void cloudRequest(`/api/v1/posts/${encodeURIComponent(postId)}/linked-apps${qs}`)
      .then((res) => {
        if (!alive) return;
        const data = (res || {}) as LinkedAppsPayload & { linkedApps?: unknown[]; items?: unknown[] };
        if (isFirstLoad) {
          const rawLinked = Array.isArray(data.linked)
            ? data.linked
            : Array.isArray(data.linkedApps)
              ? data.linkedApps
              : [];
          const nextLinked = rawLinked.map(normalizeAppItem).filter((x): x is QuickLinkAppItem => Boolean(x)).slice(0, MAX_LINKED_APPS);
          setLinked(nextLinked);
          hydratedPostRef.current = postId;
        }
        const rawCandidates = Array.isArray(data.candidates)
          ? data.candidates
          : Array.isArray(data.items)
            ? data.items
            : [];
        setCandidates(rawCandidates.map(normalizeAppItem).filter((x): x is QuickLinkAppItem => Boolean(x)));
      })
      .catch((err) => {
        if (!alive) return;
        if (isFirstLoad) setLoadFailed(true);
        onNoticeRef.current(err instanceof Error ? err.message : "加载关联应用失败");
      })
      .finally(() => {
        if (!alive) return;
        setInitialLoading(false);
        setSearching(false);
      });

    return () => {
      alive = false;
    };
  }, [open, postId, debouncedQuery, retrySeed]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, saving, onClose]);

  const linkedIds = useMemo(() => new Set(linked.map((a) => a.id)), [linked]);

  const { mineApps, otherApps } = useMemo(() => {
    const mine: QuickLinkAppItem[] = [];
    const others: QuickLinkAppItem[] = [];
    for (const app of candidates) {
      if (app.isMine) mine.push(app);
      else others.push(app);
    }
    return { mineApps: mine, otherApps: others };
  }, [candidates]);

  if (!open || typeof document === "undefined") return null;

  const moveLinked = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= linked.length) return;
    setLinked((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeLinked = (appId: string) => {
    setLinked((prev) => prev.filter((item) => item.id !== appId));
  };

  const toggleCandidate = (app: QuickLinkAppItem) => {
    if (linkedIds.has(app.id)) {
      removeLinked(app.id);
      return;
    }
    if (linked.length >= MAX_LINKED_APPS) {
      onNotice(`最多关联 ${MAX_LINKED_APPS} 款应用`);
      return;
    }
    setLinked((prev) => [...prev, app]);
  };

  const handleSave = async () => {
    if (saving || initialLoading) return;
    setSaving(true);
    try {
      await cloudRequest(
        `/api/v1/posts/${encodeURIComponent(postId)}/linked-apps`,
        { appIds: linked.map((a) => a.id) },
        "PUT",
      );
      onNotice("关联应用已保存");
      onSaved?.(linked);
      onClose();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : "保存关联应用失败");
    } finally {
      setSaving(false);
    }
  };

  const renderCandidateRow = (app: QuickLinkAppItem) => {
    const picked = linkedIds.has(app.id);
    const full = !picked && linked.length >= MAX_LINKED_APPS;
    return (
      <button
        key={app.id}
        type="button"
        className={`pla-candidate-row${picked ? " is-selected" : ""}${full ? " is-limit" : ""}`}
        onClick={() => toggleCandidate(app)}
        aria-pressed={picked}
      >
        <span className="pla-app-icon" aria-hidden="true">
          {app.iconUrl ? <img src={app.iconUrl} alt="" loading="lazy" /> : app.name.slice(0, 1)}
        </span>
        <span className="pla-app-copy">
          <span className="pla-app-title-line">
            <strong>{app.name}</strong>
            {app.isMine && <i className="pla-mine-badge">我的应用</i>}
          </span>
          {app.tagline ? <small>{app.tagline}</small> : null}
        </span>
        <span className={`pla-toggle-pill${picked ? " is-picked" : ""}`}>
          {picked ? (
            <>
              <Check size={13} aria-hidden="true" />
              <span>已关联</span>
            </>
          ) : (
            <>
              <Plus size={13} aria-hidden="true" />
              <span>添加</span>
            </>
          )}
        </span>
      </button>
    );
  };

  return createPortal(
    <div
      className="hk-poster-backdrop"
      style={{ zIndex: 9600 }}
      role="dialog"
      aria-modal="true"
      aria-label="关联应用"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="hk-poster-sheet hk-jelly-expand post-link-apps-sheet">
        <header className="hk-poster-head">
          <div className="pla-head-title">
            <Link2 size={16} aria-hidden="true" />
            <strong>关联应用 · {postTitle || "未命名作品"}</strong>
          </div>
          <button
            type="button"
            className="hk-plain-close"
            aria-label="关闭"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <section className="pla-section" aria-label="已关联应用">
          <div className="pla-section-head">
            <span>已关联应用</span>
            <small>{linked.length} / {MAX_LINKED_APPS}</small>
          </div>
          {linked.length ? (
            <ul className="pla-linked-list">
              {linked.map((app, index) => (
                <li key={app.id} className="pla-linked-row">
                  <span className="pla-app-icon is-sm" aria-hidden="true">
                    {app.iconUrl ? <img src={app.iconUrl} alt="" /> : app.name.slice(0, 1)}
                  </span>
                  <span className="pla-app-copy">
                    <strong>{app.name}</strong>
                    {app.tagline ? <small>{app.tagline}</small> : null}
                  </span>
                  <div className="pla-linked-actions">
                    <button
                      type="button"
                      className="pla-icon-btn"
                      disabled={index === 0}
                      aria-label={`上移 ${app.name}`}
                      onClick={() => moveLinked(index, -1)}
                    >
                      <ChevronUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="pla-icon-btn"
                      disabled={index === linked.length - 1}
                      aria-label={`下移 ${app.name}`}
                      onClick={() => moveLinked(index, 1)}
                    >
                      <ChevronDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="pla-icon-btn is-remove"
                      aria-label={`移除 ${app.name}`}
                      onClick={() => removeLinked(app.id)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pla-empty-hint">暂未关联应用，可从下方列表点击添加</p>
          )}
        </section>

        <section className="pla-section pla-candidates-section" aria-label="搜索并添加应用">
          <label className="mine-vis-search">
            <Search size={14} aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索应用名称或简介…"
              aria-label="搜索应用"
            />
            {query && (
              <button
                type="button"
                className="pla-search-clear"
                aria-label="清空搜索"
                onClick={() => setQuery("")}
              >
                <X size={13} />
              </button>
            )}
          </label>

          <div className="pla-candidate-list">
            {initialLoading ? (
              <p className="mine-vis-empty">正在加载应用列表…</p>
            ) : loadFailed ? (
              <div className="pla-error-box">
                <p>加载失败，请稍后重试</p>
                <button
                  type="button"
                  className="soft-button"
                  onClick={() => setRetrySeed((v) => v + 1)}
                >
                  重试
                </button>
              </div>
            ) : candidates.length === 0 ? (
              <p className="mine-vis-empty">
                {searching ? "正在搜索…" : debouncedQuery ? "没有匹配的应用" : "暂无可关联的已发布应用"}
              </p>
            ) : (
              <>
                {mineApps.length > 0 && (
                  <div className="pla-group">
                    <div className="pla-group-label">我的应用</div>
                    {mineApps.map(renderCandidateRow)}
                  </div>
                )}
                {otherApps.length > 0 && (
                  <div className="pla-group">
                    {mineApps.length > 0 && <div className="pla-group-label">全部已发布应用</div>}
                    {otherApps.map(renderCandidateRow)}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <div className="mine-vis-footer">
          <button type="button" className="soft-button" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void handleSave()}
            disabled={saving || initialLoading || loadFailed}
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
