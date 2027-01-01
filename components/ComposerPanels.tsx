"use client";

import { memo, useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Bold, Code, FileText, Heading2, ImagePlus, Link2, List, ListOrdered, Minus, Paperclip, Quote, X } from "lucide-react";
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENT_FILES, formatAttachmentSize, type PostAttachment } from "@/lib/attachments";
import { resolvePastedText } from "@/lib/clipboard";
import { ANY_IMAGE_ACCEPT } from "@/lib/image-compression";
import { MarkdownContent } from "./MarkdownContent";

/** Shared sheet keeps the editor mounted, restores focus and traps keyboard navigation. */
export function ComposerSheet({ title, children, onClose, full = false }: { title: string; children: ReactNode; onClose: () => void; full?: boolean }) {
  const label = useId();
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close.current(); }
      if (event.key !== "Tab") return;
      const focusable = [...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),[tabindex="0"],summary,a[href]') || [])].filter((item) => item.getClientRects().length);
      const first = focusable[0], last = focusable.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    root.current?.addEventListener("keydown", keys);
    const element = root.current;
    return () => { element?.removeEventListener("keydown", keys); document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return createPortal(<div className={`composer-sheet-backdrop${full ? " is-full" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={label} className="composer-sheet"><header><button type="button" aria-label={`返回编辑，当前：${title}`} onClick={onClose}><ArrowLeft size={19}/></button><h2 id={label}>{title}</h2><button type="button" onClick={onClose}>完成</button></header><div className="composer-sheet-scroll">{children}</div></div></div>, document.body);
}

/** 图标化 Markdown 工具栏：统一 Lucide 图标 + 可访问名称，支持横向滚动。 */
const MD_TOOLS: { label: string; before: string; after: string; Icon: typeof Bold }[] = [
  { label: "粗体", before: "**", after: "**", Icon: Bold },
  { label: "标题", before: "\n## ", after: "", Icon: Heading2 },
  { label: "引用", before: "\n> ", after: "", Icon: Quote },
  { label: "列表", before: "\n- ", after: "", Icon: List },
  { label: "编号", before: "\n1. ", after: "", Icon: ListOrdered },
  { label: "链接", before: "[", after: "](https://)", Icon: Link2 },
  { label: "代码", before: "`", after: "`", Icon: Code },
  { label: "代码块", before: "\n```\n", after: "\n```\n", Icon: FileText },
  { label: "分割线", before: "\n\n---\n\n", after: "", Icon: Minus },
];

export const ComposerTextEditor = memo(function ComposerTextEditor({
  title,
  body,
  error,
  onTitle,
  onBody,
  onPasteFiles,
  onInsertInlineImage,
}: {
  title: string;
  body: string;
  error: "" | "title" | "body";
  onTitle: (value: string) => void;
  onBody: (value: string) => void;
  onPasteFiles?: (files: FileList) => void;
  onInsertInlineImage?: (file: File) => Promise<string | null>;
}) {
  const titleRef = useRef<HTMLTextAreaElement>(null), bodyRef = useRef<HTMLTextAreaElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const caretRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const [inlineImageUploading, setInlineImageUploading] = useState(false);
  const [mode, setMode] = useState<"write" | "preview" | "split">("write");
  useLayoutEffect(() => {
    for (const element of [titleRef.current, mode !== "preview" ? bodyRef.current : null]) {
      if (element) {
        element.style.height = "auto";
        element.style.height = `${element.scrollHeight}px`;
      }
    }
  }, [title, body, mode]);
  useEffect(() => {
    let width = 0;
    const resize = () => {
      const nextWidth = titleRef.current?.clientWidth || 0;
      if (nextWidth === width) return; width = nextWidth;
      for (const element of [titleRef.current, bodyRef.current]) if (element) { element.style.height = "auto"; element.style.height = `${element.scrollHeight}px`; }
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (titleRef.current) observer?.observe(titleRef.current);
    window.addEventListener("resize", resize); resize();
    return () => { observer?.disconnect(); window.removeEventListener("resize", resize); };
  }, []);

  const insert = (before: string, after = "") => {
    const input = bodyRef.current;
    if (!input) return;
    const start = input.selectionStart, end = input.selectionEnd;
    const selected = body.slice(start, end);
    const next = `${body.slice(0, start)}${before}${selected}${after}${body.slice(end)}`;
    if (next.length > 5000) return;
    onBody(next);
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + before.length, start + before.length + selected.length); });
  };

  /** 把文本插到光标处，超长则截断而不是整段丢弃。 */
  const insertTextAtCaret = (raw: string, explicitPos?: { start: number; end: number }) => {
    const input = bodyRef.current;
    const start = explicitPos ? Math.min(explicitPos.start, body.length) : (input ? input.selectionStart : body.length);
    const end = explicitPos ? Math.min(explicitPos.end, body.length) : (input ? input.selectionEnd : body.length);
    const room = 5000 - (body.length - (end - start));
    if (room <= 0) return;
    const text = raw.length > room ? raw.slice(0, room) : raw;
    const next = `${body.slice(0, start)}${text}${body.slice(end)}`;
    onBody(next);
    requestAnimationFrame(() => {
      if (!input) return;
      input.focus();
      const caret = start + text.length;
      input.setSelectionRange(caret, caret);
      caretRef.current = { start: caret, end: caret };
    });
  };

  const handleInlineImagePick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !onInsertInlineImage || inlineImageUploading) return;
    const savedPos = { ...caretRef.current };
    setInlineImageUploading(true);
    try {
      const url = await onInsertInlineImage(file);
      if (!url) return;
      const beforeChar = savedPos.start > 0 ? body[savedPos.start - 1] : "";
      const prefix = savedPos.start === 0 || beforeChar === "\n" ? "" : "\n\n";
      insertTextAtCaret(`${prefix}![插图](${url})\n\n`, savedPos);
    } finally {
      setInlineImageUploading(false);
    }
  };

  /**
   * 粘贴：单个纯链接自动变 Markdown 链接；带格式的内容（网页 / 文档 / Notion）
   * 先把 HTML 转成等价 Markdown 再插入，其余按纯文本清洗后插入。
   * 统一走这里，保证网页端与 APP 端粘出来的正文结构一致。
   */
  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (event.clipboardData.files && event.clipboardData.files.length > 0 && onPasteFiles) {
      const hasImage = Array.from(event.clipboardData.files).some((f) => f.type.startsWith("image/"));
      if (hasImage) {
        event.preventDefault();
        onPasteFiles(event.clipboardData.files);
        return;
      }
    }
    const plain = event.clipboardData.getData("text/plain");
    const html = event.clipboardData.getData("text/html");
    const trimmed = plain.trim();
    if (!html && /^https?:\/\/[^\s]+$/i.test(trimmed)) {
      event.preventDefault();
      let label = trimmed;
      try { label = new URL(trimmed).hostname.replace(/^www\./, ""); } catch { /* 保持原始地址 */ }
      insertTextAtCaret(`[${label}](${trimmed})`);
      return;
    }
    const resolved = resolvePastedText(plain, html);
    if (!resolved) return;
    // 内容没被改写（纯文本、无不可见字符）时交给浏览器默认行为，保留原生撤销栈。
    if (!html && resolved === plain) return;
    event.preventDefault();
    insertTextAtCaret(resolved);
  };

  const handleBodyKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.metaKey || event.ctrlKey)) return;
    const k = event.key.toLowerCase();
    if (k === "b") {
      event.preventDefault();
      insert("**", "**");
    } else if (k === "k") {
      event.preventDefault();
      insert("[", "](https://)");
    } else if (k === "e") {
      event.preventDefault();
      insert("`", "`");
    }
  };

  const bodyWords = body.trim().replace(/\s+/g, "").length;
  const readingMinutes = bodyWords > 0 ? Math.max(1, Math.ceil(bodyWords / 350)) : 0;
  const preview = body.trim();

  return <section className="composer-writing" aria-label="创作编辑区">
    <label className="composer-title-field">
      <span className="sr-only">标题</span>
      <textarea ref={titleRef} value={title} onChange={(event) => onTitle(event.target.value.replace(/\n/g, ""))} maxLength={80} rows={1} placeholder="为内容写一个标题" aria-label="标题" aria-invalid={error === "title"} />
      <small className="composer-field-count">{title.length}/80</small>
    </label>
    {error === "title" && <p role="alert" className="composer-field-error">请填写标题。</p>}

    <div className={`composer-body-shell${mode === "split" ? " is-split" : ""}`}>
      <div className="composer-body-head">
        <div className="composer-mode-switch" role="tablist" aria-label="正文编辑模式">
          <button type="button" role="tab" aria-selected={mode === "write"} className={mode === "write" ? "selected" : ""} onClick={() => setMode("write")}>写作</button>
          <button type="button" role="tab" aria-selected={mode === "preview"} className={mode === "preview" ? "selected" : ""} onClick={() => setMode("preview")}>预览</button>
          <button type="button" role="tab" aria-selected={mode === "split"} className={`composer-split-tab${mode === "split" ? " selected" : ""}`} onClick={() => setMode("split")}>分栏对照</button>
        </div>
        <span className="composer-body-stat">
          {bodyWords > 0 ? `${bodyWords} 字 · ${readingMinutes}m` : "0 字"}
        </span>
      </div>

      {mode !== "preview" && (
        <div className="composer-md-toolbar" role="toolbar" aria-label="Markdown 工具栏" onMouseDown={(event) => event.preventDefault()}>
          {onInsertInlineImage && (
            <>
              <input
                ref={inlineImageInputRef}
                type="file"
                accept={ANY_IMAGE_ACCEPT}
                style={{ display: "none" }}
                onChange={(event) => void handleInlineImagePick(event)}
              />
              <button
                type="button"
                aria-label="在光标处插入图片"
                title="在光标处插入图片"
                disabled={inlineImageUploading}
                onClick={() => {
                  const input = bodyRef.current;
                  caretRef.current = input
                    ? { start: input.selectionStart, end: input.selectionEnd }
                    : { start: body.length, end: body.length };
                  inlineImageInputRef.current?.click();
                }}
                tabIndex={-1}
                style={{ color: "var(--accent, #d6b36a)", fontWeight: 600 }}
              >
                <ImagePlus size={15} aria-hidden="true" />
                <span className="composer-md-btn-label" aria-hidden="true">{inlineImageUploading ? "上传中…" : "插入图片"}</span>
              </button>
            </>
          )}
          {MD_TOOLS.map(({ label, before, after, Icon }) => (
            <button type="button" key={label} aria-label={label} title={label} onClick={() => insert(before, after)} tabIndex={-1}>
              <Icon size={15} aria-hidden="true" />
              <span className="composer-md-btn-label" aria-hidden="true">{label}</span>
            </button>
          ))}
        </div>
      )}

      {mode === "write" ? (
        <label className="composer-body-field">
          <span className="sr-only">正文</span>
          <textarea ref={bodyRef} value={body} onChange={(event) => onBody(event.target.value)} onKeyDown={handleBodyKeyDown} onPaste={handlePaste} maxLength={5000} rows={8} placeholder="写下你想分享的内容…" aria-label="正文" aria-invalid={error === "body"} />
        </label>
      ) : mode === "split" ? (
        <div className="composer-body-split">
          <label className="composer-body-field">
            <span className="sr-only">正文</span>
            <textarea ref={bodyRef} value={body} onChange={(event) => onBody(event.target.value)} onKeyDown={handleBodyKeyDown} onPaste={handlePaste} maxLength={5000} rows={10} placeholder={"左侧输入 Markdown，右侧实时排版预览…"} aria-label="正文" aria-invalid={error === "body"} />
          </label>
          <div className="composer-body-preview is-split-pane">
            {preview ? <MarkdownContent source={preview} /> : <p className="composer-body-empty">右侧实时显示黑卡排版效果…</p>}
          </div>
        </div>
      ) : (
        <div className="composer-body-preview">
          {preview ? <MarkdownContent source={preview} /> : <p className="composer-body-empty">还没有正文，回到「写作」开始输入。</p>}
        </div>
      )}
    </div>
    {error === "body" && <p role="alert" className="composer-field-error">请填写正文。</p>}
    <p className="composer-body-foot">
      <span>{body.length}/5000</span>
    </p>
  </section>;
});

type Media = {
  id: string;
  url: string;
  status: string;
  progress?: number;
  uploadPhase?: "uploading" | "processing";
  error?: string;
  mediaKind?: "image" | "live_photo" | "video";
  motionUrl?: string;
};
export const ComposerMediaStrip = memo(function ComposerMediaStrip({ images, coverIndex, busy, onSelect, onRetry, onRemove, onMove, onAdd }: { images: Media[]; coverIndex: number; busy: boolean; onSelect: (id: string) => void; onRetry: (id: string) => void; onRemove?: (id: string) => void; onMove: (from: number, to: number) => void; onAdd: (files: FileList | null) => void }) {
  const root = useRef<HTMLDivElement>(null), dragId = useRef<string | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const mouse = useRef<{id:string;x:number;y:number} | null>(null);
  const suppressClick = useRef(0);
  const imagesRef = useRef(images), moveRef = useRef(onMove);
  imagesRef.current = images; moveRef.current = onMove;
  useEffect(() => {
    const element = root.current;
    const move = (event: TouchEvent) => {
      if (!dragId.current) return;
      event.preventDefault();
      const touch = event.touches[0]; if (!touch) return;
      const target = document.elementFromPoint(touch.clientX,touch.clientY)?.closest<HTMLElement>("[data-composer-image]");
      const from = imagesRef.current.findIndex((image) => image.id === dragId.current), to = Number(target?.dataset.index);
      if (target && from >= 0 && to !== from) moveRef.current(from,to);
    };
    const end = () => { if (timer.current) clearTimeout(timer.current); if(dragId.current) suppressClick.current=Date.now()+300; dragId.current = null; setActive(null); };
    element?.addEventListener("touchmove",move,{passive:false});
    element?.addEventListener("touchend",end); element?.addEventListener("touchcancel",end);
    return () => { end(); element?.removeEventListener("touchmove",move); element?.removeEventListener("touchend",end); element?.removeEventListener("touchcancel",end); };
  }, []);
  const moveAt = (x:number,y:number) => {
    const element=root.current;if(!element||!dragId.current)return;
    const bounds=element.getBoundingClientRect();
    if(x<bounds.left+28)element.scrollLeft-=14;else if(x>bounds.right-28)element.scrollLeft+=14;
    const target=document.elementFromPoint(x,y)?.closest<HTMLElement>("[data-composer-image]");
    const from=imagesRef.current.findIndex(image=>image.id===dragId.current),to=Number(target?.dataset.index);
    if(target&&from>=0&&from!==to)moveRef.current(from,to);
  };
  return <div ref={root} className="composer-media-strip" aria-label="内容图片"
    onPointerDown={event=>{if(event.pointerType!=="mouse"||event.button!==0||busy)return;const target=(event.target as HTMLElement).closest<HTMLElement>("[data-composer-image]");if(target?.dataset.composerImage)mouse.current={id:target.dataset.composerImage,x:event.clientX,y:event.clientY};}}
    onPointerMove={event=>{const start=mouse.current;if(!start)return;if(!dragId.current&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<6)return;event.preventDefault();dragId.current=start.id;setActive(start.id);if(!event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.setPointerCapture(event.pointerId);moveAt(event.clientX,event.clientY);}}
    onPointerUp={event=>{if(dragId.current)suppressClick.current=Date.now()+300;mouse.current=null;dragId.current=null;setActive(null);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);}}
    onPointerCancel={()=>{mouse.current=null;dragId.current=null;setActive(null);}}>
    {images.map((image,index)=><figure key={image.id} data-composer-image={image.id} data-index={index} draggable={false} className={active===image.id?"is-dragging":""}
      onTouchStart={()=>{if(!busy)timer.current=setTimeout(()=>{dragId.current=image.id;setActive(image.id);},350);}}
      onTouchMove={()=>{if(!dragId.current&&timer.current)clearTimeout(timer.current);}}>
      <button type="button" draggable={false} aria-label={image.mediaKind === "live_photo" ? `预览第 ${index+1} 个实况动图` : image.mediaKind === "video" ? `预览第 ${index+1} 个视频` : `预览第 ${index+1} 张图片`} onClick={()=>{if(Date.now()>suppressClick.current)onSelect(image.id);}}>
        {(image.mediaKind === "video" && (!image.url || image.url.startsWith("blob:") || /\.(?:mp4|webm|mov|m4v|m3u8)(?:\?.*)?$/i.test(image.url))) || (image.mediaKind === "live_photo" && !image.url && Boolean(image.motionUrl))
          ? <video src={image.motionUrl || image.url} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }} />
          : <img src={image.url} alt={image.mediaKind === "live_photo" ? `第 ${index+1} 个实况动图` : `第 ${index+1} 张图片`} draggable={false}/>}
      </button>
      {coverIndex===index&&<span className="composer-cover-badge">封面</span>}
      {image.mediaKind==="live_photo"&&<span className="composer-kind-badge is-live" aria-label="实况动图"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" strokeDasharray="2.5 2.5"/><circle cx="12" cy="12" r="5.4"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/></svg>LIVE</span>}
      {image.mediaKind==="video"&&<span className="composer-kind-badge is-video" aria-label="视频">视频</span>}
      {image.status==="uploading"&&<span className="composer-image-state">{image.uploadPhase === "processing" ? "服务器处理中…" : `上传 ${image.progress ?? 0}%`}<progress max={100} value={image.progress ?? 0} aria-label={`第 ${index+1} 个媒体上传 ${image.progress ?? 0}%`}/></span>}
      {image.status==="failed"&&<button type="button" className="composer-image-retry" disabled={busy} title={image.error || "上传失败，点击重试"} onClick={()=>onRetry(image.id)}>{image.error?.includes("超时") ? "超时 · 重试" : "失败 · 重试"}</button>}
      {onRemove&&(image.status==="ready"||image.status==="failed"||image.status==="uploading")&&<button type="button" className="composer-image-cancel" disabled={busy} aria-label={image.status==="uploading"?`取消上传第 ${index+1} 个媒体`:`移除第 ${index+1} 个媒体`} title={image.status==="uploading"?"取消上传":"移除媒体"} onClick={(event)=>{event.stopPropagation();onRemove(image.id);}}>×</button>}
    </figure>)}
    {images.length<9&&<label className="composer-media-add"><ImagePlus size={23}/><span>添加媒体</span><input type="file" accept={ANY_IMAGE_ACCEPT} multiple disabled={busy} onChange={event=>{onAdd(event.target.files);event.currentTarget.value="";}}/></label>}
  </div>;
});

/** AI 内容的附件区：最多 3 个、单文件 30 MB、合计 50 MB，名额全服每天 20 个。 */
export const ComposerAttachments = memo(function ComposerAttachments({ items, quota, busy, error, progress, retryAvailable, onAdd, onRetry, onRemove }: {
  items: PostAttachment[];
  quota: { used: number; limit: number | null; remaining: number | null; is_unlimited?: boolean } | null;
  busy: boolean;
  error: string;
  progress: number | null;
  retryAvailable: boolean;
  onAdd: (files: FileList | null) => void;
  onRetry: () => void;
  onRemove: (path: string) => void;
}) {
  const total = items.reduce((sum, item) => sum + item.size, 0);
  return <section className="composer-attachments" aria-label="附件">
    <div className="composer-section-heading">
      <span><strong>附件</strong><small>{items.length}/{MAX_ATTACHMENT_FILES}</small></span>
      <span>{quota ? (quota.is_unlimited || quota.limit === null ? "无限 ∞" : `剩余 ${quota.remaining}/${quota.limit}`) : "…"}</span>
    </div>
    {items.length > 0 && <ul className="composer-attachment-list">
      {items.map((item) => <li key={item.path}>
        <span className="composer-attachment-icon" aria-hidden="true"><Paperclip size={15}/></span>
        <span className="composer-attachment-copy">
          <strong title={item.name}>{item.name}</strong>
          <small>{formatAttachmentSize(item.size)} · {item.name.split(".").pop()?.toUpperCase()}</small>
        </span>
        <button type="button" aria-label={`移除 ${item.name}`} disabled={busy} onClick={() => onRemove(item.path)}><X size={15}/></button>
      </li>)}
    </ul>}
    <div className="composer-attachment-foot">
      {items.length < MAX_ATTACHMENT_FILES ? <label className={`composer-attachment-add${busy ? " is-busy" : ""}`}>
        <Paperclip size={15}/>
        <span>{busy ? `上传中 ${progress ?? 0}%` : "添加附件"}</span>
        <input type="file" accept={ATTACHMENT_ACCEPT} disabled={busy} onChange={(event) => { onAdd(event.target.files); event.currentTarget.value = ""; }} />
      </label> : <span className="composer-attachment-limit">已达 {MAX_ATTACHMENT_FILES} 个上限</span>}
      {items.length > 0 && <span className={`composer-attachment-total${total > 50 * 1024 * 1024 ? " is-over" : ""}`}>{formatAttachmentSize(total)} / 50 MB</span>}
    </div>
    {busy && <progress className="composer-attachment-progress" max={100} value={progress ?? 0} aria-label={`附件上传 ${progress ?? 0}%`} />}
    {retryAvailable && !busy && <button type="button" className="composer-save-retry" onClick={onRetry}>重试失败附件</button>}
    {error && <p role="alert" className="composer-field-error">{error}</p>}
  </section>;
});
