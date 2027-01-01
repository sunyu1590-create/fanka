"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { FileText, Package, Plus, Search, X } from "lucide-react";
import {
  MAX_COMMENT_REFERENCES,
  countCommentReferences,
  formatAppReferenceToken,
  formatPostReferenceToken,
} from "@/lib/comment-tokens";
import { cloudFetch } from "@/lib/cloud";
import "./comment-inline.css";

type PickerItem = {
  kind: "post" | "app";
  id: string;
  client_id: number | null;
  slug: string | null;
  title: string;
  subtitle: string;
  href: string;
};

export type CommentReferencePickerProps = {
  value: string;
  onInsert: (token: string) => void;
  authenticated?: boolean;
  disabled?: boolean;
  compact?: boolean;
  dark?: boolean;
  placement?: "top" | "bottom";
};

export default function CommentReferencePicker({
  value,
  onInsert,
  authenticated = false,
  disabled = false,
  compact = false,
  dark = false,
  placement = "top",
}: CommentReferencePickerProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"posts" | "apps">("posts");
  const [scope, setScope] = useState<"mine" | "all">(authenticated ? "mine" : "all");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [coords, setCoords] = useState<CSSProperties | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!authenticated && scope === "mine") setScope("all");
  }, [authenticated, scope]);

  const refCount = countCommentReferences(value);
  const effectiveScope = kind === "posts" && authenticated ? scope : "all";

  const updateCoords = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(332, Math.max(240, window.innerWidth - 24));
    const maxLeft = Math.max(12, window.innerWidth - width - 12);
    const left = Math.max(12, Math.min(rect.left, maxLeft));
    const spaceAbove = rect.top - 16;
    const spaceBelow = window.innerHeight - rect.bottom - 16;
    const openAbove = placement === "top" ? spaceAbove >= 220 || spaceAbove >= spaceBelow : spaceBelow < 220;
    if (openAbove) {
      setCoords({
        left,
        width,
        bottom: Math.max(12, window.innerHeight - rect.top + 8),
        maxHeight: Math.min(360, Math.max(180, spaceAbove - 8)),
      });
    } else {
      setCoords({
        left,
        width,
        top: Math.max(12, rect.bottom + 8),
        maxHeight: Math.min(360, Math.max(180, spaceBelow - 8)),
      });
    }
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) return;
    updateCoords();
    window.addEventListener("resize", updateCoords);
    window.addEventListener("scroll", updateCoords, true);
    return () => {
      window.removeEventListener("resize", updateCoords);
      window.removeEventListener("scroll", updateCoords, true);
    };
  }, [open, updateCoords]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          kind,
          scope: effectiveScope,
          q: query.trim(),
          limit: "15",
        });
        const response = await cloudFetch(`/api/v1/comments/reference-picker?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => null) as {
          data?: { items?: PickerItem[] };
          items?: PickerItem[];
          error?: string;
        } | null;
        if (!response.ok) {
          throw new Error(payload?.error || "加载引用列表失败");
        }
        const list = payload?.data?.items ?? payload?.items ?? [];
        if (!controller.signal.aborted) {
          setItems(Array.isArray(list) ? list : []);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setItems([]);
        setError(err instanceof Error ? err.message : "加载引用列表失败");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, kind, effectiveScope, query]);

  const handleToggle = () => {
    if (disabled) return;
    setHint(null);
    setOpen((prev) => {
      const next = !prev;
      if (next && authenticated && kind === "posts" && !query.trim()) {
        setScope("mine");
      }
      return next;
    });
  };

  const handlePick = (item: PickerItem) => {
    if (countCommentReferences(value) >= MAX_COMMENT_REFERENCES) {
      setHint(`每条评论最多引用 ${MAX_COMMENT_REFERENCES} 个文章或应用`);
      return;
    }
    const token = item.kind === "post"
      ? formatPostReferenceToken(String(item.client_id ?? item.id), item.title)
      : formatAppReferenceToken(item.slug || item.id, item.title);
    onInsert(token);
    setHint(null);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`cmt-ref-trigger${compact ? " is-compact" : ""}${dark ? " is-dark" : ""}`}
        aria-label="引用文章或应用"
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={handleToggle}
      >
        <Plus size={compact ? 16 : 13} strokeWidth={2.2} aria-hidden="true" />
        {!compact && <span>引用</span>}
        {refCount > 0 && <span className="cmt-ref-badge" aria-hidden="true">{refCount}</span>}
      </button>

      {mounted && open && coords && createPortal(
        <>
          <div
            className="cmt-ref-backdrop"
            role="presentation"
            onClick={() => setOpen(false)}
          />
          <div
            ref={popoverRef}
            className={`cmt-ref-popover${dark ? " is-dark" : ""}`}
            role="dialog"
            aria-label="引用文章或应用"
            style={coords}
          >
            <div className="cmt-ref-head">
              <div className="cmt-ref-tabs" role="tablist" aria-label="引用类型">
                <button
                  type="button"
                  role="tab"
                  aria-selected={kind === "posts"}
                  className={kind === "posts" ? "is-active" : ""}
                  onClick={() => { setKind("posts"); setHint(null); }}
                >
                  <FileText size={12} aria-hidden="true" />
                  <span>文章</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={kind === "apps"}
                  className={kind === "apps" ? "is-active" : ""}
                  onClick={() => { setKind("apps"); setHint(null); }}
                >
                  <Package size={12} aria-hidden="true" />
                  <span>应用</span>
                </button>
              </div>
              <div className="cmt-ref-head-right">
                <span className="cmt-ref-count">{refCount}/{MAX_COMMENT_REFERENCES}</span>
                <button
                  type="button"
                  className="cmt-ref-close"
                  aria-label="关闭引用选择器"
                  onClick={() => setOpen(false)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="cmt-ref-search-row">
              <label className="cmt-ref-search">
                <Search size={13} aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={kind === "posts" ? "搜索文章标题…" : "搜索应用名称…"}
                  aria-label={kind === "posts" ? "搜索文章" : "搜索应用"}
                />
              </label>
              {kind === "posts" && authenticated && (
                <button
                  type="button"
                  className="cmt-ref-scope"
                  onClick={() => setScope((prev) => (prev === "mine" ? "all" : "mine"))}
                  title="切换文章范围"
                >
                  {scope === "mine" ? "我发布的" : "全站公开"}
                </button>
              )}
            </div>

            {(hint || refCount >= MAX_COMMENT_REFERENCES) && (
              <p className="cmt-ref-hint" role="status">
                {hint || `已达上限：每条评论最多引用 ${MAX_COMMENT_REFERENCES} 个`}
              </p>
            )}

            <div className="cmt-ref-list">
              {loading && (
                <div className="cmt-ref-empty" role="status">正在搜索…</div>
              )}
              {!loading && error && (
                <div className="cmt-ref-empty" role="alert">{error}</div>
              )}
              {!loading && !error && items.length === 0 && (
                <div className="cmt-ref-empty">
                  <span>{kind === "posts" ? (effectiveScope === "mine" ? "暂无我发布的文章" : "没有找到匹配的文章") : "没有找到匹配的应用"}</span>
                  {kind === "posts" && effectiveScope === "mine" && (
                    <button
                      type="button"
                      className="cmt-ref-switch-btn"
                      onClick={() => setScope("all")}
                    >
                      切换到全站公开
                    </button>
                  )}
                </div>
              )}
              {!loading && !error && items.map((item) => (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  className={`cmt-ref-item${item.kind === "app" ? " is-app" : ""}`}
                  onClick={() => handlePick(item)}
                >
                  <span className="cmt-ref-item-icon" aria-hidden="true">
                    {item.kind === "post" ? <FileText size={13} /> : <Package size={13} />}
                  </span>
                  <span className="cmt-ref-item-copy">
                    <strong>{item.title}</strong>
                    {item.subtitle && <small>{item.subtitle}</small>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
