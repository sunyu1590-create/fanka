"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Maximize2, Minimize2, X } from "lucide-react";
import CommentReferencePicker from "./CommentReferencePicker";

/**
 * 统一评论编辑器
 *
 * 高度由“内容行数”驱动，而不是聚焦状态：
 * - 空内容 / 单行：一行高度，不预留空白；
 * - 2-4 行：随内容自然长高；
 * - 超过上限：输入框内部滚动，并出现“展开”入口；
 * - 展开后：移动端接近全屏，桌面端宽幅面板，保留光标、选区与滚动位置。
 */

export type CommentComposerProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void | Promise<void>;
  sending?: boolean;
  replyLabel?: string | null;
  onCancelReply?: () => void;
  avatar?: string | null;
  name?: string;
  maxLength?: number;
  disabled?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  /** 外部触发展开（例如点击“回复”） */
  expandSignal?: number;
  placeholder?: string;
  authenticated?: boolean;
  showReferencePicker?: boolean;
};

const COMPACT_MAX = 96;

function lineCount(value: string): number {
  if (!value) return 1;
  return value.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 28)), 0);
}

export default function CommentComposer({
  value,
  onChange,
  onSubmit,
  sending = false,
  replyLabel,
  onCancelReply,
  avatar,
  name = "探",
  maxLength = 1000,
  disabled = false,
  inputRef,
  expandSignal = 0,
  placeholder = "分享你的想法……",
  authenticated = false,
  showReferencePicker = true,
}: CommentComposerProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const panelRef = useRef<HTMLTextAreaElement | null>(null);
  const savedSelection = useRef<{ start: number; end: number; scroll: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [panelCount, setPanelCount] = useState(0);

  const setRefs = useCallback((node: HTMLTextAreaElement | null) => {
    innerRef.current = node;
    if (inputRef) inputRef.current = node;
  }, [inputRef]);

  // 高度只跟随内容；空内容恒为一行。
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el || expanded) return;
    el.style.height = "auto";
    const next = Math.min(Math.max(el.scrollHeight, 20), COMPACT_MAX);
    el.style.height = `${next}px`;
    setOverflowing(el.scrollHeight > COMPACT_MAX + 1);
  }, [value, expanded]);

  useEffect(() => {
    if (expandSignal > 0) openPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandSignal]);

  const openPanel = () => {
    const el = innerRef.current;
    if (el) {
      savedSelection.current = { start: el.selectionStart, end: el.selectionEnd, scroll: el.scrollTop };
    }
    setExpanded(true);
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.focus();
      const sel = savedSelection.current;
      if (sel) {
        panel.setSelectionRange(sel.start, sel.end);
        panel.scrollTop = sel.scroll;
      }
      setPanelCount(panel.value.length);
    });
  };

  const closePanel = () => {
    const panel = panelRef.current;
    const sel = panel ? { start: panel.selectionStart, end: panel.selectionEnd, scroll: panel.scrollTop } : null;
    setExpanded(false);
    requestAnimationFrame(() => {
      const el = innerRef.current;
      if (!el) return;
      el.focus();
      if (sel) {
        el.setSelectionRange(sel.start, sel.end);
        el.scrollTop = sel.scroll;
      }
    });
  };

  // 展开面板时锁定背景滚动
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  const submit = () => {
    if (!value.trim() || sending || disabled) return;
    if (expanded) setExpanded(false);
    void onSubmit();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // 中文输入法选词期间不触发发送
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const canSend = Boolean(value.trim()) && !sending && !disabled;

  const insertTokenAtCursor = useCallback((token: string, target: HTMLTextAreaElement | null) => {
    const start = target?.selectionStart ?? value.length;
    const end = target?.selectionEnd ?? value.length;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const leadSpace = before && !/\s$/.test(before) ? " " : "";
    const trailSpace = after && !/^\s/.test(after) ? " " : " ";
    const piece = `${leadSpace}${token}${trailSpace}`;
    const next = `${before}${piece}${after}`;
    if (next.length > maxLength) return;
    onChange(next);
    if (expanded) setPanelCount(next.length);
    const caret = before.length + piece.length;
    requestAnimationFrame(() => {
      if (!target) return;
      target.focus({ preventScroll: true });
      try {
        target.setSelectionRange(caret, caret);
      } catch {
        /* ignore */
      }
    });
  }, [value, maxLength, onChange, expanded]);

  return (
    <>
      <form
        className={`cmt-composer heika-solid-glass${replyLabel ? " is-reply" : ""}`}
        onSubmit={(event) => { event.preventDefault(); submit(); }}
      >
        {replyLabel && (
          <div className="cmt-reply-chip">
            <span>回复 @{replyLabel}</span>
            {onCancelReply && (
              <button type="button" aria-label="取消回复" onClick={onCancelReply}><X size={12} /></button>
            )}
          </div>
        )}
        <div className="cmt-row">
          <span className="cmt-avatar" aria-hidden="true">
            <span>{(name || "探").slice(0, 1)}</span>
            {avatar && <img src={avatar} alt="" onError={(event) => { event.currentTarget.dataset.failed = "true"; }} />}
          </span>
          <div className="cmt-field">
            <textarea
              ref={setRefs}
              value={value}
              rows={1}
              placeholder={placeholder}
              maxLength={maxLength}
              aria-label="评论内容"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={onKeyDown}
              style={{ height: 20 }}
            />
            {overflowing && (
              <button type="button" className="cmt-expand" onClick={openPanel} aria-label="展开编辑器">
                <Maximize2 size={12} /> 展开
              </button>
            )}
          </div>
          {showReferencePicker && (
            <CommentReferencePicker
              value={value}
              onInsert={(token) => insertTokenAtCursor(token, innerRef.current)}
              authenticated={authenticated}
              disabled={sending || disabled}
              compact
            />
          )}
          {canSend && (
            <button type="submit" className="cmt-send" aria-label="发送评论" disabled={sending}>
              <ArrowUp size={16} strokeWidth={2.6} />
            </button>
          )}
        </div>
      </form>

      {expanded && (
        <div className="cmt-panel-mask" role="dialog" aria-modal="true" aria-label="编辑评论">
          <div className="cmt-panel heika-solid-glass">
            <header className="cmt-panel-head">
              <button type="button" className="cmt-panel-close" onClick={closePanel} aria-label="收起编辑器">
                <Minimize2 size={16} />
              </button>
              <strong>写评论</strong>
              <span className="cmt-panel-count">{panelCount}/{maxLength}</span>
            </header>
            {replyLabel && (
              <div className="cmt-reply-chip cmt-panel-reply">
                <span>回复 @{replyLabel}</span>
                {onCancelReply && (
                  <button type="button" aria-label="取消回复" onClick={onCancelReply}><X size={12} /></button>
                )}
              </div>
            )}
            <textarea
              ref={panelRef}
              className="cmt-panel-body"
              value={value}
              maxLength={maxLength}
              placeholder={placeholder}
              aria-label="评论内容"
              onChange={(event) => {
                onChange(event.target.value);
                setPanelCount(event.target.value.length);
              }}
              onKeyDown={onKeyDown}
            />
            <footer className="cmt-panel-foot">
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                {showReferencePicker && (
                  <CommentReferencePicker
                    value={value}
                    onInsert={(token) => insertTokenAtCursor(token, panelRef.current)}
                    authenticated={authenticated}
                    disabled={sending || disabled}
                  />
                )}
                <span>{sending ? "正在发布…" : "支持换行，Enter 发送"}</span>
              </div>
              <button type="button" className="cmt-panel-send" disabled={!canSend} onClick={submit}>
                {sending ? "发布中" : "发布"}
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
