"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Expand, Share2, X } from "lucide-react";
import { openMediaViewer } from "@/lib/media-viewer";
import { stopBackdropScroll, useBodyScrollLock } from "@/lib/useBodyScrollLock";
import {
  renderSharePoster,
  type SharePosterInput,
  type SharePosterProgress,
  type SharePosterTemplate,
} from "@/lib/swiss-poster";

const TEMPLATES: ReadonlyArray<{ id: SharePosterTemplate; label: string }> = [
  { id: "showcase", label: "产品展示" },
  { id: "compact", label: "紧凑交互" },
  { id: "fusion", label: "内容融合" },
];

export default function SharePosterSheet({
  open,
  input,
  defaultTemplate = "showcase",
  onClose,
  onNotice,
}: {
  open: boolean;
  input: SharePosterInput;
  defaultTemplate?: SharePosterTemplate;
  onClose: () => void;
  onNotice?: (text: string) => void;
}) {
  const [template, setTemplate] = useState<SharePosterTemplate>(defaultTemplate);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [progress, setProgress] = useState<SharePosterProgress | null>(null);
  const [error, setError] = useState("");

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    setTemplate(defaultTemplate);
  }, [open, defaultTemplate]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    let currentUrl = "";
    setError("");
    setProgress({ percent: 5, label: "准备生成" });
    void renderSharePoster(input, template, (p) => {
      if (alive) setProgress(p);
    })
      .then((nextBlob) => {
        if (!alive) return;
        currentUrl = URL.createObjectURL(nextBlob);
        setBlob(nextBlob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return currentUrl;
        });
        setProgress(null);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "海报生成失败");
        setProgress(null);
      });
    return () => {
      alive = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [open, input, template]);

  if (!open || typeof document === "undefined") return null;

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement("a");
    link.href = previewUrl;
    link.download = `heika-poster-${template}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onNotice?.("已保存分享海报");
  };

  const handleShare = async () => {
    if (blob && typeof navigator !== "undefined" && navigator.share && navigator.canShare) {
      const file = new File([blob], `heika-poster-${template}.png`, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ title: input.title, url: input.url, files: [file] });
          return;
        } catch {
          // 用户取消分享则静默
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(input.url);
      onNotice?.("已复制分享链接，可配合海报发送");
    } catch {
      onNotice?.("请先保存海报后再分享");
    }
  };

  const handleInspectFullscreen = () => {
    if (!previewUrl) return;
    // 严格复用全站统一自研媒体查看器，不另写灯箱
    openMediaViewer({
      items: [{ url: previewUrl, type: "image", title: `${input.title} · 分享海报` }],
      index: 0,
      group: "share-poster",
    });
  };

  return createPortal(
    <div
      className="hk-poster-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="分享海报预览"
      style={{ overscrollBehavior: "contain" }}
      onWheel={stopBackdropScroll}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="hk-poster-sheet hk-jelly-expand">
        <header className="hk-poster-head">
          <strong>分享海报</strong>
          <button type="button" className="icon-button" aria-label="关闭" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div
          className="hk-poster-templates"
          role="tablist"
          aria-label="海报模板"
          style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}
        >
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={template === t.id}
              className={`hk-poster-tpl-btn${template === t.id ? " is-active" : ""}`}
              onClick={() => setTemplate(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="hk-poster-stage">
          {progress ? (
            <div className="hk-poster-loading" role="status">
              <span>{progress.label} · {progress.percent}%</span>
              <progress max={100} value={progress.percent} />
            </div>
          ) : error ? (
            <p className="hk-poster-error">{error}</p>
          ) : previewUrl ? (
            <button
              type="button"
              className="hk-poster-preview-btn"
              onClick={handleInspectFullscreen}
              aria-label="点击查看大图"
            >
              <img src={previewUrl} alt="分享海报预览" />
              <span className="hk-poster-zoom-tip"><Expand size={14} /> 大图预览</span>
            </button>
          ) : null}
        </div>

        <footer className="hk-poster-actions">
          <button type="button" className="soft-button" disabled={!previewUrl} onClick={handleDownload}>
            <Download size={15} />
            <span>保存到本地</span>
          </button>
          <button type="button" className="primary-button" disabled={!previewUrl} onClick={() => void handleShare()}>
            <Share2 size={15} />
            <span>分享海报</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
