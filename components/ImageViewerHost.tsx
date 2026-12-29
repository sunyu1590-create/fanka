"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Info, Maximize2, MoreHorizontal, Pause, PictureInPicture2, Play, Repeat, RotateCcw, Share2, Volume2, VolumeX, X } from "lucide-react";
import {
  OPEN_MEDIA_VIEWER_EVENT,
  type MediaViewerItem,
  type OpenMediaViewerPayload,
} from "@/lib/media-viewer";
import { formatFileSize } from "@/lib/image-compression";
import { resolveInitialMediaMuted, setLastMediaMuted, subscribeMediaMuteChange } from "@/lib/media-mute-pref";
import { cloudFetch } from "@/lib/cloud";
import { emitGlobalNotice } from "./NoticeCenterProvider";
import type { SharePayload } from "./SharePanel";

const ImageEditor = dynamic(() => import("./ImageEditor"), { ssr: false });
const SharePanel = dynamic(() => import("./SharePanel"), { ssr: false });
const LivePhotoViewer = dynamic(() => import("./LivePhotoViewer"), { ssr: false });

type ViewerState = { items: MediaViewerItem[]; index: number; group: string } | null;

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function safeNavUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function safeMediaSrc(value: string | null | undefined, allowBlob = false): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
  if (allowBlob && trimmed.startsWith("blob:")) return trimmed;
  return safeNavUrl(trimmed);
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * 全局统一媒体查看器（图片 + 视频）：
 * 1. 正文 Markdown 图片、详情封面、应用中心画廊、首页 Banner 等均统一在此打开；
 * 2. 视频完全采用黑卡自定义播放控制条，禁止调用浏览器原生 controls 或 requestFullscreen。
 */
export default function ImageViewerHost() {
  const [viewer, setViewer] = useState<ViewerState>(null);
  const [editedUrls, setEditedUrls] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [displaySrc, setDisplaySrc] = useState("");
  const [loadPct, setLoadPct] = useState<number | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [fetchedBytes, setFetchedBytes] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef<number | null>(null);
  const editedUrlsRef = useRef<Record<string, string>>({});
  editedUrlsRef.current = editedUrls;
  const [shareOpen, setShareOpen] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [shareTarget, setShareTarget] = useState<{ type: string; id: string } | null>(null);

  // 桌面端悬浮小窗（自定义画中画，非浏览器原生 PiP：支持小/中/大档位 + 边缘无极拖拽缩放 + 吸附贴边）
  const [pipMode, setPipMode] = useState(false);
  const [pipPos, setPipPos] = useState<{ x: number; y: number } | null>(null);
  const [pipWidth, setPipWidth] = useState<number>(300);
  const [pipResizing, setPipResizing] = useState(false);
  const pipDragRef = useRef<{ active: boolean; mode: "move" | "resize-l" | "resize-nw"; startX: number; startY: number; origX: number; origY: number; origW: number } | null>(null);

  useEffect(() => {
    try {
      const savedW = Number(window.localStorage.getItem("heika-pip-width") || 300);
      if (Number.isFinite(savedW) && savedW >= 180 && savedW <= 560) setPipWidth(savedW);
    } catch { /* ignore */ }
    setVideoMuted(resolveInitialMediaMuted());
    return subscribeMediaMuteChange(({ muted: nextMuted }) => {
      setVideoMuted(nextMuted);
      if (videoRef.current) videoRef.current.muted = nextMuted;
    });
  }, []);

  const applyPipWidth = useCallback((nextW: number, persist = true) => {
    const maxW = typeof window !== "undefined" ? Math.min(560, window.innerWidth - 28) : 560;
    const clamped = clamp(Math.round(nextW), 180, Math.max(220, maxW));
    setPipWidth((prev) => {
      setPipPos((pos) => {
        if (!pos || typeof window === "undefined") return pos;
        const delta = prev - clamped;
        const rightHalf = pos.x + prev / 2 >= window.innerWidth / 2;
        const nx = rightHalf ? pos.x + delta : pos.x;
        return {
          x: clamp(nx, 12, Math.max(12, window.innerWidth - clamped - 12)),
          y: clamp(pos.y, 12, Math.max(12, window.innerHeight - 160)),
        };
      });
      return clamped;
    });
    if (persist) {
      try { window.localStorage.setItem("heika-pip-width", String(clamped)); } catch { /* ignore */ }
    }
  }, []);

  const cyclePipSize = useCallback(() => {
    if (pipWidth < 260) applyPipWidth(300);
    else if (pipWidth < 360) applyPipWidth(400);
    else applyPipWidth(220);
  }, [applyPipWidth, pipWidth]);

  // 视频专属自定义播放器状态
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const [videoLoop, setVideoLoop] = useState(false);
  const [videoRate, setVideoRate] = useState<number>(1);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoBuffered, setVideoBuffered] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [videoLoadPct, setVideoLoadPct] = useState<number | null>(null);
  const [videoWaiting, setVideoWaiting] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideControlsTimer = useRef<number | null>(null);

  const suppressClickUntil = useRef(0);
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

  const currentItem = viewer ? viewer.items[viewer.index] || null : null;
  const isLivePhoto = Boolean(currentItem?.kind === "live_photo" && currentItem?.motionUrl);
  const isVideo = !isLivePhoto && currentItem?.type === "video";
  const originalUrl = currentItem?.url || "";
  const isEdited = !isVideo && !isLivePhoto && Boolean(originalUrl && editedUrls[originalUrl]);
  const currentUrl = originalUrl ? (isVideo || isLivePhoto ? originalUrl : editedUrls[originalUrl] || originalUrl) : "";

  const clearHideTimer = useCallback(() => {
    if (hideControlsTimer.current !== null) {
      window.clearTimeout(hideControlsTimer.current);
      hideControlsTimer.current = null;
    }
  }, []);

  const revealControls = useCallback((autoHide = true) => {
    setControlsVisible(true);
    clearHideTimer();
    if (autoHide && videoPlaying) {
      hideControlsTimer.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2600);
    }
  }, [clearHideTimer, videoPlaying]);

  useEffect(() => () => {
    clearHideTimer();
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    for (const blobUrl of Object.values(editedUrlsRef.current)) {
      if (blobUrl.startsWith("blob:")) URL.revokeObjectURL(blobUrl);
    }
  }, [clearHideTimer]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 2200);
  }, []);

  // 切换条目时重置视频状态并尝试自动播放（浏览器策略阻止时保持暂停态显示播放钮）。
  useEffect(() => {
    setVideoPlaying(false);
    setVideoTime(0);
    setVideoDuration(0);
    setVideoBuffered(0);
    setVideoReady(false);
    setVideoLoadPct(isVideo ? 0 : null);
    setVideoWaiting(false);
    setVideoError(null);
    setControlsVisible(true);
    setNaturalSize(null);
    setFetchedBytes(null);
    setInfoOpen(false);
    if (!isVideo) setPipMode(false);
    if (!isVideo || !currentUrl) return;
    const node = videoRef.current;
    if (!node) return;
    node.playbackRate = videoRate;
    node.muted = videoMuted;
    const playAttempt = node.play();
    if (playAttempt && typeof playAttempt.catch === "function") {
      playAttempt.catch(() => {
        setVideoPlaying(false);
      });
    }
  }, [isVideo, currentUrl, viewer?.index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = videoRate;
  }, [videoRate]);

  const applyVideoMuted = useCallback((next: boolean) => {
    setVideoMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
    setLastMediaMuted(next);
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = videoMuted;
  }, [videoMuted]);

  // 图片真实加载进度：流式读取字节并换算百分比，失败时退回原生 img 直连。
  useEffect(() => {
    if (!currentUrl || editing || isVideo || isLivePhoto) return;
    const safeSrc = safeMediaSrc(currentUrl, true);
    if (!safeSrc) {
      setLoadPct(null);
      setDisplaySrc("");
      return;
    }
    let cancelled = false;
    let objectUrl = "";
    let xhr: XMLHttpRequest | null = null;
    setImageLoaded(false);
    setLoadPct(null);
    setDisplaySrc("");
    if (safeSrc.startsWith("blob:")) {
      setDisplaySrc(safeSrc);
      return;
    }
    try {
      xhr = new XMLHttpRequest();
      xhr.open("GET", safeSrc, true);
      xhr.responseType = "blob";
      xhr.onprogress = (event) => {
        if (cancelled) return;
        if (event.lengthComputable && event.total > 0) {
          setLoadPct(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        } else {
          setLoadPct((prev) => prev ?? 0);
        }
      };
      xhr.onload = () => {
        if (cancelled) return;
        if (xhr && xhr.status >= 200 && xhr.status < 300 && xhr.response) {
          const blob = xhr.response as Blob;
          objectUrl = URL.createObjectURL(blob);
          setFetchedBytes(blob.size || null);
          setLoadPct(100);
          setDisplaySrc(objectUrl);
          setImageLoaded(true);
        } else {
          setLoadPct(null);
          setDisplaySrc(currentUrl);
        }
      };
      xhr.onerror = () => {
        if (cancelled) return;
        setLoadPct(null);
        setDisplaySrc(currentUrl);
      };
      xhr.send();
    } catch {
      setDisplaySrc(currentUrl);
    }
    return () => {
      cancelled = true;
      if (xhr) xhr.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentUrl, editing, isVideo, isLivePhoto]);

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const close = useCallback(() => {
    try {
      videoRef.current?.pause();
    } catch { /* ignore */ }
    setViewer(null);
    setPipMode(false);
    setEditing(false);
    setActionsOpen(false);
    setInfoOpen(false);
    reset();
  }, [reset]);

  const step = useCallback((delta: number) => {
    try {
      videoRef.current?.pause();
    } catch { /* ignore */ }
    setViewer((prev) => {
      if (!prev || prev.items.length < 2) return prev;
      const next = (prev.index + delta + prev.items.length) % prev.items.length;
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

  const toggleVideoPlay = useCallback(() => {
    const node = videoRef.current;
    if (!node) return;
    if (node.paused || node.ended) {
      if (node.ended) node.currentTime = 0;
      void node.play().then(() => {
        setVideoPlaying(true);
        revealControls(true);
      }).catch(() => {
        setVideoPlaying(false);
      });
    } else {
      node.pause();
      setVideoPlaying(false);
      revealControls(false);
    }
  }, [revealControls]);

  const seekVideo = useCallback((ratio: number) => {
    const node = videoRef.current;
    if (!node || !Number.isFinite(node.duration) || node.duration <= 0) return;
    const clamped = clamp(ratio, 0, 1);
    node.currentTime = clamped * node.duration;
    setVideoTime(node.currentTime);
    revealControls(true);
  }, [revealControls]);

  const cycleRate = useCallback(() => {
    setVideoRate((prev) => {
      const idx = PLAYBACK_RATES.indexOf(prev as typeof PLAYBACK_RATES[number]);
      return PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    });
    revealControls(true);
  }, [revealControls]);

  // 编程式打开事件（Banner 展开、应用画廊、详情视频等均统一走这里）。
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenMediaViewerPayload>).detail;
      if (!detail?.items?.length) return;
      const items = detail.items.filter((entry) => Boolean(safeMediaSrc(entry?.url, entry?.type !== "video")));
      if (!items.length) return;
      reset();
      setEditing(false);
      setActionsOpen(false);
      setPipMode(false);
      setInfoOpen(false);
      setViewer({
        items,
        index: clamp(detail.index ?? 0, 0, items.length - 1),
        group: detail.group || "custom",
      });
    };
    window.addEventListener(OPEN_MEDIA_VIEWER_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_MEDIA_VIEWER_EVENT, onOpen);
  }, [reset]);

  // 事件委托：任何标了 data-heika-viewer 的图片或视频点击后统一进入查看器。
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const el = target?.closest?.("img[data-heika-viewer], video[data-heika-viewer]") as (HTMLImageElement | HTMLVideoElement) | null;
      if (!el) return;
      if (el.closest(".hiv-root")) return;
      event.preventDefault();
      event.stopPropagation();
      const group = el.getAttribute("data-heika-viewer-group") || "default";
      const scope = el.closest(`[data-heika-viewer-scope="${group}"]`) || document;
      const all = Array.from(
        scope.querySelectorAll(`img[data-heika-viewer][data-heika-viewer-group="${group}"], video[data-heika-viewer][data-heika-viewer-group="${group}"]`),
      ) as (HTMLImageElement | HTMLVideoElement)[];
      const items: MediaViewerItem[] = all
        .map((node) => {
          const type: "image" | "video" = node.tagName.toLowerCase() === "video" || node.getAttribute("data-heika-viewer-type") === "video" ? "video" : "image";
          const url = node.currentSrc || node.getAttribute("src") || "";
          const poster = type === "video" ? (node as HTMLVideoElement).poster || undefined : undefined;
          const title = node.getAttribute("data-heika-viewer-title") || node.getAttribute("aria-label") || (node as HTMLImageElement).alt || undefined;
          return { url, type, poster, title };
        })
        .filter((entry) => Boolean(safeMediaSrc(entry.url, entry.type !== "video")));
      const clickedUrl = el.currentSrc || el.getAttribute("src") || "";
      const safeClickedUrl = safeMediaSrc(clickedUrl, el.tagName.toLowerCase() !== "video");
      const index = Math.max(0, all.indexOf(el));
      reset();
      setEditing(false);
      setActionsOpen(false);
      if (items.length) {
        setViewer({ items, index: Math.min(index, items.length - 1), group });
      } else if (safeClickedUrl) {
        setViewer({
          items: [{ url: safeClickedUrl, type: el.tagName.toLowerCase() === "video" ? "video" : "image" }],
          index: 0,
          group,
        });
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [reset]);

  // 键盘操作 + 锁滚动（小窗模式下释放页面滚动，允许边看视频边浏览内容）
  useEffect(() => {
    if (!viewer || editing || pipMode) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (actionsOpen) setActionsOpen(false);
        else if (infoOpen) setInfoOpen(false);
        else close();
      } else if (actionsOpen) return;
      else if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
      else if (isVideo && event.key === " ") {
        event.preventDefault();
        toggleVideoPlay();
      } else if (isVideo && (event.key === "m" || event.key === "M")) {
        applyVideoMuted(!videoMuted);
        revealControls(true);
      } else if (isVideo && (event.key === "p" || event.key === "P")) {
        setPipMode(true);
      } else if (!isVideo && (event.key === "i" || event.key === "I")) {
        setInfoOpen((prev) => !prev);
      } else if (!isVideo && (event.key === "+" || event.key === "=")) zoomBy(1.25);
      else if (!isVideo && event.key === "-") zoomBy(0.8);
      else if (!isVideo && event.key === "0") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [viewer, editing, pipMode, actionsOpen, infoOpen, isVideo, videoMuted, applyVideoMuted, close, step, zoomBy, reset, toggleVideoPlay, revealControls]);

  // 滚轮围绕鼠标光标所在位置平滑缩放（而非仅居中缩放）；Live Photo 由 LivePhotoViewer 自管缩放与拖拽
  const onWheel = (event: React.WheelEvent) => {
    if (isVideo || isLivePhoto || pipMode) return;
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.15 : 0.87;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) {
      zoomBy(factor);
      return;
    }
    const localX = event.clientX - (rect.left + rect.width / 2);
    const localY = event.clientY - (rect.top + rect.height / 2);
    setScale((prev) => {
      const next = clamp(prev * factor, MIN_SCALE, MAX_SCALE);
      if (next <= 1.01) {
        setOffset({ x: 0, y: 0 });
        return 1;
      }
      const ratio = next / prev;
      setOffset((cur) => {
        const maxX = (rect.width * (next - 1)) / 2;
        const maxY = (rect.height * (next - 1)) / 2;
        return {
          x: clamp((cur.x - localX) * ratio + localX, -maxX, maxX),
          y: clamp((cur.y - localY) * ratio + localY, -maxY, maxY),
        };
      });
      return next;
    });
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (isVideo || isLivePhoto) return;
    const stage = event.currentTarget as HTMLElement;
    try { stage.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    suppressClickUntil.current = Date.now() + 400;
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
    if (list.length > 2) gesture.current.moved = true;
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (isLivePhoto) return;
    if (isVideo) {
      revealControls(true);
      return;
    }
    if (!pointers.current.has(event.pointerId)) return;
    if (gesture.current.mode !== "none") suppressClickUntil.current = Date.now() + 400;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const list = Array.from(pointers.current.values());
    if (gesture.current.mode === "pinch" && list.length >= 2) {
      const [a, b] = list;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const nextScale = clamp((gesture.current.startScale * dist) / gesture.current.pinchDist, MIN_SCALE, MAX_SCALE);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const ratio = nextScale / gesture.current.startScale;
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const localMidX = mid.x - cx;
      const localMidY = mid.y - cy;
      const startMidX = gesture.current.pinchMid.x - cx;
      const startMidY = gesture.current.pinchMid.y - cy;
      const dx = (gesture.current.startOffset.x - startMidX) * ratio + localMidX;
      const dy = (gesture.current.startOffset.y - startMidY) * ratio + localMidY;
      setScale(nextScale);
      setOffset(nextScale <= 1.01 ? { x: 0, y: 0 } : { x: dx, y: dy });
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

  const onPointerCancel = (event: React.PointerEvent) => {
    if (isVideo || isLivePhoto) return;
    pointers.current.delete(event.pointerId);
    suppressClickUntil.current = Date.now() + 400;
    if (pointers.current.size === 0) {
      gesture.current.mode = "none";
      if (scale <= 1.01) setOffset({ x: 0, y: 0 });
    }
  };

  const onPointerEnd = (event: React.PointerEvent) => {
    if (isVideo || isLivePhoto) return;
    const g = gesture.current;
    suppressClickUntil.current = Date.now() + 400;
    pointers.current.delete(event.pointerId);
    if (g.mode === "pinch" || g.moved) {
      setScale((prev) => {
        if (prev <= 1.01) {
          setOffset({ x: 0, y: 0 });
          return 1;
        }
        setOffset((cur) => {
          const rect = stageRef.current?.getBoundingClientRect();
          const maxX = rect ? (rect.width * (prev - 1)) / 2 : 0;
          const maxY = rect ? (rect.height * (prev - 1)) / 2 : 0;
          return { x: clamp(cur.x, -maxX, maxX), y: clamp(cur.y, -maxY, maxY) };
        });
        return prev;
      });
    }
    if (g.mode === "pan" && g.startScale <= 1.01 && pointers.current.size === 0) {
      const dx = event.clientX - g.startX;
      const dy = event.clientY - g.startY;
      const elapsed = Date.now() - g.startTime;
      if (viewer && viewer.items.length > 1 && Math.abs(dx) > 72 && Math.abs(dy) < 70 && elapsed < 520) {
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
        moved: true,
      };
    }
  };

  const download = useCallback(async () => {
    if (!currentUrl) return;
    if (!isVideo && currentUrl.startsWith("blob:")) {
      const a = document.createElement("a");
      a.href = currentUrl;
      a.download = `heika-edited-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("已开始保存编辑图片");
      return;
    }
    const clean = currentUrl.split("?")[0];
    const defaultName = isVideo ? `video-${Date.now()}.mp4` : `image-${Date.now()}.jpg`;
    const guessed = clean.split("/").pop() || defaultName;
    const fileName = /\.[a-z0-9]{2,5}$/i.test(guessed) ? guessed : `${guessed}.${isVideo ? "mp4" : "jpg"}`;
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
      const safeUrl = safeNavUrl(currentUrl);
      if (safeUrl) window.open(safeUrl, "_blank", "noopener,noreferrer");
    }
  }, [currentUrl, isVideo, showToast]);

  const revertEdited = useCallback(() => {
    if (!originalUrl || isVideo) return;
    setEditedUrls((prev) => {
      const old = prev[originalUrl];
      if (!old) return prev;
      if (old.startsWith("blob:")) URL.revokeObjectURL(old);
      const next = { ...prev };
      delete next[originalUrl];
      return next;
    });
    setActionsOpen(false);
    reset();
    showToast("已还原为原图");
  }, [originalUrl, isVideo, reset, showToast]);

  const openShare = useCallback(async () => {
    if (!currentItem || !currentUrl || shareLoading) return;
    setActionsOpen(false);
    setShareLoading(true);
    try {
      const absOriginal = new URL(originalUrl, window.location.origin).toString();
      const absSource = currentItem.sourceUrl
        ? new URL(currentItem.sourceUrl, window.location.origin).toString()
        : absOriginal;
      let cover = isVideo ? (currentItem.poster ? new URL(currentItem.poster, window.location.origin).toString() : undefined) : absOriginal;
      let resolvedTarget: { type: string; id: string } | null = null;
      const title = currentItem.title || currentItem.alt || (isVideo ? "HEIKA 视频" : "HEIKA 图片");

      if (isEdited && currentUrl.startsWith("blob:")) {
        try {
          const blobRes = await fetch(currentUrl);
          const blob = await blobRes.blob();
          if (blob.size > 4 * 1024 * 1024) {
            showToast("编辑图超过 4 MB，已为你切换为原链接分享；如需发送编辑稿请先「保存」");
          } else {
            const file = new File([blob], `heika-edited-${Date.now()}.png`, { type: "image/png" });
            const fd = new FormData();
            fd.append("file", file);
            fd.append("staging", "1");
            fd.append("upload_id", typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "00000000-0000-4000-8000-000000000000");
            const upRes = await cloudFetch("/api/v1/media", { method: "POST", body: fd });
            const upJson = await upRes.json().catch(() => null);
            const uploadedPath = upJson?.data?.path || upJson?.path;
            if (upRes.ok && typeof uploadedPath === "string" && uploadedPath) {
              cover = new URL(`/api/v1/media?path=${encodeURIComponent(uploadedPath)}&redirect=1`, window.location.origin).toString();
              showToast("编辑图已同步预览，可生成海报或分享原作品卡片");
            } else {
              showToast("编辑图暂无法上传，已为你切换为原链接分享；如需发送编辑稿请先「保存」");
            }
          }
        } catch {
          showToast("编辑图上传失败，已为你切换为原链接分享；如需发送编辑稿请先「保存」");
        }
      }

      if (currentItem.sourceUrl) {
        try {
          const shareRes = await cloudFetch(`/api/v1/share?url=${encodeURIComponent(absSource)}`, { cache: "no-store" });
          const shareJson = await shareRes.json().catch(() => null);
          const card = shareJson?.data?.card || shareJson?.card;
          if (shareRes.ok && card?.resourceType && card?.resourceId) {
            resolvedTarget = { type: String(card.resourceType), id: String(card.resourceId) };
            if (!isEdited && card.snapshot?.cover) cover = String(card.snapshot.cover);
          }
        } catch {
          /* fall back to external / link share */
        }
      }

      setShareTarget(resolvedTarget);
      setSharePayload({
        title,
        blurb: isEdited ? "已编辑图片预览" : currentItem.authorName ? `来自 ${currentItem.authorName}` : "来自 HEIKA 的精彩内容",
        url: absSource,
        text: `${title} ${absSource}`,
        cover,
        author: currentItem.authorName,
        source: "HEIKA",
      });
      setShareOpen(true);
    } catch {
      showToast("打开分享面板失败，请稍后重试");
    } finally {
      setShareLoading(false);
    }
  }, [currentItem, currentUrl, originalUrl, isVideo, isEdited, shareLoading, showToast]);

  const openOriginal = useCallback(() => {
    const safeUrl = safeNavUrl(currentUrl);
    if (safeUrl) window.open(safeUrl, "_blank", "noopener,noreferrer");
  }, [currentUrl]);

  const syncVideoBuffered = useCallback((node: HTMLVideoElement) => {
    if (!node.buffered.length) return;
    const end = node.buffered.end(node.buffered.length - 1);
    setVideoBuffered(end);
    if (Number.isFinite(node.duration) && node.duration > 0) {
      setVideoLoadPct(clamp(Math.round((end / node.duration) * 100), 0, 100));
    }
  }, []);

  const onPipPointerDown = (event: React.PointerEvent) => {
    if (!pipMode) return;
    const target = event.target as HTMLElement;
    if (target?.closest?.("button")) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const resizeAttr = target?.dataset?.pipResize;
    const mode: "move" | "resize-l" | "resize-nw" =
      resizeAttr === "nw" ? "resize-nw" : resizeAttr === "l" ? "resize-l" : "move";
    pipDragRef.current = {
      active: true,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      origX: rect.left,
      origY: rect.top,
      origW: rect.width,
    };
    if (mode !== "move") setPipResizing(true);
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* ignore */ }
  };
  const onPipPointerMove = (event: React.PointerEvent) => {
    const drag = pipDragRef.current;
    if (!pipMode || !drag?.active) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.mode === "resize-l" || drag.mode === "resize-nw") {
      const maxW = Math.min(560, window.innerWidth - 28);
      const delta = drag.mode === "resize-nw" ? Math.round((-dx - dy) * 0.72) : -dx;
      const nextW = clamp(Math.round(drag.origW + delta), 180, Math.max(220, maxW));
      const newX = clamp(drag.origX + (drag.origW - nextW), 12, Math.max(12, window.innerWidth - nextW - 12));
      const approxH = Math.round(nextW * (9 / 16)) + 70;
      const newY = drag.mode === "resize-nw"
        ? clamp(drag.origY + (drag.origW - nextW) * (9 / 16), 12, Math.max(12, window.innerHeight - approxH - 12))
        : drag.origY;
      setPipWidth(nextW);
      setPipPos({ x: newX, y: newY });
      return;
    }
    const w = drag.origW || pipWidth;
    const h = Math.round(w * (9 / 16)) + 72;
    const x = clamp(drag.origX + dx, 12, Math.max(12, window.innerWidth - w - 12));
    const y = clamp(drag.origY + dy, 12, Math.max(12, window.innerHeight - h - 12));
    setPipPos({ x, y });
  };
  const onPipPointerUp = () => {
    const drag = pipDragRef.current;
    if (!drag) return;
    drag.active = false;
    if (drag.mode !== "move") {
      setPipResizing(false);
      try { window.localStorage.setItem("heika-pip-width", String(Math.round(pipWidth))); } catch { /* ignore */ }
    } else if (pipPos && typeof window !== "undefined") {
      const w = drag.origW || pipWidth;
      const mid = window.innerWidth / 2;
      const snapX = pipPos.x + w / 2 < mid ? 12 : Math.max(12, window.innerWidth - w - 12);
      setPipPos({ x: snapX, y: pipPos.y });
    }
  };

  const transform = useMemo(
    () => `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
    [offset.x, offset.y, scale],
  );

  if (!viewer || !currentItem) return null;

  if (editing && !isVideo && !isLivePhoto) {
    return (
      <ImageEditor
        url={currentUrl}
        onCancel={() => setEditing(false)}
        onDone={(resultUrl) => {
          setEditedUrls((prev) => {
            const old = prev[originalUrl];
            if (old && old !== resultUrl && old.startsWith("blob:")) {
              URL.revokeObjectURL(old);
            }
            return { ...prev, [originalUrl]: resultUrl };
          });
          setEditing(false);
          setActionsOpen(false);
          reset();
          const msg = "编辑已生效，点击「保存」可下载或分享";
          showToast(msg);
          emitGlobalNotice(msg, { kind: "success" });
        }}
      />
    );
  }

  const canNavigate = viewer.items.length > 1;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(originalUrl);
      showToast("已复制媒体链接");
    } catch {
      showToast("复制失败，请手动新窗口打开");
    }
    setActionsOpen(false);
  };
  const progressPct = videoDuration > 0 ? clamp((videoTime / videoDuration) * 100, 0, 100) : 0;
  const bufferedPct = videoDuration > 0 ? clamp((videoBuffered / videoDuration) * 100, 0, 100) : 0;
  const metaWidth = currentItem.width || naturalSize?.width || 0;
  const metaHeight = currentItem.height || naturalSize?.height || 0;
  const metaBytes = currentItem.byteSize || fetchedBytes || 0;
  const savedPct = currentItem.originalByteSize && metaBytes && currentItem.originalByteSize > metaBytes
    ? Math.round((1 - metaBytes / currentItem.originalByteSize) * 100)
    : 0;
  const inPip = isVideo && pipMode;
  const showUnifiedProgress =
    (!isVideo && !isLivePhoto && loadPct !== null && !imageLoaded) ||
    (isVideo && !inPip && (!videoReady || videoWaiting) && !videoError);
  const unifiedProgressPct = isVideo ? (videoLoadPct ?? 0) : (loadPct ?? 0);
  const unifiedProgressIndeterminate = isVideo && (!videoDuration || unifiedProgressPct <= 0);
  const unifiedProgressLabel = isVideo
    ? unifiedProgressIndeterminate
      ? "正在缓冲视频…"
      : `正在缓冲视频 ${unifiedProgressPct}%`
    : unifiedProgressPct >= 100
      ? "正在呈现…"
      : `正在加载画面 ${unifiedProgressPct}%`;

  return (
    <div
      className={`hiv-root${isVideo ? " is-video" : ""}${isLivePhoto ? " is-live-photo" : ""}${inPip ? " is-pip" : ""}${pipResizing ? " is-pip-resizing" : ""}`}
      role={inPip ? "region" : "dialog"}
      aria-modal={inPip ? undefined : "true"}
      aria-label={inPip ? "悬浮小窗播放器" : isLivePhoto ? "实况动图查看器" : isVideo ? "视频查看器" : "图片查看器"}
      style={
        inPip
          ? {
              width: `min(${pipWidth}px, calc(100vw - 24px))`,
              ...(pipPos ? { left: pipPos.x, top: pipPos.y, right: "auto", bottom: "auto" } : {}),
            }
          : undefined
      }
      onMouseMove={() => { if (isVideo && !inPip) revealControls(true); }}
      onPointerDown={onPipPointerDown}
      onPointerMove={onPipPointerMove}
      onPointerUp={onPipPointerUp}
      onPointerCancel={onPipPointerUp}
    >
      {inPip && (
        <>
          <div className="hiv-pip-resize-l" data-pip-resize="l" title="拖拽左边缘调整大小" />
          <div className="hiv-pip-resize-nw" data-pip-resize="nw" title="拖拽边角无极缩放" />
          <div className="hiv-pip-head" onDoubleClick={(e) => { if (!(e.target as HTMLElement)?.closest?.("button")) cyclePipSize(); }}>
            <span className="hiv-pip-title">{currentItem.title || "小窗播放"}</span>
            <button
              type="button"
              className="hiv-pip-size-btn is-active"
              aria-label="切换小窗大小"
              title="点击循环切换小 / 中 / 大"
              onClick={cyclePipSize}
            >
              {pipWidth < 260 ? "小" : pipWidth < 350 ? "中" : "大"}
            </button>
            <div className="hiv-pip-actions">
              <button type="button" className="hiv-pip-btn" aria-label="展开大图" onClick={() => setPipMode(false)}>
                <Maximize2 size={14} />
              </button>
              <button type="button" className="hiv-pip-btn" aria-label="关闭小窗" onClick={close}>
                <X size={15} />
              </button>
            </div>
          </div>
        </>
      )}
      <div
        ref={stageRef}
        className="hiv-stage"
        onWheel={onWheel}
        onPointerDown={inPip ? undefined : onPointerDown}
        onPointerMove={inPip ? undefined : onPointerMove}
        onPointerUp={inPip ? undefined : onPointerEnd}
        onPointerCancel={inPip ? undefined : onPointerCancel}
        onClick={(event) => {
          if (inPip) return;
          if (isVideo) {
            if (event.target === stageRef.current) close();
            return;
          }
          if (Date.now() < suppressClickUntil.current) return;
          if (event.target === stageRef.current) close();
        }}
      >
        {showUnifiedProgress && (
          <div className="hiv-progress" role="status" aria-live="polite" aria-label={isVideo ? "视频加载进度" : "图片加载进度"}>
            <div className={`hiv-progress-bar${unifiedProgressIndeterminate ? " is-indeterminate" : ""}`}>
              <span
                style={
                  unifiedProgressIndeterminate
                    ? undefined
                    : { transform: `scaleX(${Math.max(0.04, Math.min(1, unifiedProgressPct / 100))})` }
                }
              />
            </div>
            <span className="hiv-progress-text">{unifiedProgressLabel}</span>
          </div>
        )}

        {isLivePhoto && currentItem.motionUrl && (
          <LivePhotoViewer
            key={`${currentUrl}:${currentItem.motionUrl}`}
            variant="lightbox"
            active
            posterUrl={safeMediaSrc(currentItem.poster || originalUrl, true) || originalUrl}
            motionUrl={safeMediaSrc(currentItem.motionUrl, true) || currentItem.motionUrl}
            alt={currentItem.alt || currentItem.title || "实况动图"}
            width={currentItem.width ?? null}
            height={currentItem.height ?? null}
            hasAudio={currentItem.motionHasAudio}
            durationMs={currentItem.motionDurationMs ?? null}
            onSwipeHorizontal={canNavigate ? (dir) => step(dir === "next" ? 1 : -1) : undefined}
          />
        )}

        {!isVideo && !isLivePhoto && safeMediaSrc(displaySrc, true) && (
          <img
            key={currentUrl}
            className={`hiv-image${imageLoaded ? " is-loaded" : ""}`}
            src={safeMediaSrc(displaySrc, true)!}
            alt={currentItem.alt || currentItem.title || ""}
            draggable={false}
            onLoad={(event) => {
              setImageLoaded(true);
              if (event.currentTarget.naturalWidth > 0 && event.currentTarget.naturalHeight > 0) {
                setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
              }
            }}
            style={{ transform, transition: pointers.current.size ? "none" : "transform .18s ease" }}
            onDoubleClick={() => {
              if (scale > 1.05) reset();
              else setScale(2.4);
            }}
          />
        )}

        {!isVideo && !isLivePhoto && scale > 1.05 && (
          <button type="button" className="hiv-zoom-pill" onClick={(event) => { event.stopPropagation(); reset(); }}>
            {Math.round(scale * 100)}% · 复位
          </button>
        )}

        {isVideo && (
          <div className="hiv-video-wrap" onClick={(event) => { event.stopPropagation(); toggleVideoPlay(); }}>
            <video
              key={currentUrl}
              ref={videoRef}
              className="hiv-video"
              src={safeMediaSrc(currentUrl, false) || undefined}
              poster={safeMediaSrc(currentItem.poster, false) || undefined}
              crossOrigin={currentUrl.startsWith("/") || (typeof window !== "undefined" && currentUrl.startsWith(window.location.origin)) ? "anonymous" : undefined}
              playsInline
              loop={videoLoop}
              muted={videoMuted}
              controls={false}
              disablePictureInPicture
              controlsList="nodownload noplaybackrate noremoteplayback"
              preload="metadata"
              onContextMenu={(event) => event.preventDefault()}
              onLoadStart={() => { setVideoReady(false); setVideoLoadPct(0); }}
              onProgress={(event) => syncVideoBuffered(event.currentTarget)}
              onPlay={() => { setVideoPlaying(true); setVideoReady(true); setVideoWaiting(false); revealControls(true); }}
              onPause={() => { setVideoPlaying(false); revealControls(false); }}
              onWaiting={() => setVideoWaiting(true)}
              onCanPlay={() => { setVideoReady(true); setVideoWaiting(false); }}
              onLoadedMetadata={(event) => {
                setVideoDuration(event.currentTarget.duration || 0);
                syncVideoBuffered(event.currentTarget);
                if (event.currentTarget.videoWidth > 0 && event.currentTarget.videoHeight > 0) {
                  setNaturalSize({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight });
                }
                setVideoError(null);
              }}
              onTimeUpdate={(event) => {
                const node = event.currentTarget;
                setVideoTime(node.currentTime || 0);
                syncVideoBuffered(node);
              }}
              onError={() => {
                setVideoWaiting(false);
                setVideoReady(false);
                setVideoPlaying(false);
                setVideoError("视频加载失败，请稍后重试或新窗口打开");
              }}
            />
            {videoError && (
              <div className="hiv-video-status is-error" role="alert">{videoError}</div>
            )}
            {!videoPlaying && !videoError && videoReady && (
              <button
                type="button"
                className="hiv-video-bigplay"
                aria-label="播放视频"
                onClick={(event) => { event.stopPropagation(); toggleVideoPlay(); }}
              >
                <Play size={inPip ? 20 : 28} fill="currentColor" />
              </button>
            )}
          </div>
        )}
      </div>

      {!inPip && (
        <div className={`hiv-top${isVideo && !controlsVisible && videoPlaying ? " is-hidden" : ""}`}>
          <button type="button" className="hiv-icon-btn" onClick={close} aria-label="关闭查看器">关闭</button>
          {currentItem.title ? <span className="hiv-title">{currentItem.title}</span> : null}
          <div className="hiv-top-right">
            <button
              type="button"
              className={`hiv-icon-btn hiv-mini-btn${infoOpen ? " is-active" : ""}`}
              onClick={() => setInfoOpen((prev) => !prev)}
              aria-label="媒体信息"
              title="查看分辨率与文件信息"
            >
              <Info size={15} />
            </button>
            {isVideo && (
              <button
                type="button"
                className="hiv-icon-btn hiv-mini-btn"
                onClick={() => { setActionsOpen(false); setInfoOpen(false); setPipMode(true); }}
                aria-label="小窗播放"
                title="收起为桌面悬浮小窗"
              >
                <PictureInPicture2 size={15} />
              </button>
            )}
            <span className="hiv-counter">{viewer.index + 1} / {viewer.items.length}</span>
          </div>
        </div>
      )}

      {!inPip && infoOpen && (() => {
        const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
        const ratioLabel = (() => {
          if (metaWidth <= 0 || metaHeight <= 0) return "";
          const g = gcd(metaWidth, metaHeight);
          const rw = Math.round(metaWidth / g);
          const rh = Math.round(metaHeight / g);
          if (rw <= 21 && rh <= 21) return `${rw}:${rh}`;
          return `${(metaWidth / metaHeight).toFixed(2)}:1`;
        })();
        const qualityBadge = (() => {
          if (metaWidth <= 0 || metaHeight <= 0) return "";
          const maxSide = Math.max(metaWidth, metaHeight);
          const minSide = Math.min(metaWidth, metaHeight);
          if (isVideo) {
            if (minSide >= 2160) return "4K UHD";
            if (minSide >= 1440) return "2K QHD";
            if (minSide >= 1080) return "1080P FHD";
            if (minSide >= 720) return "720P HD";
            return `${minSide}P`;
          }
          const mp = (metaWidth * metaHeight) / 1_000_000;
          return mp >= 1 ? `${mp.toFixed(1)} MP` : `${maxSide}px`;
        })();
        const formatLabel = (() => {
          if (currentItem.mimeType) return currentItem.mimeType.replace(/^(image|video)\//i, "").toUpperCase();
          const clean = originalUrl.split("?")[0].toLowerCase();
          if (/\.m3u8$/.test(clean)) return "HLS 流媒体";
          if (/\.mp4$/.test(clean)) return "MP4";
          if (/\.webm$/.test(clean)) return "WebM";
          if (/\.webp$/.test(clean)) return "WebP";
          if (/\.avif$/.test(clean)) return "AVIF";
          if (/\.png$/.test(clean)) return "PNG";
          if (/\.jpe?g$/.test(clean)) return "JPEG";
          if (/\.gif$/.test(clean)) return "GIF";
          return isVideo ? "MP4 / 流媒体" : "高清图片";
        })();
        const durSec = videoDuration > 0 ? videoDuration : (currentItem.durationSec || 0);
        const estBitrateKbps = currentItem.bitrateKbps
          || (isVideo && metaBytes > 0 && durSec > 0 ? Math.round((metaBytes * 8) / durSec / 1000) : 0);
        const hostLabel = (() => {
          try {
            return new URL(originalUrl, window.location.origin).hostname;
          } catch {
            return "heika.cloud";
          }
        })();
        return (
          <div className="hiv-info-card" role="status" onClick={(event) => event.stopPropagation()}>
            <div className="hiv-info-head">
              <b>{isLivePhoto ? "实况动图详情" : isVideo ? "视频详情" : "图片详情"}</b>
              <span>{viewer.index + 1} / {viewer.items.length}</span>
            </div>
            <div className="hiv-info-group-label">画质与规格</div>
            <div><strong>格式</strong><span>{formatLabel}{currentItem.codec ? ` · ${currentItem.codec.toUpperCase()}` : ""}</span></div>
            {metaWidth > 0 && metaHeight > 0 && (
              <div><strong>分辨率</strong><span>{metaWidth} × {metaHeight}{qualityBadge ? ` · ${qualityBadge}` : ""}</span></div>
            )}
            {ratioLabel && (
              <div><strong>画幅比例</strong><span>{ratioLabel}{metaWidth > metaHeight ? "（横屏）" : metaHeight > metaWidth ? "（竖屏）" : "（方形）"}</span></div>
            )}
            {isLivePhoto && currentItem.motionDurationMs && currentItem.motionDurationMs > 0 && (
              <div><strong>时长</strong><span>{(currentItem.motionDurationMs / 1000).toFixed(1)}s</span></div>
            )}
            {isLivePhoto && (
              <div><strong>声音</strong><span>{currentItem.motionHasAudio === false ? "无音轨" : "有原声"}</span></div>
            )}
            {isVideo && durSec > 0 && (
              <div><strong>时长</strong><span>{formatTime(durSec)}</span></div>
            )}
            {isVideo && estBitrateKbps > 0 && (
              <div><strong>平均码率</strong><span>{estBitrateKbps >= 1000 ? `${(estBitrateKbps / 1000).toFixed(2)} Mbps` : `${estBitrateKbps} Kbps`}</span></div>
            )}
            {isVideo && currentItem.fps && currentItem.fps > 0 && (
              <div><strong>帧率</strong><span>{Math.round(currentItem.fps)} FPS</span></div>
            )}
            {isVideo && (
              <div><strong>播放状态</strong><span>{videoRate}× 倍速 · {videoMuted ? "静音" : "有声"}{videoLoop ? " · 循环" : ""}</span></div>
            )}
            {metaBytes > 0 && (
              <div>
                <strong>文件体积</strong>
                <span>
                  {formatFileSize(metaBytes)}
                  {savedPct > 0 ? `（已省 ${savedPct}%）` : ""}
                </span>
              </div>
            )}
            <div className="hiv-info-group-label">来源与上下文</div>
            {currentItem.title && (
              <div><strong>标题</strong><span className="hiv-info-ellipsis">{currentItem.title}</span></div>
            )}
            {currentItem.authorName && (
              <div><strong>作者</strong><span>{currentItem.authorName}</span></div>
            )}
            {currentItem.publishedAt && (
              <div><strong>发布时间</strong><span>{currentItem.publishedAt}</span></div>
            )}
            <div><strong>存储节点</strong><span>{hostLabel}</span></div>
            <div className="hiv-info-actions">
              <button type="button" onClick={() => void copyLink()}>复制链接</button>
              <button type="button" onClick={() => void download()}>保存文件</button>
              {safeNavUrl(currentItem.sourceUrl) && (
                <button type="button" onClick={() => { const safeUrl = safeNavUrl(currentItem.sourceUrl); if (safeUrl) window.location.assign(safeUrl); }}>查看原帖</button>
              )}
            </div>
          </div>
        );
      })()}

      {toastMsg && (
        <div className="hiv-toast" role="status" aria-live="polite">{toastMsg}</div>
      )}

      {canNavigate && !inPip && (
        <>
          <button
            type="button"
            className={`hiv-nav hiv-prev${isVideo && !controlsVisible && videoPlaying ? " is-hidden" : ""}`}
            onClick={() => step(-1)}
            aria-label="上一个媒体"
          >
            ‹
          </button>
          <button
            type="button"
            className={`hiv-nav hiv-next${isVideo && !controlsVisible && videoPlaying ? " is-hidden" : ""}`}
            onClick={() => step(1)}
            aria-label="下一个媒体"
          >
            ›
          </button>
        </>
      )}

      {isVideo && (
        <div
          className={`hiv-video-controls${!controlsVisible && videoPlaying ? " is-hidden" : ""}`}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="hiv-vbtn"
            aria-label={videoPlaying ? "暂停" : "播放"}
            onClick={toggleVideoPlay}
          >
            {videoPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          </button>
          <span className="hiv-vtime">{formatTime(videoTime)}</span>
          <div
            className="hiv-vbar"
            role="slider"
            aria-label="播放进度"
            aria-valuemin={0}
            aria-valuemax={Math.round(videoDuration)}
            aria-valuenow={Math.round(videoTime)}
            tabIndex={0}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              seekVideo((event.clientX - rect.left) / Math.max(1, rect.width));
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") seekVideo((videoTime - 5) / Math.max(1, videoDuration));
              if (event.key === "ArrowRight") seekVideo((videoTime + 5) / Math.max(1, videoDuration));
            }}
          >
            <div className="hiv-vbar-buf" style={{ width: `${bufferedPct}%` }} />
            <div className="hiv-vbar-fill" style={{ width: `${progressPct}%` }} />
            <i className="hiv-vbar-thumb" style={{ left: `${progressPct}%` }} />
          </div>
          <span className="hiv-vtime">{formatTime(videoDuration)}</span>
          <button
            type="button"
            className="hiv-vbtn hiv-vrate"
            aria-label={`播放倍速 ${videoRate}x`}
            onClick={cycleRate}
          >
            {videoRate}x
          </button>
          <button
            type="button"
            className={`hiv-vbtn hiv-vloop-inline${videoLoop ? " is-active" : ""}`}
            aria-label={videoLoop ? "关闭循环" : "开启循环"}
            onClick={() => setVideoLoop((prev) => !prev)}
          >
            <Repeat size={15} />
          </button>
          <button
            type="button"
            className="hiv-vbtn"
            aria-label={videoMuted ? "取消静音" : "静音"}
            onClick={() => applyVideoMuted(!videoMuted)}
          >
            {videoMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          {!inPip && (
            <button
              type="button"
              className={`hiv-vbtn hiv-vmore-inline${actionsOpen ? " is-active" : ""}`}
              aria-label="更多操作"
              onClick={() => {
                const next = !actionsOpen;
                setActionsOpen(next);
                revealControls(!next);
              }}
            >
              <MoreHorizontal size={17} />
            </button>
          )}
        </div>
      )}

      {!inPip && actionsOpen && (
        <div className="hiv-actions-backdrop" onClick={() => setActionsOpen(false)} />
      )}

      {!isVideo && !inPip && !actionsOpen && !isLivePhoto && (
        <button
          type="button"
          className="hiv-more"
          onClick={() => setActionsOpen(true)}
          aria-label="更多操作"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.9" />
            <circle cx="12" cy="12" r="1.9" />
            <circle cx="19" cy="12" r="1.9" />
          </svg>
        </button>
      )}

      {!inPip && actionsOpen && (
        <div className={`hiv-actions${isVideo ? " is-video-sheet" : ""}`} onPointerDown={(event) => event.stopPropagation()}>
          <div className="hiv-actions-row" style={{ flexWrap: "wrap", rowGap: 6 }}>
            {!isVideo && (
              <button type="button" className="hiv-action" style={{ minWidth: 56 }} onClick={() => setEditing(true)}>
                <span className="hiv-action-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                </span>
                <span>编辑</span>
              </button>
            )}
            {isEdited && (
              <button type="button" className="hiv-action" style={{ minWidth: 56 }} onClick={revertEdited}>
                <span className="hiv-action-icon" aria-hidden="true">
                  <RotateCcw size={18} />
                </span>
                <span>还原原图</span>
              </button>
            )}
            {isVideo && (
              <button
                type="button"
                className={`hiv-action${videoLoop ? " is-active" : ""}`}
                style={{ minWidth: 56 }}
                onClick={() => {
                  setVideoLoop((prev) => !prev);
                  setActionsOpen(false);
                  showToast(videoLoop ? "已关闭循环播放" : "已开启循环播放");
                }}
              >
                <span className="hiv-action-icon" aria-hidden="true">
                  <Repeat size={18} />
                </span>
                <span>{videoLoop ? "关闭循环" : "循环播放"}</span>
              </button>
            )}
            <button type="button" className="hiv-action" style={{ minWidth: 56 }} onClick={() => { setActionsOpen(false); void download(); }}>
              <span className="hiv-action-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
              </span>
              <span>保存</span>
            </button>
            <button type="button" className="hiv-action" style={{ minWidth: 56 }} disabled={shareLoading} onClick={() => void openShare()}>
              <span className="hiv-action-icon" aria-hidden="true">
                <Share2 size={18} />
              </span>
              <span>{shareLoading ? "准备中" : "站内分享"}</span>
            </button>
            <button type="button" className="hiv-action" style={{ minWidth: 56 }} onClick={() => void copyLink()}>
              <span className="hiv-action-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
              </span>
              <span>复制链接</span>
            </button>
            <button type="button" className="hiv-action" style={{ minWidth: 56 }} onClick={() => { setActionsOpen(false); openOriginal(); }}>
              <span className="hiv-action-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" /></svg>
              </span>
              <span>新窗口</span>
            </button>
          </div>
          {!isVideo && (
            <div className="hiv-actions-zoom">
              <button type="button" onClick={() => zoomBy(0.8)} disabled={scale <= 1.01} aria-label="缩小">−</button>
              <span className="hiv-zoom-label">{Math.round(scale * 100)}%</span>
              <button type="button" onClick={() => zoomBy(1.25)} disabled={scale >= MAX_SCALE} aria-label="放大">＋</button>
              <button type="button" onClick={reset} disabled={scale <= 1.01 && offset.x === 0 && offset.y === 0}>复位</button>
            </div>
          )}
        </div>
      )}

      <SharePanel
        open={shareOpen}
        payload={sharePayload}
        target={shareTarget}
        onClose={() => setShareOpen(false)}
        onNotice={(msg) => showToast(msg)}
      />
    </div>
  );
}
