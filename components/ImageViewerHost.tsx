"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type ViewerState = { urls: string[]; index: number; group: string } | null;

const MIN_SCALE = 1;
const MAX_SCALE = 5;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 全局图片查看器：正文 Markdown 图片、私聊图片等带 data-heika-viewer 标记的图片
 * 点击后统一在同一个 Lightbox 中打开，支持双指/滚轮缩放、拖拽、双击放大、多图切换、下载。
 */
export default function ImageViewerHost() {
  const [viewer, setViewer] = useState<ViewerState>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    mode: "none" | "pan" | "pinch";
    startX: number;
    startY: number;
    startTime: number;
    startScale: number;
    startOffset: { x: number; y: number };
    pinchDist: number;
    pinchMid: { x: number; y: number };
    moved: boolean;
  }>({
    mode: "none",
    startX: 0,
    startY: 0,
    startTime: 0,
    startScale: 1,
    startOffset: { x: 0, y: 0 },
    pinchDist: 0,
    pinchMid: { x: 0, y: 0 },
    moved: false,
  });

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const close = useCallback(() => {
    setViewer(null);
    reset();
  }, [reset]);

  const step = useCallback((delta: number) => {
    setViewer((prev) => {
      if (!prev) return prev;
      const next = (prev.index + delta + prev.urls.length) % prev.urls.length;
      return { ...prev, index: next };
    });
    reset();
  }, [reset]);

  const zoomBy = useCallback((factor: number) => {
    setScale((prev) => {
      const next = clamp(prev * factor, MIN_SCALE, MAX_SCALE);
      if (next === MIN_SCALE) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // 事件委托：任何标了 data-heika-viewer 的图片点击后进入查看器。
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const img = target?.closest?.("img[data-heika-viewer]") as HTMLImageElement | null;
      if (!img) return;
      if ((img as HTMLElement).closest(".hiv-root")) return;
      event.preventDefault();
      event.stopPropagation();
      const group = img.getAttribute("data-heika-viewer-group") || "default";
      const scope = img.closest(`[data-heika-viewer-scope="${group}"]`) || document;
      const all = Array.from(scope.querySelectorAll(`img[data-heika-viewer][data-heika-viewer-group="${group}"]`)) as HTMLImageElement[];
      const urls = all.map((item) => item.currentSrc || item.src).filter((url) => Boolean(url));
      const index = Math.max(0, all.indexOf(img));
      reset();
      setViewer({ urls: urls.length ? urls : [img.currentSrc || img.src], index: urls.length ? index : 0, group });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [reset]);

  const currentUrl = viewer ? viewer.urls[viewer.index] || "" : "";

  // 键盘操作 + 锁滚动
  useEffect(() => {
    if (!viewer) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
      else if (event.key === "+" || event.key === "=") zoomBy(1.25);
      else if (event.key === "-") zoomBy(0.8);
      else if (event.key === "0") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [viewer, close, step, zoomBy, reset]);

  const onWheel = (event: React.WheelEvent) => {
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.15 : 0.87);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const list = Array.from(pointers.current.values());
    if (list.length === 1) {
      gesture.current = {
        ...gesture.current,
        mode: "pan",
        startX: event.clientX,
        startY: event.clientY,
        startTime: Date.now(),
        startScale: scale,
        startOffset: offset,
        moved: false,
      };
    } else if (list.length === 2) {
      const [a, b] = list;
      gesture.current = {
        ...gesture.current,
        mode: "pinch",
        pinchDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        pinchMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        startScale: scale,
        startOffset: offset,
        moved: true,
      };
    }
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const list = Array.from(pointers.current.values());
    if (gesture.current.mode === "pinch" && list.length >= 2) {
      const [a, b] = list;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const nextScale = clamp((gesture.current.startScale * dist) / gesture.current.pinchDist, MIN_SCALE, MAX_SCALE);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const ratio = nextScale / gesture.current.startScale;
      const dx = (gesture.current.startOffset.x - gesture.current.pinchMid.x) * ratio + (mid.x - gesture.current.pinchMid.x);
      const dy = (gesture.current.startOffset.y - gesture.current.pinchMid.y) * ratio + (mid.y - gesture.current.pinchMid.y);
      setScale(nextScale);
      setOffset({ x: dx, y: dy });
      return;
    }
    if (gesture.current.mode === "pan" && list.length === 1) {
      const dx = event.clientX - gesture.current.startX;
      const dy = event.clientY - gesture.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) gesture.current.moved = true;
      if (gesture.current.startScale > 1.01) {
        setOffset({ x: gesture.current.startOffset.x + dx, y: gesture.current.startOffset.y + dy });
      }
    }
  };

  const onPointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (g.mode === "pan" && g.startScale <= 1.01 && !g.moved) {
      // 单击空白关闭仅在点击背景时触发，由 stage onClick 处理
    }
    if (g.mode === "pan" && g.startScale <= 1.01 && pointers.current.size === 0) {
      const dx = event.clientX - g.startX;
      const dy = event.clientY - g.startY;
      const elapsed = Date.now() - g.startTime;
      if (viewer && viewer.urls.length > 1 && Math.abs(dx) > 72 && Math.abs(dy) < 70 && elapsed < 520) {
        step(dx < 0 ? 1 : -1);
      }
    }
    if (pointers.current.size === 0) gesture.current.mode = "none";
    if (pointers.current.size === 1) {
      const [only] = Array.from(pointers.current.values());
      gesture.current = {
        ...gesture.current,
        mode: "pan",
        startX: only.x,
        startY: only.y,
        startTime: Date.now(),
        startScale: scale,
        startOffset: offset,
        moved: false,
      };
    }
  };

  const download = useCallback(async () => {
    if (!currentUrl) return;
    const clean = currentUrl.split("?")[0];
    const guessed = clean.split("/").pop() || `image-${Date.now()}.jpg`;
    const fileName = /\.[a-z0-9]{2,5}$/i.test(guessed) ? guessed : `${guessed}.jpg`;
    try {
      const res = await fetch(currentUrl, { credentials: "omit" });
      if (!res.ok) throw new Error("download failed");
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    } catch {
      window.open(currentUrl, "_blank", "noopener,noreferrer");
    }
  }, [currentUrl]);

  const openOriginal = useCallback(() => {
    if (currentUrl) window.open(currentUrl, "_blank", "noopener,noreferrer");
  }, [currentUrl]);

  const transform = useMemo(
    () => `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
    [offset.x, offset.y, scale],
  );

  if (!viewer) return null;

  const canNavigate = viewer.urls.length > 1;

  return (
    <div className="hiv-root" role="dialog" aria-modal="true" aria-label="图片查看器">
      <div
        ref={stageRef}
        className="hiv-stage"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={(event) => {
          if (event.target === stageRef.current) close();
        }}
      >
        <img
          key={currentUrl}
          className="hiv-image"
          src={currentUrl}
          alt=""
          draggable={false}
          style={{ transform, transition: pointers.current.size ? "none" : "transform .18s ease" }}
          onDoubleClick={() => {
            if (scale > 1.05) reset();
            else setScale(2.4);
          }}
        />
      </div>

      <div className="hiv-top">
        <button type="button" className="hiv-icon-btn" onClick={close} aria-label="关闭查看器">关闭</button>
        <span className="hiv-counter">{viewer.index + 1} / {viewer.urls.length}</span>
      </div>

      {canNavigate && (
        <>
          <button type="button" className="hiv-nav hiv-prev" onClick={() => step(-1)} aria-label="上一张">‹</button>
          <button type="button" className="hiv-nav hiv-next" onClick={() => step(1)} aria-label="下一张">›</button>
        </>
      )}

      <div className="hiv-toolbar" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" onClick={() => zoomBy(0.8)} disabled={scale <= 1.01} aria-label="缩小">−</button>
        <span className="hiv-zoom-label">{Math.round(scale * 100)}%</span>
        <button type="button" onClick={() => zoomBy(1.25)} disabled={scale >= MAX_SCALE} aria-label="放大">＋</button>
        <button type="button" onClick={reset} disabled={scale <= 1.01 && offset.x === 0 && offset.y === 0} aria-label="复位">复位</button>
        <span className="hiv-divider" aria-hidden="true" />
        <button type="button" onClick={() => void download()} aria-label="下载图片">下载</button>
        <button type="button" onClick={openOriginal} aria-label="在新窗口打开原图">新窗口</button>
      </div>
      <p className="hiv-hint">双指缩放 · 双击放大 · 左右滑动切换</p>
    </div>
  );
}
