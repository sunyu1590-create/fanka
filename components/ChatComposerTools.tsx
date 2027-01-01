"use client";

import { DM_FILE_LIMIT_MB, DM_RETENTION_NOTE } from "@/lib/dm-files";
import { useCallback, useEffect, useRef, useState } from "react";
import { cloudFetch } from "@/lib/cloud";
import { emitGlobalNotice } from "./NoticeCenterProvider";
import {
  ArrowLeft, Bookmark, Camera, Check, FileText, Heart, Image as ImageIcon,
  Layers, Loader2, Search, Send, Sparkles, X,
} from "lucide-react";

export type PickerItem = {
  id: string;
  type: "post" | "ai_resource" | "series";
  title: string;
  excerpt?: string | null;
  cover?: string | null;
  author?: string | null;
  meta?: string | null;
};

type Category = "works" | "bookmarks" | "likes" | "history" | "series" | "ai";

const CATEGORIES: Array<{ id: Category; label: string }> = [
  { id: "works", label: "我的作品" },
  { id: "bookmarks", label: "收藏" },
  { id: "likes", label: "点赞" },
  { id: "history", label: "历史" },
  { id: "series", label: "合集" },
  { id: "ai", label: "AI 资源" },
];

const GRID = [
  { id: "album", label: "相册", icon: ImageIcon },
  { id: "camera", label: "拍摄", icon: Camera },
  { id: "file", label: "文件", icon: FileText },
  { id: "works", label: "作品", icon: Layers },
  { id: "bookmarks", label: "收藏", icon: Bookmark },
  { id: "likes", label: "点赞", icon: Heart },
  { id: "series", label: "合集", icon: Layers },
  { id: "ai", label: "AI 资源", icon: Sparkles },
] as const;

function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function ChatComposerTools({
  open, onClose, onImage, onFile, onShare, onNotice, disabled,
}: {
  open: boolean;
  onClose: () => void;
  onImage: (file: File, camera: boolean) => void | Promise<void>;
  onFile: (file: File) => void | Promise<void>;
  onShare: (items: PickerItem[], note: string, idempotencyKey: string) => Promise<Array<{ key: string; ok: boolean; error?: string }>>;
  onNotice: (message: string) => void;
  disabled?: boolean;
}) {
  const [picker, setPicker] = useState<Category | null>(null);
  const [items, setItems] = useState<PickerItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Record<string, PickerItem>>({});
  const [results, setResults] = useState<Record<string, { ok: boolean; error?: string; pending?: boolean }>>({});
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const sessionRef = useRef("");
  const albumRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) { setPicker(null); setSelected({}); setResults({}); setNote(""); setQuery(""); setAppliedQuery(""); }
  }, [open]);

  const load = useCallback(async (category: Category, nextPage: number, term: string, append: boolean) => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ view: "resources", category, page: String(nextPage), limit: "12" });
      if (term) params.set("q", term);
      const response = await cloudFetch(`/api/v1/share?${params.toString()}`, { cache: "no-store" });
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.error || "资源加载失败");
      const data = json?.data ?? json;
      const list: PickerItem[] = Array.isArray(data?.items) ? data.items : [];
      setItems((old) => append ? [...old, ...list] : list);
      setHasMore(Boolean(data?.has_more));
      setPage(nextPage);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "资源加载失败";
      setError(msg);
      emitGlobalNotice(msg, { kind: "error" });
    } finally { setLoading(false); }
  }, []);

  const openPicker = (category: Category) => {
    setPicker(category); setItems([]); setResults({}); setPage(1); setQuery(""); setAppliedQuery("");
    sessionRef.current = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    void load(category, 1, "", false);
  };

  const toggle = (item: PickerItem) => {
    const key = `${item.type}:${item.id}`;
    setSelected((old) => {
      const next = { ...old };
      if (next[key]) delete next[key]; else next[key] = item;
      return next;
    });
  };

  const sendSelected = async () => {
    const chosen = Object.entries(selected).filter(([key]) => results[key]?.ok !== true);
    if (!chosen.length || sending) return;
    setSending(true);
    setResults((old) => ({ ...old, ...Object.fromEntries(chosen.map(([key]) => [key, { ok: false, pending: true }])) }));
    try {
      const list = await onShare(chosen.map(([, item]) => item), note.trim(), sessionRef.current);
      const byKey = new Map(list.map((item) => [item.key, item]));
      setResults((old) => {
        const next = { ...old };
        for (const [key] of chosen) {
          const result = byKey.get(key);
          next[key] = result ? { ok: result.ok, error: result.error } : { ok: false, error: "未收到发送结果" };
        }
        return next;
      });
      const failed = list.filter((item) => !item.ok).length;
      if (failed) onNotice(`${list.length - failed} 个资源已发送，${failed} 个失败，可单独重试`);
      else onNotice(`${list.length} 个资源已发送`);
    } catch (cause) {
      onNotice(cause instanceof Error ? cause.message : "发送失败");
      setResults((old) => ({ ...old, ...Object.fromEntries(chosen.map(([key]) => [key, { ok: false, error: "发送失败" }])) }));
    } finally { setSending(false); }
  };

  if (!open) return null;

  return (
    <div className="chat-tools" role="dialog" aria-label="发送更多内容">
      <input ref={albumRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void onImage(file, false); onClose(); }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden
        onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void onImage(file, true); onClose(); }} />
      <input ref={fileRef} type="file" hidden accept={""}
        onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void onFile(file); onClose(); }} />

      {!picker ? (
        <div className="chat-tools-grid">
          {GRID.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} type="button" className="chat-tool-cell" disabled={disabled}
                onClick={() => {
                  if (item.id === "album") albumRef.current?.click();
                  else if (item.id === "camera") cameraRef.current?.click();
                  else if (item.id === "file") fileRef.current?.click();
                  else openPicker(item.id as Category);
                }}>
                <span className="chat-tool-icon"><Icon size={20} strokeWidth={1.7} /></span>
                <span>{item.label}</span>
              </button>
            );
          })}
          <p
            className="chat-tools-hint"
            style={{
              gridColumn: "1 / -1",
              margin: "10px 4px 2px",
              paddingTop: 10,
              borderTop: "1px solid color-mix(in srgb, var(--line) 85%, transparent)",
              color: "color-mix(in srgb, var(--ink) 72%, var(--muted))",
              fontSize: 11,
              lineHeight: 1.55,
            }}
          >
            支持图片、PDF、Word 等常见文件 · 单文件上限 {DM_FILE_LIMIT_MB.free} / {DM_FILE_LIMIT_MB.plus} / {DM_FILE_LIMIT_MB.pro} MB · {DM_RETENTION_NOTE}
          </p>
        </div>
      ) : (
        <div className="chat-picker">
          <header className="chat-picker-head">
            <button type="button" className="chat-tool-icon-btn" aria-label="返回更多功能"
              onClick={() => { setPicker(null); setSelected({}); setResults({}); }}>
              <ArrowLeft size={18} />
            </button>
            <strong>选择要分享的内容</strong>
            <button type="button" className="chat-tool-icon-btn" aria-label="关闭" onClick={onClose}><X size={18} /></button>
          </header>
          <div className="chat-picker-tabs" role="tablist" aria-label="资源分类">
            {CATEGORIES.map((category) => (
              <button type="button" key={category.id} role="tab" aria-selected={picker === category.id}
                className={picker === category.id ? "selected" : ""}
                onClick={() => openPicker(category.id)}>{category.label}</button>
            ))}
          </div>
          <form className="chat-picker-search" onSubmit={(event) => { event.preventDefault(); setAppliedQuery(query.trim()); void load(picker, 1, query.trim(), false); }}>
            <Search size={15} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={40} placeholder="搜索标题" aria-label="搜索资源" />
            <button type="submit">搜索</button>
          </form>

          <div className="chat-picker-list" role="listbox" aria-multiselectable="true">
            {loading && !items.length && <p className="chat-picker-empty"><Loader2 size={16} className="spin" /> 正在加载…</p>}
            {!loading && !items.length && <p className="chat-picker-empty">{error || (appliedQuery ? "没有匹配的资源" : "这里还没有可分享的内容")}</p>}
            {items.map((item) => {
              const key = `${item.type}:${item.id}`;
              const checked = Boolean(selected[key]);
              const result = results[key];
              return (
                <button type="button" role="option" aria-selected={checked} key={key}
                  className={`chat-picker-item${checked ? " selected" : ""}`}
                  onClick={() => toggle(item)}>
                  <span className="chat-picker-cover">
                    {item.cover ? <img src={item.cover} alt="" loading="lazy" /> : <span>{(item.title || "内").slice(0, 1)}</span>}
                  </span>
                  <span className="chat-picker-copy">
                    <strong>{item.title}</strong>
                    <small>{[item.author, item.type === "series" ? "合集" : item.type === "ai_resource" ? "AI 资源" : item.meta || "作品"].filter(Boolean).join(" · ")}</small>
                    {result?.error && <em>{result.error}</em>}
                  </span>
                  <span className={`chat-picker-check${checked ? " on" : ""}`}>
                    {result?.ok ? <Check size={13} /> : checked ? <Check size={13} /> : null}
                  </span>
                </button>
              );
            })}
            {hasMore && (
              <button type="button" className="chat-picker-more" disabled={loading}
                onClick={() => void load(picker, page + 1, appliedQuery, true)}>
                {loading ? "加载中…" : "加载更多"}
              </button>
            )}
          </div>

          <div className="chat-picker-footer">
            <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200}
              placeholder="添加留言（可选）" aria-label="分享留言" />
            <span className="chat-picker-count">已选 {Object.keys(selected).length}</span>
            <button type="button" className="chat-picker-send" disabled={!Object.keys(selected).length || sending}
              onClick={() => void sendSelected()}>
              {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
              {sending ? "发送中" : "发送"}
            </button>
          </div>
          {Object.values(results).some((item) => item.ok) && (
            <p className="chat-picker-note">已发送的资源会保留在会话中；私人列表来源不会展示给对方。</p>
          )}
          {Object.entries(results).some(([, item]) => !item.ok && !item.pending) && (
            <button type="button" className="chat-picker-retry" onClick={() => void sendSelected()}>重试失败项</button>
          )}
        </div>
      )}
    </div>
  );
}

export { sizeText };
