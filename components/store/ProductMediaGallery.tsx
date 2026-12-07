"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff, X } from "lucide-react";

export type StoreMediaItem = { type: "image" | "video"; url: string; name?: string };

export default function ProductMediaGallery({ items, title }: { items: StoreMediaItem[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  useEffect(() => { setIndex(0); setFailed(false); setZoomOpen(false); }, [items]);
  const current = items[index] || items[0];
  if (!current) return null;
  return (
    <div className="store-detail-cover store-detail-gallery">
      {failed ? <div className="store-media-failed"><ImageOff size={20} /><span>展示媒体暂时无法加载</span></div> : current.type === "video" ? (
        <video key={current.url} src={current.url} controls playsInline preload="metadata" onError={() => setFailed(true)} aria-label={`${title} 视频预览`} />
      ) : (
        <button type="button" className="store-gallery-image-button" aria-label="放大查看图片" onClick={() => setZoomOpen(true)}>
          <img key={current.url} src={current.url} alt={current.name || title} onError={() => setFailed(true)} />
        </button>
      )}
      {items.length > 1 && <>
        <button type="button" className="store-gallery-nav prev" aria-label="上一张" onClick={() => { setIndex((value) => (value + items.length - 1) % items.length); setFailed(false); }}><ChevronLeft size={18} /></button>
        <button type="button" className="store-gallery-nav next" aria-label="下一张" onClick={() => { setIndex((value) => (value + 1) % items.length); setFailed(false); }}><ChevronRight size={18} /></button>
        <span className="store-gallery-count">{index + 1} / {items.length}</span>
      </>}
      {zoomOpen && current.type === "image" && <div className="store-gallery-zoom" role="dialog" aria-modal="true" aria-label="图片预览" onClick={() => setZoomOpen(false)}>
        <button type="button" aria-label="关闭图片预览" onClick={() => setZoomOpen(false)}><X size={21} /></button>
        <img src={current.url} alt={current.name || title} onClick={(event) => event.stopPropagation()} />
      </div>}
    </div>
  );
}
