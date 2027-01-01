"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { goBack } from "@/lib/nav-history";
import { registerBackLayer, resolveFromParam, runTopBackLayer } from "@/lib/nav-token";
import { isCrossRouteVtActive } from "@/lib/nav-transition";
import {
  buildVideoFeedCacheKey,
  getCachedVideoFeed,
  getVideoPreview,
  setCachedVideoFeed,
} from "@/lib/client/video-feed-cache";
import {
  ArrowLeft,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  EyeOff,
  Heart,
  Layers,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  Music,
  Pause,
  PictureInPicture2,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
const SharePanel = dynamic(() => import("@/components/SharePanel"), { ssr: false });
const LivePhotoViewer = dynamic(() => import("@/components/LivePhotoViewer"), { ssr: false });
import CommentInlineText from "@/components/CommentInlineText";
import CommentReferencePicker from "@/components/CommentReferencePicker";
import { emitGlobalNotice } from "@/components/NoticeCenterProvider";
import { adClickUrl, serveAd, trackAdEvent, type ServedAd } from "@/lib/ads-client";
import { openMediaViewer, type MediaViewerItem } from "@/lib/media-viewer";
import { resolveInitialMediaMuted, setLastMediaMuted, subscribeMediaMuteChange } from "@/lib/media-mute-pref";
import { cloudFetch, cloudRequest, publicRequest } from "@/lib/cloud";
import { trackCreatorTelemetry } from "@/lib/creator-telemetry";
import type { VideoFeedItem, VideoFeedMediaItem } from "@/app/api/v1/posts/video-feed/route";
import { applyAudioNormalize, resumeAudioNormalizeContext } from "./audioNormalize";
import { HlsVideoPlayer } from "./HlsVideoPlayer";
import {
  AUDIO_PREF_EVENT,
  SPEED_OPTIONS,
  VOLUME_NORMALIZE_KEY,
  articleParagraphs,
  countCleanBodyChars,
  emitDesktopNavEvent,
  extractFirstLink,
  fmtCount,
  fmtTime,
  formatRelativeTime,
  getNetworkConnection,
  linkedAppsOf,
  plainArticleExcerpt,
  predictReadingPace,
  readPaceSamples,
  readStreamPrefs,
  readVolumeNormalizePref,
  recordPaceSample,
  saveStreamPrefs,
  saveVolumeNormalizePref,
  shouldPreloadNextAuto,
  clearLegacySavedPositions,
  type CommentRow,
  type ReadingPace,
  type ShareContact,
  type StreamMode,
  type StreamPrefs,
} from "./video-helpers";
import "./video-feed.css";

/** 独立进度条组件：直接持有 ref + itemId，避免内联回调重绑监听，不触发父级重绘 */
const VideoProgressBar = memo(function VideoProgressBar({
  videoMapRef,
  itemId,
  active,
  isPaused,
  onTogglePlay,
  onSavePosition,
}: {
  videoMapRef: React.MutableRefObject<Record<string, HTMLVideoElement | null>>;
  itemId: string;
  active: boolean;
  isPaused: boolean;
  onTogglePlay: () => void;
  onSavePosition: (id: string, sec: number, dur: number) => void;
}) {
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [buf, setBuf] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [nativePaused, setNativePaused] = useState<boolean>(isPaused);

  useEffect(() => {
    setNativePaused(isPaused);
  }, [isPaused]);

  useEffect(() => {
    if (!active) return;
    const v = videoMapRef.current[itemId];
    if (!v) return;
    const sync = () => {
      if (!scrubbing) setCur(v.currentTime || 0);
      setNativePaused(Boolean(v.paused));
      const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      if (d > 0) setDur(d);
      if (v.buffered && v.buffered.length > 0) {
        let end = 0;
        for (let i = 0; i < v.buffered.length; i += 1) {
          end = Math.max(end, v.buffered.end(i));
        }
        setBuf(end);
      } else {
        setBuf(0);
      }
      if (d >= 30 && !scrubbing) {
        onSavePosition(itemId, v.currentTime || 0, d);
      }
    };
    sync();
    v.addEventListener("timeupdate", sync);
    v.addEventListener("loadedmetadata", sync);
    v.addEventListener("progress", sync);
    v.addEventListener("canplay", sync);
    v.addEventListener("play", sync);
    v.addEventListener("playing", sync);
    v.addEventListener("pause", sync);
    v.addEventListener("emptied", sync);
    return () => {
      v.removeEventListener("timeupdate", sync);
      v.removeEventListener("loadedmetadata", sync);
      v.removeEventListener("progress", sync);
      v.removeEventListener("canplay", sync);
      v.removeEventListener("play", sync);
      v.removeEventListener("playing", sync);
      v.removeEventListener("pause", sync);
      v.removeEventListener("emptied", sync);
    };
  }, [active, videoMapRef, itemId, scrubbing, onSavePosition]);

  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
  const bufPct = dur > 0 ? Math.min(100, (buf / dur) * 100) : 0;
  return (
    <div className={`vf-progress-wrap${scrubbing ? " is-scrubbing" : ""}`}>
      <div className="vf-progress-track">
        {scrubbing && dur > 0 && (
          <div className="vf-scrub-bubble" style={{ left: `${pct}%` }}>
            {fmtTime(cur)} / {fmtTime(dur)}
          </div>
        )}
        <div className="vf-progress-buf" style={{ width: `${bufPct}%` }} />
        <div className="vf-progress-fill" style={{ width: `${pct}%` }} />
        <div className="vf-progress-thumb" style={{ left: `${pct}%` }} />
        <input
          type="range"
          min={0}
          max={Math.max(1, dur)}
          step={0.1}
          value={cur}
          aria-label="播放进度"
          onPointerDown={() => setScrubbing(true)}
          onPointerUp={(e) => {
            setScrubbing(false);
            const v = videoMapRef.current[itemId];
            if (v) v.currentTime = Number((e.target as HTMLInputElement).value);
          }}
          onPointerCancel={() => setScrubbing(false)}
          onChange={(e) => {
            const nextTime = Number(e.target.value);
            setCur(nextTime);
            const v = videoMapRef.current[itemId];
            if (v && !scrubbing) v.currentTime = nextTime;
          }}
        />
      </div>
      <button type="button" className="vf-time-chip" onClick={onTogglePlay}>
        {isPaused || nativePaused ? <Play size={11} /> : <Pause size={11} />}
        <span>{fmtTime(cur)} / {fmtTime(dur)}</span>
      </button>
    </div>
  );
});

/**
 * 复用统一查看器 .hiv-progress 的视频加载/缓冲浮条：
 * - 不将 stalled 误判为卡住（缓冲暂停预取 ≠ 无法播放）；
 * - waiting 延迟 250ms 触发并检查 readyState < 3 && !paused，杜绝瞬间闪现或永久卡死；
 * - timeupdate / canplay / canplaythrough / playing / seeked / pause 均立即清除浮条；
 * - 使用 videoMapRef + itemId 稳定订阅，不随父级重绘重复绑事件。
 */
const VideoLoadOverlay = memo(function VideoLoadOverlay({
  videoMapRef,
  itemId,
  active,
  sourceKey,
}: {
  videoMapRef: React.MutableRefObject<Record<string, HTMLVideoElement | null>>;
  itemId: string;
  active: boolean;
  sourceKey: string;
}) {
  const [ready, setReady] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadPct, setLoadPct] = useState(0);
  const [hasDuration, setHasDuration] = useState(false);
  const waitTimerRef = useRef<number | null>(null);
  const lastTimeRef = useRef(-1);

  const clearWaitTimer = useCallback(() => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearWaitTimer();
    lastTimeRef.current = -1;
    setReady(false);
    setWaiting(false);
    setFailed(false);
    setLoadPct(0);
    setHasDuration(false);
  }, [sourceKey, clearWaitTimer]);

  useEffect(() => {
    if (!active) {
      clearWaitTimer();
      setWaiting(false);
      return;
    }
    const v = videoMapRef.current[itemId];
    if (!v) return;

    const markClear = () => {
      clearWaitTimer();
      setReady(true);
      setWaiting(false);
      setFailed(false);
    };

    const computeBuffered = () => {
      const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      setHasDuration(d > 0);
      if (d > 0 && v.buffered && v.buffered.length > 0) {
        let end = 0;
        for (let i = 0; i < v.buffered.length; i += 1) {
          end = Math.max(end, v.buffered.end(i));
        }
        setLoadPct(Math.max(0, Math.min(100, Math.round((end / d) * 100))));
      }
      // 只要已经具备可播数据（HAVE_FUTURE_DATA 以上），立即解除缓冲态，绝不卡死在 45%
      if (v.readyState >= 3) {
        markClear();
      }
    };

    const scheduleWaiting = (delayMs: number) => {
      if (v.paused || v.readyState >= 3) {
        if (v.readyState >= 3) markClear();
        return;
      }
      clearWaitTimer();
      if (delayMs <= 0) {
        setWaiting(true);
        computeBuffered();
        return;
      }
      waitTimerRef.current = window.setTimeout(() => {
        waitTimerRef.current = null;
        if (!v.paused && v.readyState < 3) {
          setWaiting(true);
          computeBuffered();
        }
      }, delayMs);
    };

    const onLoadStart = () => {
      setFailed(false);
      if (v.readyState < 2) {
        setReady(false);
        scheduleWaiting(180);
      }
      computeBuffered();
    };
    const onWaiting = () => scheduleWaiting(250);
    const onProgress = () => computeBuffered();
    const onReady = () => {
      markClear();
      computeBuffered();
    };
    const onTimeUpdate = () => {
      if (v.currentTime !== lastTimeRef.current) {
        lastTimeRef.current = v.currentTime;
        markClear();
      }
    };
    const onPause = () => {
      clearWaitTimer();
      setWaiting(false);
    };
    const onError = () => {
      clearWaitTimer();
      setWaiting(false);
      setFailed(true);
    };

    if (v.readyState >= 3) {
      markClear();
    } else if (v.readyState >= 2) {
      setReady(true);
      setWaiting(false);
    } else {
      scheduleWaiting(180);
    }
    computeBuffered();

    v.addEventListener("loadstart", onLoadStart);
    v.addEventListener("waiting", onWaiting);
    v.addEventListener("loadedmetadata", onProgress);
    v.addEventListener("progress", onProgress);
    v.addEventListener("canplay", onReady);
    v.addEventListener("canplaythrough", onReady);
    v.addEventListener("playing", onReady);
    v.addEventListener("seeked", onReady);
    v.addEventListener("timeupdate", onTimeUpdate);
    v.addEventListener("pause", onPause);
    v.addEventListener("error", onError);
    return () => {
      clearWaitTimer();
      v.removeEventListener("loadstart", onLoadStart);
      v.removeEventListener("waiting", onWaiting);
      v.removeEventListener("loadedmetadata", onProgress);
      v.removeEventListener("progress", onProgress);
      v.removeEventListener("canplay", onReady);
      v.removeEventListener("canplaythrough", onReady);
      v.removeEventListener("playing", onReady);
      v.removeEventListener("seeked", onReady);
      v.removeEventListener("timeupdate", onTimeUpdate);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("error", onError);
    };
  }, [active, videoMapRef, itemId, sourceKey, clearWaitTimer]);

  if (!active) return null;

  if (failed) {
    return (
      <div className="vf-load-error" role="alert">
        <span>视频加载失败</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const v = videoMapRef.current[itemId];
            if (!v) return;
            setFailed(false);
            setReady(false);
            setWaiting(true);
            v.load();
            void v.play().catch(() => {});
          }}
        >
          重试
        </button>
      </div>
    );
  }

  if (ready && !waiting) return null;

  const indeterminate = !hasDuration || loadPct <= 0;
  const label = indeterminate ? "正在加载视频…" : `正在缓冲视频 ${loadPct}%`;
  return (
    <div className="hiv-progress vf-load-progress" role="status" aria-live="polite" aria-label="视频加载进度">
      <div className={`hiv-progress-bar${indeterminate ? " is-indeterminate" : ""}`}>
        <span
          style={
            indeterminate
              ? undefined
              : { transform: `scaleX(${Math.max(0.04, Math.min(1, loadPct / 100))})` }
          }
        />
      </div>
      <span className="hiv-progress-text">{label}</span>
    </div>
  );
});

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const ZOOM_LOCK = 1.01;
const ZOOM_SNAP = 1.04;
const ZOOM_DBL = 2.2;

function clampZoomVal(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getArticleMediaSlides(item: VideoFeedItem): VideoFeedMediaItem[] {
  if (Array.isArray(item.mediaItems) && item.mediaItems.length > 0) {
    const seen = new Set<string>();
    return item.mediaItems
      .filter((m) => Boolean(m) && m.kind !== "video" && Boolean(m.url))
      .filter((m) => {
        const key = `${m.kind}:${m.url}:${m.motionUrl || ""}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice()
      .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));
  }
  const urls = Array.from(new Set(
    (item.images && item.images.length ? item.images : (item.posterUrl ? [item.posterUrl] : [])).filter(Boolean),
  ));
  return urls.map((url, idx) => ({
    kind: "image" as const,
    url,
    motionUrl: null,
    motionDurationMs: null,
    motionHasAudio: false,
    sortOrder: idx,
  }));
}

function toMediaViewerItems(slides: VideoFeedMediaItem[], post: VideoFeedItem): MediaViewerItem[] {
  return slides.map((m) => {
    const isLive = m.kind === "live_photo" && Boolean(m.motionUrl);
    return {
      url: m.url,
      type: "image" as const,
      kind: isLive ? "live_photo" : "image",
      poster: isLive ? m.url : undefined,
      motionUrl: isLive ? (m.motionUrl || undefined) : undefined,
      motionDurationMs: isLive ? (m.motionDurationMs ?? null) : null,
      motionHasAudio: isLive ? Boolean(m.motionHasAudio) : undefined,
      width: m.width ?? undefined,
      height: m.height ?? undefined,
      title: post.title,
      authorName: post.authorName,
      sourceUrl: `/p/${encodeURIComponent(String(post.clientId ?? post.id))}`,
    };
  });
}

const ZoomableSlideImage = memo(function ZoomableSlideImage({
  src,
  alt,
  ariaLabel,
  className,
  imgClassName,
  loading,
  fetchPriority,
  resetKey,
  onTap,
  onZoomActiveChange,
}: {
  src: string;
  alt: string;
  ariaLabel: string;
  className: string;
  imgClassName: string;
  loading: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  resetKey: string;
  onTap: () => void;
  onZoomActiveChange?: (zoomed: boolean) => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const touchPinchRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const touchPanRef = useRef<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null);
  const touchCountRef = useRef(0);
  const touchStartXYRef = useRef<{ x: number; y: number } | null>(null);
  const hadMultiTouchRef = useRef(false);
  const movedRef = useRef(false);
  const suppressClickUntilRef = useRef(0);
  const mousePanRef = useRef<{ id: number; startX: number; startY: number; startPanX: number; startPanY: number; moved: boolean } | null>(null);
  const onZoomActiveChangeRef = useRef(onZoomActiveChange);
  onZoomActiveChangeRef.current = onZoomActiveChange;
  const zoomedReportedRef = useRef(false);

  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPinching, setIsPinching] = useState(false);

  const reportZoomed = useCallback((nextScale: number) => {
    const active = nextScale > ZOOM_LOCK;
    if (zoomedReportedRef.current !== active) {
      zoomedReportedRef.current = active;
      onZoomActiveChangeRef.current?.(active);
    }
  }, []);

  const commit = useCallback((rawScale: number, rawPan: { x: number; y: number }) => {
    const nextScale = clampZoomVal(rawScale, ZOOM_MIN, ZOOM_MAX);
    const el = boxRef.current;
    let nextPan = { x: 0, y: 0 };
    if (nextScale > ZOOM_LOCK && el) {
      const rect = el.getBoundingClientRect();
      const maxX = Math.max(0, (rect.width * (nextScale - 1)) / 2);
      const maxY = Math.max(0, (rect.height * (nextScale - 1)) / 2);
      nextPan = {
        x: clampZoomVal(rawPan.x, -maxX, maxX),
        y: clampZoomVal(rawPan.y, -maxY, maxY),
      };
    }
    scaleRef.current = nextScale;
    panRef.current = nextPan;
    setScale(nextScale);
    setPan(nextPan);
    reportZoomed(nextScale);
  }, [reportZoomed]);

  useEffect(() => {
    commit(1, { x: 0, y: 0 });
  }, [resetKey, commit]);

  useEffect(() => () => {
    if (zoomedReportedRef.current) {
      zoomedReportedRef.current = false;
      onZoomActiveChangeRef.current?.(false);
    }
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;

    const rebaseline = (touches: TouchList) => {
      if (touches.length >= 2) {
        const a = touches[0];
        const b = touches[1];
        touchPinchRef.current = {
          startDist: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
          startScale: scaleRef.current,
          startMidX: (a.clientX + b.clientX) / 2,
          startMidY: (a.clientY + b.clientY) / 2,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
        };
        touchPanRef.current = null;
        setIsPinching(true);
      } else if (touches.length === 1) {
        touchPinchRef.current = null;
        touchPanRef.current = {
          startX: touches[0].clientX,
          startY: touches[0].clientY,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
        };
        setIsPinching(false);
      } else {
        touchPinchRef.current = null;
        touchPanRef.current = null;
        setIsPinching(false);
      }
      touchCountRef.current = touches.length;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        hadMultiTouchRef.current = true;
        movedRef.current = true;
        e.stopPropagation();
      } else if (e.touches.length === 1) {
        touchStartXYRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        movedRef.current = false;
        if (scaleRef.current > ZOOM_LOCK) e.stopPropagation();
      }
      rebaseline(e.touches);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== touchCountRef.current) {
        if (e.touches.length >= 2) {
          hadMultiTouchRef.current = true;
          movedRef.current = true;
        }
        rebaseline(e.touches);
      }
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        if (!touchPinchRef.current) rebaseline(e.touches);
        const p = touchPinchRef.current;
        if (!p) return;
        const a = e.touches[0];
        const b = e.touches[1];
        const curDist = Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY));
        const nextScale = clampZoomVal(p.startScale * (curDist / p.startDist), ZOOM_MIN, ZOOM_MAX);
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const curMidX = (a.clientX + b.clientX) / 2;
        const curMidY = (a.clientY + b.clientY) / 2;
        const ratio = nextScale / Math.max(0.01, p.startScale);
        commit(nextScale, {
          x: (p.startPanX - (p.startMidX - cx)) * ratio + (curMidX - cx),
          y: (p.startPanY - (p.startMidY - cy)) * ratio + (curMidY - cy),
        });
        return;
      }
      if (e.touches.length === 1) {
        const startXY = touchStartXYRef.current;
        if (startXY && Math.hypot(e.touches[0].clientX - startXY.x, e.touches[0].clientY - startXY.y) > 8) {
          movedRef.current = true;
        }
        if (scaleRef.current > ZOOM_LOCK && touchPanRef.current) {
          e.preventDefault();
          e.stopPropagation();
          commit(scaleRef.current, {
            x: touchPanRef.current.startPanX + (e.touches[0].clientX - touchPanRef.current.startX),
            y: touchPanRef.current.startPanY + (e.touches[0].clientY - touchPanRef.current.startY),
          });
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      rebaseline(e.touches);
      if (e.touches.length === 0) {
        touchStartXYRef.current = null;
        if (scaleRef.current < ZOOM_SNAP) {
          commit(1, { x: 0, y: 0 });
        }
        if (hadMultiTouchRef.current || movedRef.current) {
          suppressClickUntilRef.current = Date.now() + 340;
          hadMultiTouchRef.current = false;
          movedRef.current = false;
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && scaleRef.current <= ZOOM_LOCK) return;
      e.preventDefault();
      e.stopPropagation();
      const prev = scaleRef.current;
      const next = clampZoomVal(prev * Math.exp(-e.deltaY * 0.004), ZOOM_MIN, ZOOM_MAX);
      if (next < ZOOM_SNAP) {
        commit(1, { x: 0, y: 0 });
        return;
      }
      const rect = el.getBoundingClientRect();
      const localX = e.clientX - (rect.left + rect.width / 2);
      const localY = e.clientY - (rect.top + rect.height / 2);
      const ratio = next / Math.max(0.01, prev);
      commit(next, {
        x: (panRef.current.x - localX) * ratio + localX,
        y: (panRef.current.y - localY) * ratio + localY,
      });
    };

    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("wheel", onWheel);
    };
  }, [commit]);

  const isZoomed = scale > ZOOM_LOCK;

  return (
    <div
      ref={boxRef}
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      className={`${className} vf-zoom-slide${isZoomed ? " is-zoomed" : ""}${isPinching ? " is-pinching" : ""}`}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" || e.button !== 0 || scaleRef.current <= ZOOM_LOCK) return;
        e.stopPropagation();
        mousePanRef.current = {
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
          moved: false,
        };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }}
      onPointerMove={(e) => {
        const mp = mousePanRef.current;
        if (!mp || mp.id !== e.pointerId) return;
        e.stopPropagation();
        const dx = e.clientX - mp.startX;
        const dy = e.clientY - mp.startY;
        if (Math.hypot(dx, dy) > 4) mp.moved = true;
        commit(scaleRef.current, { x: mp.startPanX + dx, y: mp.startPanY + dy });
      }}
      onPointerUp={(e) => {
        const mp = mousePanRef.current;
        if (!mp || mp.id !== e.pointerId) return;
        mousePanRef.current = null;
        e.stopPropagation();
        if (mp.moved) suppressClickUntilRef.current = Date.now() + 260;
      }}
      onPointerCancel={(e) => {
        if (mousePanRef.current?.id === e.pointerId) mousePanRef.current = null;
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        suppressClickUntilRef.current = Date.now() + 260;
        if (scaleRef.current > ZOOM_SNAP) {
          commit(1, { x: 0, y: 0 });
          return;
        }
        const el = boxRef.current;
        if (!el) {
          commit(ZOOM_DBL, { x: 0, y: 0 });
          return;
        }
        const rect = el.getBoundingClientRect();
        const localX = e.clientX - (rect.left + rect.width / 2);
        const localY = e.clientY - (rect.top + rect.height / 2);
        commit(ZOOM_DBL, { x: localX * (1 - ZOOM_DBL), y: localY * (1 - ZOOM_DBL) });
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (Date.now() < suppressClickUntilRef.current || scaleRef.current > ZOOM_LOCK) return;
        onTap();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onTap();
        }
      }}
    >
      <img
        src={src}
        alt={alt}
        className={imgClassName}
        draggable={false}
        loading={loading}
        fetchPriority={fetchPriority}
        decoding="async"
        style={isZoomed || pan.x !== 0 || pan.y !== 0
          ? {
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
              transformOrigin: "center center",
              transition: isPinching || mousePanRef.current ? "none" : "transform 180ms ease",
            }
          : undefined}
      />
      {scale > ZOOM_SNAP && (
        <button
          type="button"
          className="vf-slide-zoom-pill"
          aria-label="重置缩放"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            commit(1, { x: 0, y: 0 });
          }}
        >
          {scale.toFixed(1)}× · 复位
        </button>
      )}
    </div>
  );
});

export default function VideoFeedClient({
  initialItems,
  initialStartId = "",
}: {
  initialItems: VideoFeedItem[];
  initialStartId?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startId = searchParams.get("start") || "";
  const targetCommentId = searchParams.get("comment") || "";
  const fromPage = searchParams.get("from") || "";

  const [items, setItems] = useState<VideoFeedItem[]>(initialItems);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialItems.length === 0);
  const [handledByVt] = useState<boolean>(() => isCrossRouteVtActive());
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [tempMutedId, setTempMutedId] = useState<string | null>(null);
  const [volumeNormalize, setVolumeNormalize] = useState(true);
  const [allowNextPreload, setAllowNextPreload] = useState(true);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [volDragging, setVolDragging] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [speed2xId, setSpeed2xId] = useState<string | null>(null);
  const [expandedBodyMap, setExpandedBodyMap] = useState<Record<string, boolean>>({});
  const [streamPrefs, setStreamPrefs] = useState<StreamPrefs>({ mode: "video", videoRatio: 60, pacePredict: false });
  const [streamPrefsReady, setStreamPrefsReady] = useState(false);
  const [streamPrefsOpen, setStreamPrefsOpen] = useState(false);
  const [draftMode, setDraftMode] = useState<StreamMode>("mixed");
  const [draftRatio, setDraftRatio] = useState<number>(60);
  const [draftPacePredict, setDraftPacePredict] = useState<boolean>(false);
  const [predictedPace, setPredictedPace] = useState<ReadingPace>("normal");
  const [endPromptMap, setEndPromptMap] = useState<Record<string, boolean>>({});
  const [articleImgIdxMap, setArticleImgIdxMap] = useState<Record<string, number>>({});
  // 单例全局 BGM 播放器与单音频仲裁（物理杜绝多篇图文背景音重叠）
  const feedBgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioEpochRef = useRef(0);
  const feedRequestSeqRef = useRef(0);
  const lastLoadedFeedKeyRef = useRef<string | null>(null);
  const activeBgmItemIdRef = useRef<string | null>(null);
  const activeBgmIndexRef = useRef<number>(-1);
  const prefetchedBgmUrlsRef = useRef<Set<string>>(new Set());
  const bgmPrefetchAbortRef = useRef<AbortController | null>(null);
  const bgmSawLoadingRef = useRef(false);
  const bgmReadyFlashTimerRef = useRef<number | null>(null);
  const bgmSuppressClickRef = useRef(false);
  const bgmScrubDragRef = useRef<{
    itemId: string;
    pointerId: number;
    startX: number;
    moved: boolean;
    rectLeft: number;
    rectWidth: number;
    targetTime: number;
    duration: number;
  } | null>(null);
  const [bgmState, setBgmState] = useState<{
    itemId: string | null;
    bufferedPct: number;
    loading: boolean;
    readyFlashSeq: number;
    failed: boolean;
    duration: number;
    currentTime: number;
    playing: boolean;
    scrubbing: boolean;
    scrubTime: number;
  }>({
    itemId: null,
    bufferedPct: 0,
    loading: false,
    readyFlashSeq: 0,
    failed: false,
    duration: 0,
    currentTime: 0,
    playing: false,
    scrubbing: false,
    scrubTime: 0,
  });
  const articleCarouselRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const articleScrollRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const articleScrollRefCallbacks = useRef<Record<string, (el: HTMLDivElement | null) => void>>({});
  const getArticleScrollRef = useCallback((id: string) => {
    if (!articleScrollRefCallbacks.current[id]) {
      articleScrollRefCallbacks.current[id] = (el: HTMLDivElement | null) => {
        if (el) articleScrollRefs.current[id] = el;
        else delete articleScrollRefs.current[id];
      };
    }
    return articleScrollRefCallbacks.current[id];
  }, []);
  const updateArticleScrollFade = useCallback((el: HTMLDivElement | null): boolean | null => {
    if (!el) return null;
    const hasTop = el.scrollTop > 6;
    const hasMore = el.scrollHeight - el.scrollTop - el.clientHeight > 6;
    el.classList.toggle("has-top", hasTop);
    el.classList.toggle("has-more", hasMore);
    return hasMore;
  }, []);
  const likedMapRef = useRef<Record<string, boolean>>({});
  const savedMapRef = useRef<Record<string, boolean>>({});
  const usedInitialItemsRef = useRef(false);
  const adhocTimersRef = useRef<Set<number>>(new Set());
  const scheduleAdhocTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      adhocTimersRef.current.delete(id);
      fn();
    }, ms);
    adhocTimersRef.current.add(id);
    return id;
  }, []);
  const articleTouchYRef = useRef<number | null>(null);
  const articleTapRef = useRef<{ id: string; time: number } | null>(null);
  const articleEnterRef = useRef<{
    id: string;
    at: number;
    chars: number;
    interacted: boolean;
    hitBottomAt: number | null;
    lingered: boolean;
    bufferedOnce: boolean;
  } | null>(null);
  const endPromptTimerRef = useRef<number | null>(null);
  const [streamAd, setStreamAd] = useState<ServedAd | null>(null);

  useEffect(() => {
    const saved = readStreamPrefs();
    if (saved) {
      setStreamPrefs(saved);
      setDraftMode(saved.mode);
      setDraftRatio(saved.videoRatio);
      setDraftPacePredict(saved.pacePredict === true);
    } else {
      setStreamPrefsOpen(true);
    }
    setPredictedPace(predictReadingPace(readPaceSamples()));
    setStreamPrefsReady(true);
  }, []);

  const scheduleEndPrompt = useCallback((itemId: string) => {
    if (!streamPrefs.pacePredict) return;
    if (endPromptTimerRef.current !== null) window.clearTimeout(endPromptTimerRef.current);
    const delay = predictedPace === "slow" ? 1000 : 1800;
    endPromptTimerRef.current = window.setTimeout(() => {
      endPromptTimerRef.current = null;
      if (articleEnterRef.current?.id === itemId) {
        articleEnterRef.current.lingered = true;
      }
      setEndPromptMap((prev) => (prev[itemId] ? prev : { ...prev, [itemId]: true }));
    }, delay);
  }, [streamPrefs.pacePredict, predictedPace]);
  const scheduleEndPromptRef = useRef(scheduleEndPrompt);
  scheduleEndPromptRef.current = scheduleEndPrompt;

  useEffect(() => {
    if (endPromptTimerRef.current !== null) {
      window.clearTimeout(endPromptTimerRef.current);
      endPromptTimerRef.current = null;
    }
    const prev = articleEnterRef.current;
    if (prev) {
      const readMs = Math.max(0, Date.now() - prev.at);
      const samples = recordPaceSample({
        skippedFast: readMs < 3500 && !prev.interacted && !prev.lingered,
        lingeredBottom: prev.lingered,
        interacted: prev.interacted,
        readMs,
        chars: prev.chars,
        ts: Date.now(),
      });
      setPredictedPace(predictReadingPace(samples));
    }
    const cur = items[activeIndex];
    if (cur && cur.itemKind === "article") {
      articleEnterRef.current = {
        id: cur.id,
        at: Date.now(),
        chars: Math.max(20, (cur.body || cur.title || "").length),
        interacted: false,
        hitBottomAt: null,
        lingered: false,
        bufferedOnce: false,
      };
      if (streamPrefs.pacePredict && (cur.body || "").length < 360) {
        endPromptTimerRef.current = window.setTimeout(() => {
          endPromptTimerRef.current = null;
          if (articleEnterRef.current?.id === cur.id) {
            articleEnterRef.current.lingered = true;
            setEndPromptMap((p) => (p[cur.id] ? p : { ...p, [cur.id]: true }));
          }
        }, 2200);
      }
      const scrollEl = articleScrollRefs.current[cur.id];
      if (scrollEl) {
        const hasMore = updateArticleScrollFade(scrollEl);
        if (hasMore === false && streamPrefs.pacePredict && endPromptTimerRef.current === null) {
          if (articleEnterRef.current && !articleEnterRef.current.hitBottomAt) {
            articleEnterRef.current.hitBottomAt = Date.now();
          }
          if (!likedMapRef.current[cur.id] && !savedMapRef.current[cur.id]) {
            scheduleEndPromptRef.current(cur.id);
          }
        }
      }
    } else {
      articleEnterRef.current = null;
    }
    return () => {
      if (endPromptTimerRef.current !== null) {
        window.clearTimeout(endPromptTimerRef.current);
        endPromptTimerRef.current = null;
      }
    };
  }, [activeIndex, items, streamPrefs.pacePredict, updateArticleScrollFade]);

  useEffect(() => {
    const ac = new AbortController();
    void serveAd("stream.feed", "web", ac.signal).then((ad) => {
      if (!ac.signal.aborted && ad && !ad.fallback) setStreamAd(ad);
    });
    return () => ac.abort();
  }, []);

  // 真实后端态：点赞 / 收藏 / 关注（按 id 或 authorId 同步）
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likeDeltaMap, setLikeDeltaMap] = useState<Record<string, number>>({});
  const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
  likedMapRef.current = likedMap;
  savedMapRef.current = savedMap;
  const [saveDeltaMap, setSaveDeltaMap] = useState<Record<string, number>>({});
  const [followMap, setFollowMap] = useState<Record<string, boolean>>({});
  const [justFollowedMap, setJustFollowedMap] = useState<Record<string, boolean>>({});
  const [commentDeltaMap, setCommentDeltaMap] = useState<Record<string, number>>({});
  const savedPositionsRef = useRef<Map<string, { sec: number; idx: number }>>(new Map());
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  // 清理旧版 localStorage["heika-video-pos"]，组件卸载或页面隐藏/关闭时销毁全部内存进度
  useEffect(() => {
    clearLegacySavedPositions();
    const map = savedPositionsRef.current;
    const clearAll = () => {
      map.clear();
    };
    window.addEventListener("pagehide", clearAll);
    window.addEventListener("beforeunload", clearAll);
    return () => {
      window.removeEventListener("pagehide", clearAll);
      window.removeEventListener("beforeunload", clearAll);
      map.clear();
    };
  }, []);

  // 滑过 10 个作品自动忘记历史播放进度
  useEffect(() => {
    const map = savedPositionsRef.current;
    for (const [id, entry] of map.entries()) {
      if (activeIndex - entry.idx > 10 || Math.abs(activeIndex - entry.idx) > 10) {
        map.delete(id);
      }
    }
  }, [activeIndex]);

  const getSavedPosition = useCallback((id: string): number | null => {
    const entry = savedPositionsRef.current.get(id);
    return entry ? entry.sec : null;
  }, []);

  const saveMemoryPosition = useCallback((id: string, sec: number, dur: number) => {
    if (!Number.isFinite(dur) || dur < 30 || !Number.isFinite(sec)) return;
    if (sec < 3 || sec >= dur - 4) {
      savedPositionsRef.current.delete(id);
    } else {
      savedPositionsRef.current.set(id, { sec: Math.round(sec), idx: activeIndexRef.current });
    }
  }, []);

  // 分享面板（通过 Portal 渲染，避免父层 overflow/backdrop 抖动）
  const [shareItem, setShareItem] = useState<VideoFeedItem | null>(null);

  // 抖音式「更多」面板（最近好友 + 分享 / 小窗 / 复制链接 / 查看详情）
  const [moreItem, setMoreItem] = useState<VideoFeedItem | null>(null);
  const [recentContacts, setRecentContacts] = useState<ShareContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [quickSendingId, setQuickSendingId] = useState<string | null>(null);

  // 纯净评论抽屉（若有关联应用则置顶展示资源卡片，不展示正文与标点）
  const [drawerItem, setDrawerItem] = useState<VideoFeedItem | null>(null);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const drawerCloseTimerRef = useRef<number | null>(null);
  const [fullscreenArticle, setFullscreenArticle] = useState<VideoFeedItem | null>(null);
  const [miniArticle, setMiniArticle] = useState<VideoFeedItem | null>(null);
  const [miniBgmPlaying, setMiniBgmPlaying] = useState(false);
  const miniBgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState("");
  const commentInputRef = useRef<HTMLInputElement | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);

  const insertCommentToken = useCallback((token: string) => {
    const el = commentInputRef.current;
    const start = el?.selectionStart ?? commentInput.length;
    const end = el?.selectionEnd ?? commentInput.length;
    const before = commentInput.slice(0, start);
    const after = commentInput.slice(end);
    const leadSpace = before && !/\s$/.test(before) ? " " : "";
    const trailSpace = after && !/^\s/.test(after) ? " " : " ";
    const piece = `${leadSpace}${token}${trailSpace}`;
    const next = `${before}${piece}${after}`;
    if (next.length > 500) return;
    setCommentInput(next);
    const caret = before.length + piece.length;
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus({ preventScroll: true });
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        /* ignore */
      }
    });
  }, [commentInput]);

  // 自动连播下一条（持久化 localStorage）+ 双击点赞提示
  const [autoplayNext, setAutoplayNext] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [fitMode, setFitMode] = useState<"contain" | "cover">("contain");
  const [cleanMode, setCleanMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsControlsVisible, setFsControlsVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isVideoPinching, setIsVideoPinching] = useState(false);
  const [articleZoomed, setArticleZoomed] = useState(false);
  const articleZoomedRef = useRef(false);
  articleZoomedRef.current = articleZoomed;
  useEffect(() => {
    if (articleZoomed) return;
    const activeItem = items[activeIndex];
    if (!activeItem) return;
    const box = articleCarouselRefs.current[activeItem.id];
    const targetSlideIdx = articleImgIdxMap[activeItem.id] || 0;
    if (!box || !targetSlideIdx) return;
    const raf = requestAnimationFrame(() => {
      if (box.clientWidth > 0) {
        box.scrollLeft = targetSlideIdx * box.clientWidth;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [articleZoomed, activeIndex, items, articleImgIdxMap]);
  const zoomRef = useRef(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activeVideoStageElRef = useRef<HTMLDivElement | null>(null);
  const videoTouchPinchRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const videoTouchPanRef = useRef<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null);
  const videoTouchCountRef = useRef(0);
  const videoHadMultiTouchRef = useRef(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openCommentMenuId, setOpenCommentMenuId] = useState<string | null>(null);
  const [commentMenuAnchor, setCommentMenuAnchor] = useState<{
    row: CommentRow;
    isRoot: boolean;
    canDelete: boolean;
    top: number;
    left: number;
    openDown: boolean;
  } | null>(null);
  const [expandedReplyIds, setExpandedReplyIds] = useState<Record<string, boolean>>({});
  const [forwardComment, setForwardComment] = useState<{ item: VideoFeedItem; comment: CommentRow } | null>(null);
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const autoOpenedCommentRef = useRef(false);
  const commentLocatedRef = useRef(false);
  const [heartPulseKey, setHeartPulseKey] = useState<{ id: string; seq: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const followBusyRef = useRef<Record<string, boolean>>({});
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  zoomRef.current = zoom;
  panRef.current = pan;

  useEffect(() => {
    try {
      setAutoplayNext(window.localStorage.getItem("heika-video-autoplay") === "1");
      const savedSpeed = Number(window.localStorage.getItem("heika-video-speed") || 1);
      if (SPEED_OPTIONS.includes(savedSpeed as (typeof SPEED_OPTIONS)[number])) setPlaybackSpeed(savedSpeed);
      if (window.localStorage.getItem("heika-video-fit") === "cover") setFitMode("cover");
      const savedMuteMode = window.localStorage.getItem("heika-video-mute-mode");
      const savedMutedRaw = window.localStorage.getItem("heika-video-muted");
      // 仅当用户显式开启了静音偏好时才默认静音，否则默认开启声音自动播放（被浏览器拦截时由 tempMutedId 自动降级）
      const preferMuted = savedMuteMode === "always_muted" || (savedMuteMode !== "always_unmuted" && savedMutedRaw === "1");
      setMuted(preferMuted);
      const rawVol = window.localStorage.getItem("heika-video-vol");
      if (rawVol !== null && rawVol !== "") {
        const savedVol = Number(rawVol);
        if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) setVolume(savedVol);
      }
    } catch { /* ignore */ }
    setVolumeNormalize(readVolumeNormalizePref());
    setAllowNextPreload(shouldPreloadNextAuto());
  }, []);

  useEffect(() => {
    const onAudioPref = (e: Event) => {
      const detail = (e as CustomEvent<{ normalize?: boolean }>).detail;
      if (typeof detail?.normalize === "boolean") {
        setVolumeNormalize(detail.normalize);
      } else {
        setVolumeNormalize(readVolumeNormalizePref());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === VOLUME_NORMALIZE_KEY) {
        setVolumeNormalize(e.newValue !== "0");
      }
    };
    window.addEventListener(AUDIO_PREF_EVENT, onAudioPref);
    window.addEventListener("storage", onStorage);
    const unsubscribeMute = subscribeMediaMuteChange(({ muted: nextMuted }) => {
      setMuted(nextMuted);
    });
    return () => {
      window.removeEventListener(AUDIO_PREF_EVENT, onAudioPref);
      window.removeEventListener("storage", onStorage);
      unsubscribeMute();
    };
  }, []);

  useEffect(() => {
    const conn = getNetworkConnection();
    if (!conn?.addEventListener) return;
    const onNetChange = () => setAllowNextPreload(shouldPreloadNextAuto());
    conn.addEventListener("change", onNetChange);
    return () => conn.removeEventListener?.("change", onNetChange);
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);
      setPortalTarget(activeFs && rootRef.current ? rootRef.current : document.body);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    setPortalTarget(isFullscreen && rootRef.current ? rootRef.current : document.body);
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) {
      setFsControlsVisible(true);
      return;
    }
    if (!fsControlsVisible) return;
    const t = window.setTimeout(() => setFsControlsVisible(false), 3000);
    return () => window.clearTimeout(t);
  }, [isFullscreen, fsControlsVisible]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setIsVideoPinching(false);
    setArticleZoomed(false);
  }, [activeIndex]);

  // Native non-passive touch & wheel listeners for video stage pinch-to-zoom IN & OUT.
  useEffect(() => {
    const el = activeVideoStageElRef.current;
    const curItem = items[activeIndex];
    if (!el || !curItem || curItem.itemKind === "article") return;

    const commitVideoZoom = (rawScale: number, rawPan: { x: number; y: number }) => {
      const nextScale = clampZoomVal(rawScale, ZOOM_MIN, ZOOM_MAX);
      let nextPan = { x: 0, y: 0 };
      if (nextScale > ZOOM_LOCK) {
        const rect = el.getBoundingClientRect();
        const maxX = Math.max(0, (rect.width * (nextScale - 1)) / 2);
        const maxY = Math.max(0, (rect.height * (nextScale - 1)) / 2);
        nextPan = {
          x: clampZoomVal(rawPan.x, -maxX, maxX),
          y: clampZoomVal(rawPan.y, -maxY, maxY),
        };
      }
      zoomRef.current = nextScale;
      panRef.current = nextPan;
      setZoom(nextScale);
      setPan(nextPan);
    };

    const rebaseline = (touches: TouchList) => {
      if (touches.length >= 2) {
        const a = touches[0];
        const b = touches[1];
        videoTouchPinchRef.current = {
          startDist: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
          startScale: zoomRef.current,
          startMidX: (a.clientX + b.clientX) / 2,
          startMidY: (a.clientY + b.clientY) / 2,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
        };
        videoTouchPanRef.current = null;
        setIsVideoPinching(true);
      } else if (touches.length === 1) {
        videoTouchPinchRef.current = null;
        videoTouchPanRef.current = {
          startX: touches[0].clientX,
          startY: touches[0].clientY,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
        };
        setIsVideoPinching(false);
      } else {
        videoTouchPinchRef.current = null;
        videoTouchPanRef.current = null;
        setIsVideoPinching(false);
      }
      videoTouchCountRef.current = touches.length;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        videoHadMultiTouchRef.current = true;
        if (longPressTimerRef.current !== null) {
          window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        if (longPressActiveRef.current) {
          const v = videoRefs.current[longPressActiveRef.current];
          if (v) v.playbackRate = playbackSpeed;
          longPressActiveRef.current = null;
          setSpeed2xId(null);
        }
        e.stopPropagation();
      } else if (e.touches.length === 1 && zoomRef.current > ZOOM_LOCK) {
        e.stopPropagation();
      }
      rebaseline(e.touches);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== videoTouchCountRef.current) {
        if (e.touches.length >= 2) {
          videoHadMultiTouchRef.current = true;
          if (longPressTimerRef.current !== null) {
            window.clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
          }
        }
        rebaseline(e.touches);
      }
      if (e.touches.length >= 2) {
        e.preventDefault();
        e.stopPropagation();
        if (!videoTouchPinchRef.current) rebaseline(e.touches);
        const p = videoTouchPinchRef.current;
        if (!p) return;
        const a = e.touches[0];
        const b = e.touches[1];
        const curDist = Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY));
        const nextScale = clampZoomVal(p.startScale * (curDist / p.startDist), ZOOM_MIN, ZOOM_MAX);
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const curMidX = (a.clientX + b.clientX) / 2;
        const curMidY = (a.clientY + b.clientY) / 2;
        const ratio = nextScale / Math.max(0.01, p.startScale);
        commitVideoZoom(nextScale, {
          x: (p.startPanX - (p.startMidX - cx)) * ratio + (curMidX - cx),
          y: (p.startPanY - (p.startMidY - cy)) * ratio + (curMidY - cy),
        });
        return;
      }
      if (e.touches.length === 1 && zoomRef.current > ZOOM_LOCK && videoTouchPanRef.current) {
        e.preventDefault();
        e.stopPropagation();
        commitVideoZoom(zoomRef.current, {
          x: videoTouchPanRef.current.startPanX + (e.touches[0].clientX - videoTouchPanRef.current.startX),
          y: videoTouchPanRef.current.startPanY + (e.touches[0].clientY - videoTouchPanRef.current.startY),
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      rebaseline(e.touches);
      if (e.touches.length === 0) {
        if (zoomRef.current < ZOOM_SNAP) {
          commitVideoZoom(1, { x: 0, y: 0 });
        }
        if (videoHadMultiTouchRef.current) {
          suppressClickRef.current = true;
          videoHadMultiTouchRef.current = false;
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !isFullscreen && zoomRef.current <= ZOOM_LOCK) return;
      e.preventDefault();
      e.stopPropagation();
      const prev = zoomRef.current;
      const next = clampZoomVal(prev * Math.exp(-e.deltaY * 0.004), ZOOM_MIN, ZOOM_MAX);
      if (next < ZOOM_SNAP) {
        commitVideoZoom(1, { x: 0, y: 0 });
        return;
      }
      const rect = el.getBoundingClientRect();
      const localX = e.clientX - (rect.left + rect.width / 2);
      const localY = e.clientY - (rect.top + rect.height / 2);
      const ratio = next / Math.max(0.01, prev);
      commitVideoZoom(next, {
        x: (panRef.current.x - localX) * ratio + localX,
        y: (panRef.current.y - localY) * ratio + localY,
      });
    };

    el.addEventListener("touchstart", onTouchStart, { passive: false });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      el.removeEventListener("wheel", onWheel);
    };
  }, [activeIndex, items, isFullscreen, playbackSpeed]);

  const toggleFullscreen = useCallback(async () => {
    const el = rootRef.current;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (el && el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  }, []);

  const chooseSpeed = useCallback((s: number) => {
    setPlaybackSpeed(s);
    try { window.localStorage.setItem("heika-video-speed", String(s)); } catch { /* ignore */ }
    const curItem = items[activeIndex];
    const el = curItem ? videoRefs.current[curItem.id] : null;
    if (el) el.playbackRate = s;
  }, [items, activeIndex]);

  const toggleFitMode = useCallback(() => {
    setFitMode((prev) => {
      const next = prev === "contain" ? "cover" : "contain";
      try { window.localStorage.setItem("heika-video-fit", next); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const toggleAutoplayNext = useCallback(() => {
    setAutoplayNext((prev) => {
      const next = !prev;
      try { window.localStorage.setItem("heika-video-autoplay", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const longPressTimerRef = useRef<number | null>(null);
  const longPressActiveRef = useRef<string | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    emitGlobalNotice(msg);
  }, []);

  const hydrateFromFeed = useCallback((list: VideoFeedItem[]) => {
    const nextLiked: Record<string, boolean> = {};
    const nextSaved: Record<string, boolean> = {};
    const nextFollow: Record<string, boolean> = {};
    for (const item of list) {
      if (typeof item.liked === "boolean") nextLiked[item.id] = item.liked;
      if (typeof item.saved === "boolean") nextSaved[item.id] = item.saved;
      if (item.authorId && typeof item.followingAuthor === "boolean") {
        nextFollow[item.authorId] = item.followingAuthor;
      }
    }
    setLikedMap((prev) => ({ ...prev, ...nextLiked }));
    setSavedMap((prev) => ({ ...prev, ...nextSaved }));
    setFollowMap((prev) => ({ ...prev, ...nextFollow }));
  }, []);

  useEffect(() => {
    if (initialItems.length > 0) {
      hydrateFromFeed(initialItems);
      // 仅在 SSR 返回接近完整列表时才写入完整视频流缓存，避免 5 条首屏切片污染 video:100 缓存
      if (initialItems.length >= 10) {
        setCachedVideoFeed(buildVideoFeedCacheKey("video", 100, initialStartId || ""), initialItems, viewerId);
      }
    }
  }, [initialItems, initialStartId, viewerId, hydrateFromFeed]);

  // If SSR returned empty items (e.g. cold catch or transient error), hydrate instantly from client cache or preview seed.
  useEffect(() => {
    if (initialItems.length > 0) return;
    const key = buildVideoFeedCacheKey(streamPrefs.mode, streamPrefs.videoRatio, startId);
    const cached = getCachedVideoFeed(key);
    if (cached && cached.items.length > 0) {
      setItems(cached.items);
      if (cached.viewerId) setViewerId(cached.viewerId);
      hydrateFromFeed(cached.items);
      setLoading(false);
      return;
    }
    const preview = getVideoPreview(startId);
    if (preview) {
      setItems([preview]);
      setLoading(false);
    }
  }, [initialItems.length, startId, streamPrefs.mode, streamPrefs.videoRatio, hydrateFromFeed]);

  const handleBack = useCallback(() => {
    if (runTopBackLayer()) return;
    emitDesktopNavEvent();
    const fallback = resolveFromParam(fromPage, "/videos", "/?tab=discover");
    goBack(router, fallback, { from: fromPage || undefined, dir: "zoom-out", skipLayers: true });
  }, [fromPage, router]);

  useEffect(() => {
    if (!streamPrefsReady) return;
    const cacheKey = buildVideoFeedCacheKey(streamPrefs.mode, streamPrefs.videoRatio, startId);
    const dedupeItems = (raw: VideoFeedItem[]) => {
      const seen = new Set<string>();
      const out: VideoFeedItem[] = [];
      for (const it of raw) {
        if (!it?.id || seen.has(it.id)) continue;
        seen.add(it.id);
        out.push(it);
      }
      return out;
    };
    const isInitialSsrMatch =
      !usedInitialItemsRef.current &&
      initialItems.length > 0 &&
      (initialStartId || "") === startId &&
      streamPrefs.mode === "video";
    if (isInitialSsrMatch) {
      usedInitialItemsRef.current = true;
      // 5 条 SSR 首屏仅用于秒开展示：完整列表（>=10 条）才跳过补拉
      if (initialItems.length >= 10) {
        lastLoadedFeedKeyRef.current = cacheKey;
        setCachedVideoFeed(cacheKey, initialItems, viewerId);
        setLoading(false);
        return;
      }
      lastLoadedFeedKeyRef.current = cacheKey;
    } else {
      usedInitialItemsRef.current = true;
    }

    const modeOrRatioChanged = lastLoadedFeedKeyRef.current !== null && lastLoadedFeedKeyRef.current !== cacheKey;
    const resetFeedPosition = () => {
      setActiveIndex(0);
      setPausedMap({});
      if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    };

    const cached = getCachedVideoFeed(cacheKey);
    const cachedList = cached?.items?.length ? dedupeItems(cached.items) : [];
    const hasSeededItems = cachedList.length > 0 || (isInitialSsrMatch && initialItems.length > 0) || Boolean(getVideoPreview(startId));
    if (modeOrRatioChanged) {
      Object.values(videoRefs.current).forEach((v) => {
        if (v && !v.paused) v.pause();
      });
      audioEpochRef.current += 1;
      activeBgmItemIdRef.current = null;
      activeBgmIndexRef.current = -1;
      feedBgmAudioRef.current?.pause();
      resetFeedPosition();
    }
    if (cachedList.length > 0) {
      setItems(cachedList);
      lastLoadedFeedKeyRef.current = cacheKey;
      if (cached?.viewerId) setViewerId(cached.viewerId);
      hydrateFromFeed(cachedList);
      setLoading(false);
      // Fresh cache (<45s): skip redundant network flash altogether.
      if (cached && Date.now() - cached.at < 45_000) return;
    } else if (modeOrRatioChanged) {
      // 切换模式或混刷比例且新键无缓存时，先清掉旧模式列表并展示加载态，杜绝“顶栏已变、列表仍旧”
      setItems([]);
      setLoading(true);
    }

    const reqSeq = ++feedRequestSeqRef.current;
    let alive = true;
    const params = new URLSearchParams();
    if (startId) params.set("startId", startId);
    params.set("mode", streamPrefs.mode);
    params.set("videoRatio", String(streamPrefs.videoRatio));
    if (!hasSeededItems && (modeOrRatioChanged || items.length === 0)) {
      setLoading(true);
    }
    void publicRequest<{ items?: VideoFeedItem[]; viewerId?: string | null }>(`/api/v1/posts/video-feed?${params.toString()}`)
      .then((res) => {
        if (!alive || reqSeq !== feedRequestSeqRef.current) return;
        const nextViewerId = res?.viewerId ?? null;
        setViewerId(nextViewerId);
        const rawList = res?.items || [];
        const filtered = streamPrefs.mode === "article"
          ? rawList.filter((it) => it.itemKind === "article" && !it.videoUrl)
          : rawList;
        const list = dedupeItems(filtered);
        if (list.length > 0) {
          setItems(list);
          lastLoadedFeedKeyRef.current = cacheKey;
          hydrateFromFeed(list);
          setCachedVideoFeed(cacheKey, list, nextViewerId);
          if (modeOrRatioChanged || (!cached && items.length === 0)) {
            resetFeedPosition();
          }
        } else if (modeOrRatioChanged) {
          setItems([]);
          lastLoadedFeedKeyRef.current = cacheKey;
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive && reqSeq === feedRequestSeqRef.current) setLoading(false);
      });
    return () => {
      alive = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startId, streamPrefsReady, streamPrefs.mode, streamPrefs.videoRatio, hydrateFromFeed, initialItems.length, initialStartId]);

  const autoMutedToastShownRef = useRef(false);
  const autoplayBlockedRef = useRef<Record<string, boolean>>({});
  const prevActiveIdRef = useRef<string | null>(null);

  const readBgmBufferedPct = useCallback((el: HTMLAudioElement): number => {
    if (!Number.isFinite(el.duration) || el.duration <= 0 || !el.buffered.length) return 0;
    try {
      const end = el.buffered.end(el.buffered.length - 1);
      return Math.max(0, Math.min(100, Math.round((end / el.duration) * 100)));
    } catch {
      return 0;
    }
  }, []);

  const formatBgmClock = useCallback((sec: number): string => {
    if (!Number.isFinite(sec) || sec <= 0) return "00:00";
    const total = Math.floor(sec);
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }, []);

  const pauseAllVideos = useCallback(() => {
    Object.values(videoRefs.current).forEach((v) => {
      if (v && !v.paused) v.pause();
    });
  }, []);

  const stopMiniBgmImmediate = useCallback((stripSrc = false) => {
    const miniAudio = miniBgmAudioRef.current;
    if (miniAudio) {
      miniAudio.pause();
      if (stripSrc) {
        try { miniAudio.currentTime = 0; } catch { /* ignore */ }
        if (miniAudio.hasAttribute("src")) {
          miniAudio.removeAttribute("src");
          try { miniAudio.load(); } catch { /* ignore */ }
        }
      }
    }
    setMiniBgmPlaying(false);
  }, []);

  const stopFeedBgmImmediate = useCallback((resetState = true) => {
    audioEpochRef.current += 1;
    activeBgmItemIdRef.current = null;
    activeBgmIndexRef.current = -1;
    bgmSawLoadingRef.current = false;
    bgmScrubDragRef.current = null;
    const el = feedBgmAudioRef.current;
    if (el) {
      el.pause();
      try { el.currentTime = 0; } catch { /* ignore */ }
      if (el.hasAttribute("src")) {
        el.removeAttribute("src");
        try { el.load(); } catch { /* ignore */ }
      }
    }
    if (resetState) {
      setBgmState((prev) => (
        prev.itemId === null && !prev.playing && !prev.loading && !prev.scrubbing && !prev.failed
          ? prev
          : {
              itemId: null,
              bufferedPct: 0,
              loading: false,
              readyFlashSeq: 0,
              failed: false,
              duration: 0,
              currentTime: 0,
              playing: false,
              scrubbing: false,
              scrubTime: 0,
            }
      ));
    }
  }, []);

  const playFeedBgmForItem = useCallback((
    item: VideoFeedItem,
    idx: number,
    opts?: { forceReload?: boolean; seekTo?: number; forceUnmute?: boolean },
  ) => {
    const el = feedBgmAudioRef.current;
    if (!el || !item.bgmUrl) return;
    // 主流播放任意图文 BGM 时，立即暂停小窗音频，严格互斥
    stopMiniBgmImmediate(false);
    const epoch = ++audioEpochRef.current;
    const needsLoad = Boolean(opts?.forceReload)
      || activeBgmItemIdRef.current !== item.id
      || el.getAttribute("src") !== item.bgmUrl;
    if (needsLoad) {
      el.pause();
      activeBgmItemIdRef.current = item.id;
      activeBgmIndexRef.current = idx;
      bgmSawLoadingRef.current = true;
      setBgmState({
        itemId: item.id,
        bufferedPct: 0,
        loading: true,
        readyFlashSeq: 0,
        failed: false,
        duration: item.bgmDurationSec || 0,
        currentTime: opts?.seekTo && opts.seekTo > 0 ? opts.seekTo : 0,
        playing: false,
        scrubbing: false,
        scrubTime: 0,
      });
      el.src = item.bgmUrl;
      try { el.load(); } catch { /* ignore */ }
    } else {
      activeBgmIndexRef.current = idx;
    }
    if (opts?.seekTo && opts.seekTo > 0) {
      try { el.currentTime = opts.seekTo; } catch { /* ignore */ }
    }
    const isTempMuted = Boolean(autoplayBlockedRef.current[item.id]);
    const effectiveMuted = opts?.forceUnmute ? false : (muted || isTempMuted);
    el.muted = effectiveMuted;
    el.volume = volume > 0 ? volume : 0.7;
    applyAudioNormalize(el, volumeNormalize);
    void el.play()
      .then(() => {
        if (epoch !== audioEpochRef.current) {
          el.pause();
          return;
        }
        if (!effectiveMuted) {
          delete autoplayBlockedRef.current[item.id];
          setTempMutedId((cur) => (cur === item.id ? null : cur));
        }
      })
      .catch((err: unknown) => {
        if (epoch !== audioEpochRef.current) return;
        const errName = (err as { name?: string } | null)?.name;
        if (errName === "NotAllowedError" && !muted && !opts?.forceUnmute) {
          autoplayBlockedRef.current[item.id] = true;
          setTempMutedId(item.id);
          if (!autoMutedToastShownRef.current) {
            autoMutedToastShownRef.current = true;
            showToast("点一下屏幕或右上角喇叭开启背景音乐");
          }
        }
      });
  }, [muted, volume, volumeNormalize, showToast, stopMiniBgmImmediate]);

  // 给单例 feedBgmAudioRef 挂载进度/缓冲/就绪一次性扫光/错误监听
  useEffect(() => {
    const el = feedBgmAudioRef.current;
    if (!el) return;
    const triggerReadyFlash = () => {
      if (!bgmSawLoadingRef.current) return;
      bgmSawLoadingRef.current = false;
      setBgmState((prev) => ({ ...prev, loading: false, failed: false, readyFlashSeq: prev.readyFlashSeq + 1 }));
      if (bgmReadyFlashTimerRef.current !== null) window.clearTimeout(bgmReadyFlashTimerRef.current);
      bgmReadyFlashTimerRef.current = window.setTimeout(() => {
        bgmReadyFlashTimerRef.current = null;
        setBgmState((prev) => (prev.readyFlashSeq ? { ...prev, readyFlashSeq: 0 } : prev));
      }, 720);
    };
    const onLoadStart = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      bgmSawLoadingRef.current = true;
      setBgmState((prev) => ({ ...prev, itemId: id, loading: true, failed: false, bufferedPct: 0 }));
    };
    const onProgress = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      const pct = readBgmBufferedPct(el);
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, bufferedPct: pct, ...(dur > 0 ? { duration: dur } : {}) } : prev));
    };
    const onLoadedMetadata = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      const pct = readBgmBufferedPct(el);
      setBgmState((prev) => (prev.itemId === id ? { ...prev, bufferedPct: pct, ...(dur > 0 ? { duration: dur } : {}) } : prev));
    };
    const onWaiting = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      bgmSawLoadingRef.current = true;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, loading: true } : prev));
    };
    const onCanPlay = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      const pct = readBgmBufferedPct(el);
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, loading: false, failed: false, bufferedPct: pct, ...(dur > 0 ? { duration: dur } : {}) } : prev));
      triggerReadyFlash();
    };
    const onPlaying = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, playing: true, loading: false, failed: false } : prev));
      triggerReadyFlash();
    };
    const onPause = () => {
      const id = activeBgmItemIdRef.current;
      if (!id) return;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, playing: false, loading: false } : prev));
    };
    const onTimeUpdate = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || bgmScrubDragRef.current?.moved) return;
      const pct = readBgmBufferedPct(el);
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, currentTime: el.currentTime || 0, bufferedPct: pct, ...(dur > 0 ? { duration: dur } : {}) } : prev));
    };
    const onError = () => {
      const id = activeBgmItemIdRef.current;
      if (!id || !el.getAttribute("src")) return;
      bgmSawLoadingRef.current = false;
      setBgmState((prev) => (prev.itemId === id ? { ...prev, playing: false, loading: false, failed: true } : prev));
    };
    el.addEventListener("loadstart", onLoadStart);
    el.addEventListener("progress", onProgress);
    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("waiting", onWaiting);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("playing", onPlaying);
    el.addEventListener("pause", onPause);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("error", onError);
    return () => {
      el.removeEventListener("loadstart", onLoadStart);
      el.removeEventListener("progress", onProgress);
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("waiting", onWaiting);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("playing", onPlaying);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("error", onError);
    };
  }, [readBgmBufferedPct]);

  // 页面切后台立即销毁/暂停全部媒体；组件卸载彻底释放全部音视频元素
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      stopFeedBgmImmediate();
      stopMiniBgmImmediate(false);
      pauseAllVideos();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const videosMap = videoRefs.current;
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (bgmPrefetchAbortRef.current) {
        bgmPrefetchAbortRef.current.abort();
        bgmPrefetchAbortRef.current = null;
      }
      if (bgmReadyFlashTimerRef.current !== null) {
        window.clearTimeout(bgmReadyFlashTimerRef.current);
        bgmReadyFlashTimerRef.current = null;
      }
      stopFeedBgmImmediate(false);
      stopMiniBgmImmediate(true);
      Object.values(videosMap).forEach((v) => {
        if (v) v.pause();
      });
    };
  }, [pauseAllVideos, stopFeedBgmImmediate, stopMiniBgmImmediate]);

  // 滑停后预取后续 1–2 篇图文 BGM 前 192KB（每 URL 会话内最多预取一次，可随时 abort）
  useEffect(() => {
    if (bgmPrefetchAbortRef.current) {
      bgmPrefetchAbortRef.current.abort();
      bgmPrefetchAbortRef.current = null;
    }
    const candidates = [items[activeIndex + 1], items[activeIndex + 2]]
      .filter((it): it is VideoFeedItem => Boolean(it && it.itemKind === "article" && it.bgmUrl))
      .map((it) => it.bgmUrl as string)
      .filter((url) => !prefetchedBgmUrlsRef.current.has(url));
    if (!candidates.length) return;
    const ac = new AbortController();
    bgmPrefetchAbortRef.current = ac;
    const timer = window.setTimeout(() => {
      candidates.forEach((url) => {
        if (prefetchedBgmUrlsRef.current.has(url)) return;
        prefetchedBgmUrlsRef.current.add(url);
        void fetch(url, {
          headers: { Range: "bytes=0-196607" },
          signal: ac.signal,
        })
          .then((res) => {
            if (res.status === 206) return res.arrayBuffer();
            void res.body?.cancel().catch(() => {});
            return null;
          })
          .catch(() => {});
      });
    }, 320);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
      if (bgmPrefetchAbortRef.current === ac) bgmPrefetchAbortRef.current = null;
    };
  }, [activeIndex, items]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.clientHeight) return;
    const exact = el.scrollTop / el.clientHeight;
    // 用户刚开始离开当前图文（>18% 屏高），立即销毁 BGM 避免串音
    if (activeBgmIndexRef.current >= 0 && Math.abs(exact - activeBgmIndexRef.current) > 0.18) {
      stopFeedBgmImmediate();
    }
    items.forEach((item, idx) => {
      if (Math.abs(exact - idx) > 0.18) {
        const vid = videoRefs.current[item.id];
        if (vid && !vid.paused) vid.pause();
      }
    });
    const next = Math.round(exact);
    // 允许滑到末尾「当前已刷完」占位页（index === items.length）
    const clamped = Math.max(0, Math.min(items.length, next));
    if (clamped !== activeIndex) setActiveIndex(clamped);
  }, [activeIndex, items, stopFeedBgmImmediate]);

  useEffect(() => {
    const activeItem = items[activeIndex];
    const prevId = prevActiveIdRef.current;
    if (prevId && prevId !== activeItem?.id) {
      delete autoplayBlockedRef.current[prevId];
      const prevEl = videoRefs.current[prevId];
      const prevItem = items.find((it) => it.id === prevId);
      if (prevItem && prevItem.itemKind !== "article" && prevEl) {
        const watchSeconds = Math.max(0, Math.round(Number.isFinite(prevEl.currentTime) ? prevEl.currentTime : 0));
        const videoDuration = Math.max(0, Math.round(Number.isFinite(prevEl.duration) ? prevEl.duration : 0));
        const completed = videoDuration > 0 && watchSeconds >= Math.max(1, videoDuration - 1);
        if (watchSeconds > 0 || completed) {
          trackCreatorTelemetry({
            postId: prevItem.id,
            source: "video_feed",
            watchSeconds,
            videoDuration: videoDuration > 0 ? videoDuration : undefined,
            completed,
          });
        }
      }
    }
    prevActiveIdRef.current = activeItem?.id ?? null;
    setTempMutedId((cur) => (cur && activeItem?.id === cur ? cur : null));

    // 先停掉旧的图文 BGM / 小窗音频（stopFeedBgmImmediate 会递增 audioEpochRef），
    // 再领取本次视频的 epoch，杜绝 curVideoEpoch 与 audioEpochRef 永远差 1 导致自杀式 pause()
    let curVideoEpoch = 0;
    if (activeItem && !pausedMap[activeItem.id] && activeItem.itemKind !== "article") {
      stopFeedBgmImmediate();
      stopMiniBgmImmediate(false);
      curVideoEpoch = ++audioEpochRef.current;
    }

    items.forEach((item, idx) => {
      const el = videoRefs.current[item.id];
      if (!el) return;
      if (idx === activeIndex && !pausedMap[item.id] && item.itemKind !== "article") {
        const isTempMuted = Boolean(autoplayBlockedRef.current[item.id]);
        const effectiveMuted = muted || isTempMuted;
        el.muted = effectiveMuted;
        el.volume = volume > 0 ? volume : 0.85;
        el.playbackRate = speed2xId === item.id ? 2 : playbackSpeed;
        applyAudioNormalize(el, volumeNormalize);
        void el.play()
          .then(() => {
            if (curVideoEpoch && curVideoEpoch !== audioEpochRef.current) {
              el.pause();
              return;
            }
            if (!effectiveMuted) {
              delete autoplayBlockedRef.current[item.id];
              setTempMutedId((cur) => (cur === item.id ? null : cur));
            }
          })
          .catch((err: unknown) => {
            if (curVideoEpoch && curVideoEpoch !== audioEpochRef.current) return;
            // 严格仅在 NotAllowedError 时临时静音当前媒体元素；绝不因 AbortError / NotSupportedError 置静音
            const errName = (err as { name?: string } | null)?.name;
            if (errName === "NotAllowedError" && !muted) {
              autoplayBlockedRef.current[item.id] = true;
              setTempMutedId(item.id);
              el.muted = true;
              if (!autoMutedToastShownRef.current) {
                autoMutedToastShownRef.current = true;
                showToast("浏览器限制自动播放声音，点右上角喇叭或轻触画面开启");
              }
              void el.play().catch(() => {});
            }
          });
      } else {
        el.pause();
      }
    });

    if (activeItem && activeItem.itemKind === "article" && activeItem.bgmUrl) {
      if (miniArticle?.id === activeItem.id) {
        if (activeBgmItemIdRef.current === activeItem.id) stopFeedBgmImmediate();
      } else if (!pausedMap[activeItem.id]) {
        playFeedBgmForItem(activeItem, activeIndex);
      } else if (activeBgmItemIdRef.current === activeItem.id) {
        feedBgmAudioRef.current?.pause();
      } else if (activeBgmItemIdRef.current !== null) {
        stopFeedBgmImmediate();
      }
    } else if (!activeItem || activeItem.itemKind !== "article" || !activeItem.bgmUrl) {
      if (activeBgmItemIdRef.current !== null) stopFeedBgmImmediate();
    }
  }, [activeIndex, items, muted, volume, pausedMap, speed2xId, playbackSpeed, volumeNormalize, showToast, miniArticle?.id, playFeedBgmForItem, stopFeedBgmImmediate, stopMiniBgmImmediate]);

  // 任意用户手势后恢复 AudioContext，并把被自动播放策略临时静音的当前视频还原为用户真实 muted/volume 状态
  const gestureStateRef = useRef({
    items,
    activeIndex,
    muted,
    volume,
    tempMutedId,
    pausedMap,
    volumeNormalize,
  });
  gestureStateRef.current = {
    items,
    activeIndex,
    muted,
    volume,
    tempMutedId,
    pausedMap,
    volumeNormalize,
  };

  useEffect(() => {
    const onUserGesture = (e: Event) => {
      resumeAudioNormalizeContext();
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(".vf-desktop-vol-wrap, .vf-mobile-vol-btn")) return;
      const {
        items: curItems,
        activeIndex: curIdx,
        muted: curMuted,
        volume: curVol,
        tempMutedId: curTempMutedId,
        pausedMap: curPausedMap,
        volumeNormalize: curNormalize,
      } = gestureStateRef.current;
      const curItem = curItems[curIdx];
      if (!curItem) return;
      const videoEl = videoRefs.current[curItem.id];
      const audioEl = activeBgmItemIdRef.current === curItem.id ? feedBgmAudioRef.current : null;
      if (videoEl) applyAudioNormalize(videoEl, curNormalize);
      if (audioEl) applyAudioNormalize(audioEl, curNormalize);
      if (curMuted) return;
      if (!autoplayBlockedRef.current[curItem.id] && curTempMutedId !== curItem.id) return;
      delete autoplayBlockedRef.current[curItem.id];
      setTempMutedId((cur) => (cur === curItem.id ? null : cur));
      const targetVol = curVol > 0 ? curVol : 0.85;
      if (videoEl && curItem.itemKind !== "article" && !curPausedMap[curItem.id]) {
        const epoch = audioEpochRef.current;
        videoEl.muted = false;
        videoEl.volume = targetVol;
        void videoEl.play().then(() => { if (epoch !== audioEpochRef.current) videoEl.pause(); }).catch(() => {});
      }
      if (audioEl && curItem.itemKind === "article" && curItem.bgmUrl && !curPausedMap[curItem.id]) {
        const epoch = audioEpochRef.current;
        audioEl.muted = false;
        audioEl.volume = curVol > 0 ? curVol : 0.7;
        void audioEl.play().then(() => { if (epoch !== audioEpochRef.current) audioEl.pause(); }).catch(() => {});
      }
    };
    window.addEventListener("pointerdown", onUserGesture, { passive: true });
    window.addEventListener("touchstart", onUserGesture, { passive: true });
    window.addEventListener("click", onUserGesture, { passive: true });
    window.addEventListener("keydown", onUserGesture, { passive: true });
    window.addEventListener("wheel", onUserGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onUserGesture);
      window.removeEventListener("touchstart", onUserGesture);
      window.removeEventListener("click", onUserGesture);
      window.removeEventListener("keydown", onUserGesture);
      window.removeEventListener("wheel", onUserGesture);
    };
  }, []);

  const scrollToIndex = useCallback((targetIdx: number) => {
    const el = scrollerRef.current;
    if (!el || !el.clientHeight) return;
    const clamped = Math.max(0, Math.min(items.length, targetIdx));
    el.scrollTo({ top: clamped * el.clientHeight, behavior: "smooth" });
    setActiveIndex(clamped);
  }, [items.length]);

  useEffect(() => {
    const timers = adhocTimersRef.current;
    return () => {
      if (drawerCloseTimerRef.current !== null) {
        window.clearTimeout(drawerCloseTimerRef.current);
        drawerCloseTimerRef.current = null;
      }
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const miniAudio = miniBgmAudioRef.current;
    if (!miniAudio || !miniArticle?.bgmUrl) return;
    miniAudio.muted = muted;
    miniAudio.volume = volume > 0 ? volume : 0.7;
    applyAudioNormalize(miniAudio, volumeNormalize);
  }, [muted, volume, volumeNormalize, miniArticle]);

  const closeDrawer = useCallback(() => {
    if (!drawerItem) return;
    setOpenCommentMenuId(null);
    setCommentMenuAnchor(null);
    setConfirmDeleteId(null);
    const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
    if (!isMobile) {
      setDrawerClosing(false);
      setDrawerItem(null);
      return;
    }
    if (drawerCloseTimerRef.current !== null) return;
    setDrawerClosing(true);
    drawerCloseTimerRef.current = window.setTimeout(() => {
      drawerCloseTimerRef.current = null;
      setDrawerItem(null);
      setDrawerClosing(false);
    }, 250);
  }, [drawerItem]);

  const dockArticleMiniWindow = useCallback((item: VideoFeedItem) => {
    const feedAudio = activeBgmItemIdRef.current === item.id ? feedBgmAudioRef.current : null;
    const wasPlaying = Boolean(item.bgmUrl && feedAudio && !feedAudio.paused);
    const resumeAt = feedAudio?.currentTime || 0;
    stopFeedBgmImmediate();
    const shouldPlay = wasPlaying || Boolean(item.bgmUrl && !pausedMap[item.id] && !muted);
    setFullscreenArticle(null);
    setMiniArticle(item);
    setMiniBgmPlaying(shouldPlay);
    if (item.bgmUrl) {
      const miniAudio = miniBgmAudioRef.current;
      if (miniAudio) {
        miniAudio.src = item.bgmUrl;
        try { miniAudio.load(); } catch { /* ignore */ }
        try {
          if (resumeAt > 0) miniAudio.currentTime = resumeAt;
        } catch { /* ignore */ }
        miniAudio.muted = muted;
        miniAudio.volume = volume > 0 ? volume : 0.7;
        applyAudioNormalize(miniAudio, volumeNormalize);
        if (shouldPlay) {
          pauseAllVideos();
          void miniAudio.play()
            .then(() => setMiniBgmPlaying(true))
            .catch(() => setMiniBgmPlaying(false));
        }
      }
    }
    showToast("已收起至右下角小窗");
  }, [muted, pausedMap, pauseAllVideos, showToast, stopFeedBgmImmediate, volume, volumeNormalize]);

  const restoreMiniArticle = useCallback(() => {
    if (!miniArticle) return;
    const target = miniArticle;
    const idx = items.findIndex((it) => it.id === target.id);
    if (idx >= 0) scrollToIndex(idx);
    const miniAudio = miniBgmAudioRef.current;
    const curTime = miniAudio?.currentTime || 0;
    const wasPlaying = Boolean(miniAudio && !miniAudio.paused);
    stopMiniBgmImmediate(true);
    setMiniArticle(null);
    setFullscreenArticle(target);
    if (target.bgmUrl && wasPlaying) {
      setPausedMap((prev) => ({ ...prev, [target.id]: false }));
      playFeedBgmForItem(target, idx >= 0 ? idx : activeIndexRef.current, { seekTo: curTime });
    }
  }, [items, miniArticle, playFeedBgmForItem, scrollToIndex, stopMiniBgmImmediate]);

  const closeMiniArticle = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    stopMiniBgmImmediate(true);
    setMiniArticle(null);
  }, [stopMiniBgmImmediate]);

  const toggleMiniBgm = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const a = miniBgmAudioRef.current;
    if (!a || !miniArticle?.bgmUrl) return;
    if (a.paused) {
      // 用户手动恢复小窗播放：立即停止主流视频与 BGM
      stopFeedBgmImmediate();
      pauseAllVideos();
      resumeAudioNormalizeContext();
      if (a.getAttribute("src") !== miniArticle.bgmUrl) {
        a.src = miniArticle.bgmUrl;
        try { a.load(); } catch { /* ignore */ }
      }
      a.muted = false;
      a.volume = volume > 0 ? volume : 0.7;
      applyAudioNormalize(a, volumeNormalize);
      void a.play().then(() => setMiniBgmPlaying(true)).catch(() => {});
    } else {
      a.pause();
      setMiniBgmPlaying(false);
    }
  }, [miniArticle?.bgmUrl, pauseAllVideos, stopFeedBgmImmediate, volume, volumeNormalize]);

  const toggleArticleBgm = useCallback((item: VideoFeedItem, idx: number) => {
    if (!item.bgmUrl) return;
    resumeAudioNormalizeContext();
    if (miniArticle?.id === item.id) {
      stopMiniBgmImmediate(true);
      setMiniArticle(null);
    }
    const a = feedBgmAudioRef.current;
    const isCurrentlyMuted = Boolean(muted || a?.muted || tempMutedId === item.id || autoplayBlockedRef.current[item.id]);
    if (bgmState.itemId === item.id && bgmState.failed) {
      if (muted) {
        setMuted(false);
        setLastMediaMuted(false);
      }
      delete autoplayBlockedRef.current[item.id];
      setTempMutedId((cur) => (cur === item.id ? null : cur));
      setPausedMap((prev) => ({ ...prev, [item.id]: false }));
      playFeedBgmForItem(item, idx, { forceReload: true, forceUnmute: true });
      return;
    }
    if (activeBgmItemIdRef.current === item.id && a && !a.paused) {
      if (isCurrentlyMuted) {
        // 正在静音播放时点击 BGM 按钮：立刻取消静音并继续播放，而不是暂停
        setMuted(false);
        setLastMediaMuted(false);
        delete autoplayBlockedRef.current[item.id];
        setTempMutedId((cur) => (cur === item.id ? null : cur));
        a.muted = false;
        a.volume = volume > 0 ? volume : 0.7;
        applyAudioNormalize(a, volumeNormalize);
        void a.play().catch(() => {});
        return;
      }
      a.pause();
      setPausedMap((prev) => ({ ...prev, [item.id]: true }));
    } else {
      if (muted) {
        setMuted(false);
        setLastMediaMuted(false);
      }
      delete autoplayBlockedRef.current[item.id];
      setTempMutedId((cur) => (cur === item.id ? null : cur));
      setPausedMap((prev) => ({ ...prev, [item.id]: false }));
      playFeedBgmForItem(item, idx, { forceUnmute: true });
    }
  }, [bgmState.failed, bgmState.itemId, miniArticle?.id, muted, playFeedBgmForItem, stopMiniBgmImmediate, tempMutedId, volume, volumeNormalize]);

  const togglePlay = useCallback((id: string) => {
    const el = videoRefs.current[id];
    if (!el) return;
    if (el.paused) {
      stopFeedBgmImmediate();
      stopMiniBgmImmediate(false);
      void el.play().catch(() => {});
      setPausedMap((prev) => ({ ...prev, [id]: false }));
    } else {
      el.pause();
      setPausedMap((prev) => ({ ...prev, [id]: true }));
    }
  }, [stopFeedBgmImmediate, stopMiniBgmImmediate]);

  // 长按不松手 → 临时 2× 倍速播放；滑动 >12px 自动取消避免与上下滑冲突
  const clearLongPress = useCallback((id?: string) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (longPressActiveRef.current) {
      const targetId = id || longPressActiveRef.current;
      const el = videoRefs.current[targetId];
      if (el) el.playbackRate = playbackSpeed;
      longPressActiveRef.current = null;
      setSpeed2xId(null);
      suppressClickRef.current = true;
    }
    pointerStartRef.current = null;
  }, [playbackSpeed]);

  const onStagePointerDown = useCallback((id: string, e: React.PointerEvent) => {
    if (moreItem || drawerItem || shareItem) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    suppressClickRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      const el = videoRefs.current[id];
      if (el) {
        if (el.paused) {
          void el.play().catch(() => {});
          setPausedMap((prev) => ({ ...prev, [id]: false }));
        }
        el.playbackRate = 2;
      }
      longPressActiveRef.current = id;
      setSpeed2xId(id);
      if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(14);
    }, 300);
  }, [moreItem, drawerItem, shareItem]);

  const onStagePointerMove = useCallback((e: React.PointerEvent) => {
    const start = pointerStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) {
      clearLongPress();
    }
  }, [clearLongPress]);

  // 真实接口：点赞
  const handleToggleLike = useCallback(async (item: VideoFeedItem) => {
    if (!item.clientId) {
      showToast("该作品暂不支持点赞");
      return;
    }
    const prev = Boolean(likedMap[item.id]);
    const next = !prev;
    setLikedMap((p) => ({ ...p, [item.id]: next }));
    setLikeDeltaMap((p) => ({ ...p, [item.id]: (p[item.id] || 0) + (next ? 1 : -1) }));
    try {
      const res = await cloudRequest("/api/v1/library-state", {
        action: "like",
        id: item.clientId,
        value: next,
      }, "POST");
      if (res === null) {
        setLikedMap((p) => ({ ...p, [item.id]: prev }));
        setLikeDeltaMap((p) => ({ ...p, [item.id]: (p[item.id] || 0) - (next ? 1 : -1) }));
        showToast("请先登录后再点赞");
      }
    } catch (err) {
      setLikedMap((p) => ({ ...p, [item.id]: prev }));
      setLikeDeltaMap((p) => ({ ...p, [item.id]: (p[item.id] || 0) - (next ? 1 : -1) }));
      showToast(err instanceof Error ? err.message : "点赞失败");
    }
  }, [likedMap, showToast]);

  // 真实接口：收藏
  const handleToggleSave = useCallback(async (item: VideoFeedItem) => {
    const prev = Boolean(savedMap[item.id]);
    const next = !prev;
    setSavedMap((p) => ({ ...p, [item.id]: next }));
    setSaveDeltaMap((p) => ({ ...p, [item.id]: (p[item.id] || 0) + (next ? 1 : -1) }));
    try {
      const res = next
        ? await cloudRequest("/api/v1/me/bookmarks", { post_id: item.id }, "POST")
        : await cloudRequest(`/api/v1/me/bookmarks?post_id=${encodeURIComponent(item.id)}`, undefined, "DELETE");
      if (res === null) {
        setSavedMap((p) => ({ ...p, [item.id]: prev }));
        setSaveDeltaMap((p) => ({ ...p, [item.id]: (p[item.id] || 0) - (next ? 1 : -1) }));
        showToast("请先登录后再收藏");
        return;
      }
      showToast(next ? "已收藏" : "已取消收藏");
    } catch (err) {
      setSavedMap((p) => ({ ...p, [item.id]: prev }));
      setSaveDeltaMap((p) => ({ ...p, [item.id]: (p[item.id] || 0) - (next ? 1 : -1) }));
      showToast(err instanceof Error ? err.message : "收藏失败");
    }
  }, [savedMap, showToast]);

  // 真实接口：关注作者（防连点 + 兼容解包 + 全流同作者同步）
  const handleToggleFollow = useCallback(async (item: VideoFeedItem, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const aid = item.authorId;
    if (!aid) return;
    if (viewerId && viewerId === aid) return;
    if (followBusyRef.current[aid]) return;
    followBusyRef.current[aid] = true;
    const prev = Boolean(followMap[aid]);
    setFollowMap((p) => ({ ...p, [aid]: !prev }));
    try {
      const res = await cloudRequest("/api/v1/creator-follows", { creatorId: aid, source: "video_feed" }, "POST") as { following?: boolean; data?: { following?: boolean } } | null;
      if (res === null) {
        setFollowMap((p) => ({ ...p, [aid]: prev }));
        showToast("请先登录后再关注");
        return;
      }
      const confirmed = Boolean(res?.data?.following ?? res?.following);
      setFollowMap((p) => ({ ...p, [aid]: confirmed }));
      if (confirmed) {
        setJustFollowedMap((p) => ({ ...p, [aid]: true }));
        scheduleAdhocTimer(() => {
          setJustFollowedMap((p) => {
            if (!p[aid]) return p;
            const next = { ...p };
            delete next[aid];
            return next;
          });
        }, 1000);
      }
      showToast(confirmed ? `已关注 ${item.authorName}` : "已取消关注");
    } catch (err) {
      setFollowMap((p) => ({ ...p, [aid]: prev }));
      showToast(err instanceof Error ? err.message : "操作失败");
    } finally {
      scheduleAdhocTimer(() => {
        delete followBusyRef.current[aid];
      }, 360);
    }
  }, [followMap, scheduleAdhocTimer, showToast, viewerId]);

  const openDrawer = useCallback(async (item: VideoFeedItem) => {
    if (drawerCloseTimerRef.current !== null) {
      window.clearTimeout(drawerCloseTimerRef.current);
      drawerCloseTimerRef.current = null;
    }
    setDrawerClosing(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDrawerItem(item);
    setReplyTarget(null);
    setOpenCommentMenuId(null);
    setConfirmDeleteId(null);
    setComments([]);
    setCommentsLoading(true);
    try {
      const res = await publicRequest<{
        items?: CommentRow[];
        comments?: CommentRow[];
      }>(`/api/v1/posts/${encodeURIComponent(item.id)}/comments`);
      setComments(res?.items || res?.comments || []);
    } catch {
      setComments([]);
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  // 分享链接携带 ?comment=<id> 时自动打开评论抽屉并定位高亮
  useEffect(() => {
    if (!targetCommentId || autoOpenedCommentRef.current || items.length === 0) return;
    const matched = startId
      ? items.find((it) => it.id === startId || String(it.clientId ?? "") === startId) || items[0]
      : items[0];
    if (!matched) return;
    autoOpenedCommentRef.current = true;
    void openDrawer(matched);
  }, [targetCommentId, startId, items, openDrawer]);

  useEffect(() => {
    if (!targetCommentId || commentLocatedRef.current || !drawerItem || commentsLoading) return;
    commentLocatedRef.current = true;
    const found = comments.find((c) => c.id === targetCommentId);
    if (!found) {
      if (comments.length > 0) showToast("该评论已删除");
      return;
    }
    if (found.parent_id) {
      setExpandedReplyIds((p) => ({ ...p, [found.parent_id as string]: true }));
    }
    setHighlightedCommentId(found.id);
    scheduleAdhocTimer(() => {
      const el = document.getElementById(`vf-comment-${found.id}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    scheduleAdhocTimer(() => {
      setHighlightedCommentId((cur) => (cur === found.id ? null : cur));
    }, 1800);
  }, [targetCommentId, drawerItem, commentsLoading, comments, scheduleAdhocTimer, showToast]);

  const buildCommentLink = useCallback((item: VideoFeedItem, commentId: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://heika.cloud";
    return `${origin}/videos?start=${encodeURIComponent(item.clientId ?? item.id)}&comment=${encodeURIComponent(commentId)}`;
  }, []);

  const copyCommentText = useCallback(async (comment: CommentRow) => {
    setOpenCommentMenuId(null);
    try {
      await navigator.clipboard.writeText(comment.body);
      showToast("评论已复制");
    } catch {
      showToast("无法访问剪贴板");
    }
  }, [showToast]);

  const copyCommentLink = useCallback(async (item: VideoFeedItem, comment: CommentRow) => {
    setOpenCommentMenuId(null);
    try {
      await navigator.clipboard.writeText(buildCommentLink(item, comment.id));
      showToast("评论链接已复制");
    } catch {
      showToast("无法访问剪贴板");
    }
  }, [buildCommentLink, showToast]);

  const openForwardCommentSheet = useCallback((item: VideoFeedItem, comment: CommentRow) => {
    setOpenCommentMenuId(null);
    setForwardComment({ item, comment });
    if (recentContacts.length === 0) {
      setContactsLoading(true);
      void cloudFetch("/api/v1/share?view=contacts", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          const list = Array.isArray(json?.data?.items) ? (json.data.items as ShareContact[]) : [];
          setRecentContacts(list.slice(0, 12));
        })
        .catch(() => setRecentContacts([]))
        .finally(() => setContactsLoading(false));
    }
  }, [recentContacts.length]);

  const quickSendCommentToContact = useCallback(async (contact: ShareContact) => {
    if (!forwardComment || quickSendingId) return;
    setQuickSendingId(contact.id);
    const { item, comment } = forwardComment;
    const commentUrl = buildCommentLink(item, comment.id);
    const commentAuthor = comment.author?.nickname || comment.profiles?.nickname || "黑卡成员";
    const commentSnippet = (comment.body || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const thumbUrl = item.posterUrl || item.images?.[0] || null;
    try {
      const res = await cloudFetch("/api/v1/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          resourceType: "comment",
          resourceId: comment.id,
          note: "",
          share: {
            commentId: comment.id,
            commentSnippet,
            commentAuthor,
            thumbUrl,
            url: commentUrl,
          },
          targets: [{ peerId: contact.id }],
          idempotencyKey: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "发送失败");
      showToast(`已转发评论给 ${contact.nickname}`);
      setForwardComment(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "请先登录再私信转发");
    } finally {
      setQuickSendingId(null);
    }
  }, [forwardComment, quickSendingId, showToast, buildCommentLink]);

  const groupedComments = useMemo(() => {
    const byId = new Map<string, CommentRow>();
    for (const c of comments) byId.set(c.id, c);
    const roots: CommentRow[] = [];
    const repliesMap: Record<string, CommentRow[]> = {};
    for (const c of comments) {
      let pid: string | null = c.parent_id || null;
      if (pid && byId.has(pid)) {
        // 归并到一级主评论下，保证两层结构清晰
        const visited = new Set<string>([c.id]);
        while (pid && !visited.has(pid)) {
          visited.add(pid);
          const parentRow = byId.get(pid);
          const nextPid: string | null = parentRow?.parent_id || null;
          if (nextPid && byId.has(nextPid)) pid = nextPid;
          else break;
        }
        const rootId = pid;
        if (!repliesMap[rootId]) repliesMap[rootId] = [];
        repliesMap[rootId].push(c);
      } else {
        roots.push(c);
      }
    }
    return { roots, repliesMap };
  }, [comments]);

  const deleteComment = useCallback(async (comment: CommentRow) => {
    if (!drawerItem) return;
    setConfirmDeleteId(null);
    const prev = comments;
    setComments((list) => list.filter((c) => c.id !== comment.id));
    setCommentDeltaMap((p) => ({ ...p, [drawerItem.id]: (p[drawerItem.id] || 0) - 1 }));
    try {
      const res = await cloudRequest(`/api/v1/comments/${encodeURIComponent(comment.id)}`, undefined, "DELETE");
      if (res === null) throw new Error("请先登录");
      showToast("评论已删除");
    } catch (err) {
      setComments(prev);
      setCommentDeltaMap((p) => ({ ...p, [drawerItem.id]: (p[drawerItem.id] || 0) + 1 }));
      showToast(err instanceof Error ? err.message : "删除失败");
    }
  }, [comments, drawerItem, showToast]);

  const togglePinComment = useCallback(async (comment: CommentRow) => {
    if (!drawerItem) return;
    const nextPinned = !Boolean(comment.pinned);
    try {
      const res = await cloudRequest(`/api/v1/comments/${encodeURIComponent(comment.id)}`, { pinned: nextPinned }, "PATCH");
      if (res === null) {
        showToast("请先登录");
        return;
      }
      showToast(nextPinned ? "已设为作者置顶" : "已取消置顶");
      await openDrawer(drawerItem);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "置顶失败");
    }
  }, [drawerItem, openDrawer, showToast]);

  const toggleCommentLike = useCallback(async (comment: CommentRow) => {
    const wasLiked = Boolean(comment.liked);
    const nextLiked = !wasLiked;
    setComments((list) => list.map((c) => c.id === comment.id
      ? { ...c, liked: nextLiked, likeCount: Math.max(0, (c.likeCount || 0) + (nextLiked ? 1 : -1)) }
      : c));
    try {
      const res = nextLiked
        ? await cloudRequest(`/api/v1/comments/${encodeURIComponent(comment.id)}/reactions`, { kind: "like" }, "POST")
        : await cloudRequest(`/api/v1/comments/${encodeURIComponent(comment.id)}/reactions?kind=like`, undefined, "DELETE");
      if (res === null) {
        setComments((list) => list.map((c) => c.id === comment.id
          ? { ...c, liked: wasLiked, likeCount: Math.max(0, (c.likeCount || 0) - (nextLiked ? 1 : -1)) }
          : c));
        showToast("请先登录后再点赞评论");
      }
    } catch {
      setComments((list) => list.map((c) => c.id === comment.id
        ? { ...c, liked: wasLiked, likeCount: Math.max(0, (c.likeCount || 0) - (nextLiked ? 1 : -1)) }
        : c));
    }
  }, [showToast]);

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerItem || !commentInput.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      const payload: { body: string; parent_id?: string } = { body: commentInput.trim() };
      if (replyTarget?.id) payload.parent_id = replyTarget.id;
      const res = await cloudRequest(`/api/v1/posts/${encodeURIComponent(drawerItem.id)}/comments`, payload, "POST");
      if (res === null) {
        showToast("请先登录后再评论");
        return;
      }
      setCommentInput("");
      setReplyTarget(null);
      setCommentDeltaMap((p) => ({ ...p, [drawerItem.id]: (p[drawerItem.id] || 0) + 1 }));
      showToast("评论已发布");
      await openDrawer(drawerItem);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "请先登录后再评论");
    } finally {
      setCommentBusy(false);
    }
  };

  // 打开抖音式「更多」面板并拉取最近黑卡好友
  const openMoreSheet = useCallback((item: VideoFeedItem) => {
    setMoreItem(item);
    setContactsLoading(true);
    void cloudFetch("/api/v1/share?view=contacts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const list = Array.isArray(json?.data?.items) ? (json.data.items as ShareContact[]) : [];
        setRecentContacts(list.slice(0, 12));
      })
      .catch(() => setRecentContacts([]))
      .finally(() => setContactsLoading(false));
  }, []);

  const quickSendToContact = useCallback(async (contact: ShareContact) => {
    if (!moreItem || quickSendingId) return;
    setQuickSendingId(contact.id);
    try {
      const res = await cloudFetch("/api/v1/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          resourceType: "post",
          resourceId: moreItem.id,
          note: "",
          targets: [{ peerId: contact.id }],
          idempotencyKey: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "发送失败");
      showToast(`已发送给 ${contact.nickname}`);
      setMoreItem(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "请先登录再私信分享");
    } finally {
      setQuickSendingId(null);
    }
  }, [moreItem, quickSendingId, showToast]);

  const copyVideoLink = useCallback(async (item: VideoFeedItem) => {
    const shareUrl = typeof window !== "undefined"
      ? `${window.location.origin}/videos?start=${encodeURIComponent(item.clientId ?? item.id)}`
      : `https://heika.cloud/videos?start=${encodeURIComponent(item.clientId ?? item.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("视频链接已复制");
    } catch {
      showToast("无法访问剪贴板");
    }
    setMoreItem(null);
  }, [showToast]);

  const openMiniPlayer = useCallback((item: VideoFeedItem) => {
    setMoreItem(null);
    openMediaViewer({
      items: [{ url: item.videoUrl, type: "video", poster: item.posterUrl || undefined, title: item.title }],
      index: 0,
      group: "video-feed",
    });
  }, []);

  const replayFromTop = useCallback(() => {
    const el = scrollerRef.current;
    if (el) el.scrollTo({ top: 0, behavior: "smooth" });
    setActiveIndex(0);
  }, []);

  // 稳定分享 payload，防止无关重渲染引起 SharePanel 弹跳或重置联系人
  const sharePayload = useMemo(() => {
    if (!shareItem) return null;
    const shareUrl = typeof window !== "undefined"
      ? `${window.location.origin}/videos?start=${encodeURIComponent(shareItem.clientId ?? shareItem.id)}`
      : `https://heika.cloud/videos?start=${encodeURIComponent(shareItem.clientId ?? shareItem.id)}`;
    return {
      title: shareItem.title || "黑卡视频",
      blurb: (shareItem.body || "").slice(0, 80),
      tag: "视频",
      url: shareUrl,
      text: shareItem.title || "来看看这条黑卡视频",
      cover: shareItem.posterUrl || undefined,
      author: shareItem.authorName,
      source: "黑卡 HEIKA · 视频",
    };
  }, [shareItem]);

  const closeShare = useCallback(() => setShareItem(null), []);
  const drawerApps = drawerItem ? linkedAppsOf(drawerItem) : [];

  const cyclePlaybackSpeed = useCallback(() => {
    const idx = SPEED_OPTIONS.indexOf(playbackSpeed as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    chooseSpeed(next);
    showToast(`倍速 ${next}×`);
  }, [playbackSpeed, chooseSpeed, showToast]);

  const toggleMute = useCallback(() => {
    resumeAudioNormalizeContext();
    const curItem = items[activeIndex];
    const isCurrentlyTempMuted = Boolean(curItem && (tempMutedId === curItem.id || autoplayBlockedRef.current[curItem.id]));
    const nextMuted = isCurrentlyTempMuted ? false : !muted;
    const targetVol = !nextMuted && volume <= 0.05 ? 0.85 : volume;
    if (!nextMuted && volume <= 0.05) {
      setVolume(targetVol);
      try { window.localStorage.setItem("heika-video-vol", String(targetVol)); } catch { /* ignore */ }
    }
    if (curItem) {
      delete autoplayBlockedRef.current[curItem.id];
      setTempMutedId((cur) => (cur === curItem.id ? null : cur));
    }
    setMuted(nextMuted);
    setLastMediaMuted(nextMuted);
    // 必须在用户点击手势的同步调用栈内直接取消静音并触发 play()，否则浏览器仍会拦截声音
    const el = curItem ? videoRefs.current[curItem.id] : null;
    if (el && curItem?.itemKind !== "article") {
      el.muted = nextMuted;
      if (!nextMuted) {
        const epoch = audioEpochRef.current;
        el.volume = targetVol;
        applyAudioNormalize(el, volumeNormalize);
        void el.play().then(() => { if (epoch !== audioEpochRef.current) el.pause(); }).catch(() => {});
      }
    }
    const audioEl = curItem && curItem.itemKind === "article" && activeBgmItemIdRef.current === curItem.id ? feedBgmAudioRef.current : null;
    if (audioEl) {
      audioEl.muted = nextMuted;
      if (!nextMuted) {
        const epoch = audioEpochRef.current;
        audioEl.volume = targetVol;
        applyAudioNormalize(audioEl, volumeNormalize);
        void audioEl.play().then(() => { if (epoch !== audioEpochRef.current) audioEl.pause(); }).catch(() => {});
      }
    } else if (!nextMuted && curItem?.itemKind === "article" && curItem.bgmUrl && !pausedMap[curItem.id] && miniArticle?.id !== curItem.id) {
      playFeedBgmForItem(curItem, activeIndex, { forceUnmute: true });
    }
  }, [muted, tempMutedId, volume, volumeNormalize, items, activeIndex, pausedMap, miniArticle?.id, playFeedBgmForItem]);

  const handleVolumeChange = useCallback((nextVol: number) => {
    resumeAudioNormalizeContext();
    const clamped = Math.max(0, Math.min(1, nextVol));
    const curItem = items[activeIndex];
    if (curItem && clamped > 0) {
      delete autoplayBlockedRef.current[curItem.id];
      setTempMutedId((cur) => (cur === curItem.id ? null : cur));
    }
    setVolume(clamped);
    try { window.localStorage.setItem("heika-video-vol", String(clamped)); } catch { /* ignore */ }
    if (clamped === 0 && !muted) {
      setMuted(true);
      setLastMediaMuted(true);
    } else if (clamped > 0 && muted) {
      setMuted(false);
      setLastMediaMuted(false);
    }
    const el = curItem ? videoRefs.current[curItem.id] : null;
    if (el && curItem?.itemKind !== "article") {
      el.volume = clamped;
      el.muted = clamped === 0;
      if (clamped > 0) {
        const epoch = audioEpochRef.current;
        applyAudioNormalize(el, volumeNormalize);
        if (el.paused) void el.play().then(() => { if (epoch !== audioEpochRef.current) el.pause(); }).catch(() => {});
      }
    }
    const audioEl = curItem && curItem.itemKind === "article" && activeBgmItemIdRef.current === curItem.id ? feedBgmAudioRef.current : null;
    if (audioEl) {
      audioEl.volume = clamped;
      audioEl.muted = clamped === 0;
      if (clamped > 0) {
        const epoch = audioEpochRef.current;
        applyAudioNormalize(audioEl, volumeNormalize);
        if (audioEl.paused && curItem?.bgmUrl && !pausedMap[curItem.id]) {
          void audioEl.play().then(() => { if (epoch !== audioEpochRef.current) audioEl.pause(); }).catch(() => {});
        }
      }
    }
  }, [items, activeIndex, muted, volumeNormalize, pausedMap]);

  const toggleVolumeNormalize = useCallback(() => {
    resumeAudioNormalizeContext();
    setVolumeNormalize((prev) => {
      const next = !prev;
      saveVolumeNormalizePref(next);
      const curItem = items[activeIndex];
      if (curItem) {
        applyAudioNormalize(videoRefs.current[curItem.id] || null, next);
        if (activeBgmItemIdRef.current === curItem.id) {
          applyAudioNormalize(feedBgmAudioRef.current || null, next);
        }
      }
      showToast(next ? "已开启音量自动均衡" : "已关闭音量自动均衡");
      return next;
    });
  }, [items, activeIndex, showToast]);

  useEffect(() => {
    return registerBackLayer(() => {
      if (forwardComment) {
        setForwardComment(null);
        return true;
      }
      if (moreItem) {
        setMoreItem(null);
        return true;
      }
      if (shareItem) {
        setShareItem(null);
        return true;
      }
      if (streamPrefsOpen) {
        setStreamPrefsOpen(false);
        return true;
      }
      if (drawerItem) {
        closeDrawer();
        return true;
      }
      if (fullscreenArticle) {
        setFullscreenArticle(null);
        return true;
      }
      if (isFullscreen) {
        void toggleFullscreen();
        return true;
      }
      return false;
    });
  }, [forwardComment, moreItem, shareItem, streamPrefsOpen, drawerItem, closeDrawer, fullscreenArticle, isFullscreen, toggleFullscreen]);

  // 桌面端键盘快捷键：↑/↓ 或 J/K 切视频，空格暂停/播放，M 静音，F 全屏，C 评论侧栏，Esc 关闭
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (document.querySelector(".hiv-root:not(.is-pip)")) return;
        if (forwardComment) setForwardComment(null);
        else if (moreItem) setMoreItem(null);
        else if (shareItem) setShareItem(null);
        else if (fullscreenArticle) setFullscreenArticle(null);
        else if (drawerItem) closeDrawer();
        else if (cleanMode) setCleanMode(false);
        return;
      }
      if (fullscreenArticle) return;
      const curItem = items[activeIndex];
      if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key === " ") {
        if (!curItem) return;
        e.preventDefault();
        togglePlay(curItem.id);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMute();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === "c" || e.key === "C") {
        if (!curItem) return;
        e.preventDefault();
        if (drawerItem && drawerItem.id === curItem.id && !drawerClosing) {
          closeDrawer();
        } else {
          void openDrawer(curItem);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items, activeIndex, scrollToIndex, togglePlay, toggleMute, toggleFullscreen, drawerItem, drawerClosing, closeDrawer, openDrawer, forwardComment, moreItem, shareItem, fullscreenArticle, cleanMode]);

  const activeItem = items[activeIndex];
  const isActiveArticle = activeItem?.itemKind === "article";
  // 音量键在视频与图文页均常驻（图文支持背景音乐与提前切换全局静音偏好，同时避免顶栏控件跳变）
  const showAudioControl = true;
  const isActiveEffectivelyMuted = muted || Boolean(activeItem && tempMutedId === activeItem.id);
  const resolvedPortalTarget = isFullscreen && rootRef.current ? rootRef.current : portalTarget;

  const activeArticleHref = activeItem
    ? `/p/${encodeURIComponent(String(activeItem.clientId ?? activeItem.id))}?view=article`
    : "/?tab=discover";

  return (
    <div
      ref={rootRef}
      className={`vf-root${handledByVt ? "" : " vf-enter"}${isFullscreen ? " is-fullscreen" : ""}${isFullscreen && !fsControlsVisible ? " is-fs-hud-hidden" : ""}${cleanMode ? " is-clean" : ""}${speed2xId ? " is-holding-2x" : ""}${drawerItem ? " has-desktop-drawer" : ""}${drawerItem && !drawerClosing ? " has-comment-drawer" : ""}${fullscreenArticle ? " has-article-reader" : ""}${miniArticle && !fullscreenArticle && !(drawerItem && !drawerClosing) ? " has-mini-article" : ""}`}
      role="application"
      aria-label="黑卡视频模式"
    >
      {/* 顶栏悬浮导航：← | [文章详情 | 视频] | 静音（「全屏」已收进「更多」） */}
      {!cleanMode && (
      <header className="vf-topbar">
        <button
          type="button"
          className="vf-glass-circle"
          aria-label="返回上一页"
          onClick={(e) => {
            e.stopPropagation();
            if (isFullscreen) {
              void toggleFullscreen();
            } else {
              handleBack();
            }
          }}
        >
          <ArrowLeft size={18} />
        </button>
        {!isFullscreen && (
          <div className="vf-topbar-pill" role="navigation" aria-label="内容模式切换">
            <Link href={activeArticleHref} className="vf-topbar-tab" onClick={(e) => { e.stopPropagation(); emitDesktopNavEvent(); }}>
              文章详情
            </Link>
            <button
              type="button"
              className="vf-topbar-tab is-active"
              onClick={(e) => {
                e.stopPropagation();
                setDraftMode(streamPrefs.mode);
                setDraftRatio(streamPrefs.videoRatio);
                setDraftPacePredict(Boolean(streamPrefs.pacePredict));
                setStreamPrefsOpen(true);
              }}
            >
              <SlidersHorizontal size={12} style={{ marginRight: 4, verticalAlign: "-1px" }} aria-hidden="true" />
              {streamPrefs.mode === "mixed" ? `混刷 ${streamPrefs.videoRatio}:${100 - streamPrefs.videoRatio}` : streamPrefs.mode === "article" ? "图文" : "视频"}
            </button>
          </div>
        )}
        <div className="vf-topbar-right">
          <div className="vf-desktop-controls" onClick={(e) => e.stopPropagation()}>
            {!isActiveArticle && (
              <button
                type="button"
                className="vf-desktop-chip"
                title="切换倍速"
                onClick={cyclePlaybackSpeed}
              >
                {playbackSpeed}×
              </button>
            )}
            {!isActiveArticle && (
              <button
                type="button"
                className="vf-glass-circle"
                aria-label={isFullscreen ? "退出全屏 (F)" : "全屏 (F)"}
                title={isFullscreen ? "退出全屏 (F)" : "全屏 (F)"}
                onClick={() => void toggleFullscreen()}
              >
                {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            )}
            {showAudioControl && (
              <div className={`vf-desktop-vol-wrap${volDragging ? " is-adjusting" : ""}`}>
                <div className="vf-desktop-vol-slider">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isActiveEffectivelyMuted ? 0 : volume}
                    aria-label="音量"
                    style={{ "--vf-vol-pct": `${Math.round((isActiveEffectivelyMuted ? 0 : volume) * 100)}%` } as CSSProperties}
                    onPointerDown={() => setVolDragging(true)}
                    onPointerUp={() => setVolDragging(false)}
                    onPointerCancel={() => setVolDragging(false)}
                    onBlur={() => setVolDragging(false)}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  />
                </div>
                <button
                  type="button"
                  className="vf-desktop-vol-btn"
                  aria-label={isActiveEffectivelyMuted ? "取消静音" : "静音"}
                  title={isActiveEffectivelyMuted ? "取消静音 (M)" : "静音 (M)"}
                  onClick={toggleMute}
                >
                  {isActiveEffectivelyMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
              </div>
            )}
          </div>
          {showAudioControl && (
            <button
              type="button"
              className="vf-glass-circle vf-mobile-vol-btn"
              aria-label={isActiveEffectivelyMuted ? "取消静音" : "静音"}
              title={isActiveEffectivelyMuted ? "取消静音 (M)" : "静音 (M)"}
              onClick={(e) => {
                e.stopPropagation();
                toggleMute();
              }}
            >
              {isActiveEffectivelyMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          )}
        </div>
      </header>
      )}

      {/* 桌面端右侧上下切视频控制浮标 */}
      {!cleanMode && !loading && items.length > 1 && (
        <div className="vf-desktop-nav" aria-label="切换视频">
          <button
            type="button"
            className="vf-glass-circle"
            aria-label="上一个视频 (↑)"
            title="上一个视频 (↑ / K)"
            disabled={activeIndex <= 0}
            onClick={() => scrollToIndex(activeIndex - 1)}
          >
            <ChevronUp size={20} />
          </button>
          <span className="vf-desktop-counter">
            {Math.min(activeIndex + 1, items.length)}/{items.length}
          </span>
          <button
            type="button"
            className="vf-glass-circle"
            aria-label="下一个视频 (↓)"
            title="下一个视频 (↓ / J)"
            disabled={activeIndex >= items.length}
            onClick={() => scrollToIndex(activeIndex + 1)}
          >
            <ChevronDown size={20} />
          </button>
        </div>
      )}

      {cleanMode && (
        <button
          type="button"
          className="vf-clean-exit"
          onClick={() => setCleanMode(false)}
        >
          退出清屏
        </button>
      )}

      {zoom > ZOOM_SNAP && (
        <button
          type="button"
          className="vf-zoom-reset"
          onClick={() => {
            zoomRef.current = 1;
            panRef.current = { x: 0, y: 0 };
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          {zoom.toFixed(1)}× · 复位
        </button>
      )}

      {speed2xId && (
        <div className="vf-speed-pill" role="status" aria-live="polite">
          2× 倍速播放中
        </div>
      )}

      {loading ? (
        <div className="vf-empty hk-shimmer">正在加载视频流…</div>
      ) : items.length === 0 ? (
        <div className="vf-empty">
          <p>暂无已发布的视频作品</p>
          <Link href="/?tab=discover" className="soft-button" onClick={() => emitDesktopNavEvent()}>返回发现</Link>
        </div>
      ) : (
        <div
          ref={scrollerRef}
          className={`vf-scroller${zoom > ZOOM_LOCK || articleZoomed ? " is-zoomed" : ""}`}
          onScroll={handleScroll}
        >
          {items.map((item, idx) => {
            if (Math.abs(idx - activeIndex) > 2) {
              return (
                <section key={item.id} className="vf-slide" aria-label={item.title || "视频"}>
                  <div aria-hidden="true" />
                </section>
              );
            }
            const shouldMountVideo = Math.abs(idx - activeIndex) <= 1;
            const isPaused = Boolean(pausedMap[item.id]);
            const liked = Boolean(likedMap[item.id]);
            const saved = Boolean(savedMap[item.id]);
            const isSelf = Boolean(viewerId && viewerId === item.authorId);
            const following = Boolean(item.authorId && followMap[item.authorId]);
            const firstLink = extractFirstLink(item.body);
            const bodyExpanded = Boolean(expandedBodyMap[item.id]);
            const hasLongBody = Boolean(item.body && item.body.trim() !== (item.title || "").trim());
            const articleHref = `/p/${encodeURIComponent(String(item.clientId ?? item.id))}?view=article`;
            const likeShown = Math.max(0, item.likeCount + (likeDeltaMap[item.id] || 0));
            const saveShown = Math.max(0, item.bookmarkCount + (saveDeltaMap[item.id] || 0));
            const commentShown = Math.max(0, item.commentCount + (commentDeltaMap[item.id] || 0));
            const primaryApp = linkedAppsOf(item)[0] || null;
            const relTime = formatRelativeTime(item.createdAt);

            const articleSlides = item.itemKind === "article" ? getArticleMediaSlides(item) : [];
            const isImmersiveArticle = item.itemKind === "article" && articleSlides.length > 0 && countCleanBodyChars(item.body) <= 70;

            return (
              <section key={item.id} className={`vf-slide${idx === activeIndex ? " is-active" : ""}${idx === activeIndex && (zoom > ZOOM_LOCK || articleZoomed) ? " has-zoomed-media" : ""}`} aria-label={item.title || "视频"}>
                {item.posterUrl && (
                  <img src={item.posterUrl} alt="" className="vf-ambient" aria-hidden="true" loading="lazy" decoding="async" />
                )}

                {/* 剧场容器：桌面端将舞台/图文卡片与右侧操作栏锚定为整体，移动端 display: contents 零影响 */}
                <div className={`vf-theater${item.itemKind === "article" ? " is-article" : " is-video"}${isImmersiveArticle ? " is-immersive" : ""}`}>
                {/* 底层舞台：短图文(<=70字)走沉浸居中模式，长图文维持上下分体/双栏杂志卡，视频维持剧场舞台 */}
                {item.itemKind === "article" ? (() => {
                  const mediaSlides = articleSlides;
                  const imgIdx = Math.min(Math.max(0, articleImgIdxMap[item.id] || 0), Math.max(0, mediaSlides.length - 1));
                  const viewerItems = toMediaViewerItems(mediaSlides, item);
                  const paragraphs = articleParagraphs(item.body);
                  const shortBody = plainArticleExcerpt(item.body, 120);
                  const scrollToSlide = (next: number) => {
                    const clamped = Math.max(0, Math.min(mediaSlides.length - 1, next));
                    const box = articleCarouselRefs.current[item.id];
                    if (box) box.scrollTo({ left: clamped * box.clientWidth, behavior: "smooth" });
                    setArticleImgIdxMap((prev) => ({ ...prev, [item.id]: clamped }));
                  };
                  const handleArticleDoubleTap = (e: React.MouseEvent) => {
                    e.stopPropagation();
                    const target = e.target as HTMLElement | null;
                    if (target?.closest("a, button, audio, input, label, .heika-lp, .vf-zoom-slide, .vf-article-bgm")) return;
                    const now = Date.now();
                    const prev = articleTapRef.current;
                    if (prev && prev.id === item.id && now - prev.time < 320) {
                      articleTapRef.current = null;
                      if (articleEnterRef.current?.id === item.id) articleEnterRef.current.interacted = true;
                      setHeartPulseKey({ id: item.id, seq: now });
                      if (!likedMap[item.id]) void handleToggleLike(item);
                      return;
                    }
                    articleTapRef.current = { id: item.id, time: now };
                  };
                  const renderArticleBgmPill = (className: "vf-article-bgm" | "vf-reader-pill-btn is-bgm") => {
                    if (!item.bgmUrl) return null;
                    const isActiveBgm = bgmState.itemId === item.id;
                    const curDur = isActiveBgm && bgmState.duration > 0 ? bgmState.duration : (item.bgmDurationSec || 0);
                    const curBufPct = isActiveBgm ? bgmState.bufferedPct : 0;
                    const curLoading = isActiveBgm && bgmState.loading;
                    const curFailed = isActiveBgm && bgmState.failed;
                    const curPlaying = isActiveBgm && bgmState.playing;
                    const curScrubbing = isActiveBgm && bgmState.scrubbing;
                    const curReadySeq = isActiveBgm ? bgmState.readyFlashSeq : 0;
                    const curTimeShown = isActiveBgm ? (curScrubbing ? bgmState.scrubTime : bgmState.currentTime) : 0;
                    const playedPct = curDur > 0 ? Math.max(0, Math.min(100, (curTimeShown / curDur) * 100)) : 0;
                    return (
                      <button
                        type="button"
                        className={`${className}${curPlaying ? " is-playing" : ""}${curFailed ? " is-failed" : ""}${curScrubbing ? " is-scrubbing" : ""}`}
                        aria-label={curFailed ? "背景音乐加载失败，点击重试" : curPlaying ? "暂停背景音乐（左右拖动调整进度）" : "播放背景音乐（左右拖动调整进度）"}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (e.button !== 0 && e.pointerType === "mouse") return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          bgmScrubDragRef.current = {
                            itemId: item.id,
                            pointerId: e.pointerId,
                            startX: e.clientX,
                            moved: false,
                            rectLeft: rect.left,
                            rectWidth: Math.max(1, rect.width),
                            targetTime: curTimeShown,
                            duration: curDur,
                          };
                          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                        }}
                        onPointerMove={(e) => {
                          const drag = bgmScrubDragRef.current;
                          if (!drag || drag.itemId !== item.id || drag.pointerId !== e.pointerId) return;
                          e.stopPropagation();
                          if (!drag.moved && Math.abs(e.clientX - drag.startX) < 6) return;
                          const liveEl = activeBgmItemIdRef.current === item.id ? feedBgmAudioRef.current : null;
                          const dur = liveEl && Number.isFinite(liveEl.duration) && liveEl.duration > 0 ? liveEl.duration : drag.duration;
                          if (dur <= 0) return;
                          e.preventDefault();
                          drag.moved = true;
                          drag.duration = dur;
                          const ratio = Math.max(0, Math.min(1, (e.clientX - drag.rectLeft) / drag.rectWidth));
                          const targetTime = ratio * dur;
                          drag.targetTime = targetTime;
                          setBgmState((prev) => (prev.itemId === item.id ? { ...prev, scrubbing: true, scrubTime: targetTime, duration: dur } : prev));
                        }}
                        onPointerUp={(e) => {
                          const drag = bgmScrubDragRef.current;
                          if (!drag || drag.itemId !== item.id || drag.pointerId !== e.pointerId) return;
                          e.stopPropagation();
                          try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
                          bgmScrubDragRef.current = null;
                          if (drag.moved) {
                            e.preventDefault();
                            bgmSuppressClickRef.current = true;
                            window.setTimeout(() => { bgmSuppressClickRef.current = false; }, 0);
                            const liveEl = activeBgmItemIdRef.current === item.id ? feedBgmAudioRef.current : null;
                            if (liveEl && Number.isFinite(drag.targetTime)) {
                              try { liveEl.currentTime = drag.targetTime; } catch { /* ignore */ }
                            }
                            setBgmState((prev) => (prev.itemId === item.id ? { ...prev, scrubbing: false, currentTime: drag.targetTime, scrubTime: drag.targetTime } : prev));
                          }
                        }}
                        onPointerCancel={(e) => {
                          const drag = bgmScrubDragRef.current;
                          if (!drag || drag.itemId !== item.id || drag.pointerId !== e.pointerId) return;
                          e.stopPropagation();
                          try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
                          bgmScrubDragRef.current = null;
                          setBgmState((prev) => (prev.itemId === item.id ? { ...prev, scrubbing: false } : prev));
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (bgmSuppressClickRef.current) return;
                          toggleArticleBgm(item, idx);
                        }}
                      >
                        <i className="vf-article-bgm-clip" aria-hidden="true">
                          {curReadySeq > 0 && <b key={curReadySeq} className="vf-article-bgm-shimmer" />}
                          <b className="vf-article-bgm-progress">
                            <b className="vf-article-bgm-buf" style={{ width: `${curBufPct}%` }} />
                            <b className="vf-article-bgm-fill" style={{ width: `${playedPct}%` }} />
                          </b>
                        </i>
                        {curScrubbing && curDur > 0 && (
                          <em className="vf-article-bgm-tooltip" style={{ fontStyle: "normal" }}>
                            {formatBgmClock(curTimeShown)} / {formatBgmClock(curDur)}
                          </em>
                        )}
                        <i className="vf-article-bgm-note" aria-hidden="true">
                          <Music size={className.includes("reader") ? 13 : 11} />
                        </i>
                        <span className="vf-article-bgm-title">{item.bgmTitle || (className.includes("reader") ? "BGM" : "背景音乐")}</span>
                        {curFailed ? (
                          <em className="vf-article-bgm-pct is-error">重试</em>
                        ) : curLoading ? (
                          <em className="vf-article-bgm-pct">{curBufPct > 0 ? `${curBufPct}%` : "…"}</em>
                        ) : null}
                      </button>
                    );
                  };
                  const renderCarouselSlide = (slide: VideoFeedMediaItem, i: number, isImmersive: boolean) => {
                    const isLive = slide.kind === "live_photo" && Boolean(slide.motionUrl);
                    const slideActive = idx === activeIndex && i === imgIdx && !fullscreenArticle && !drawerItem;
                    const slideZoomed = idx === activeIndex && i === imgIdx && articleZoomed;
                    if (isLive && slide.motionUrl) {
                      return (
                        <div
                          key={`${item.id}-lp-${i}`}
                          className={`vf-article-slide-lp${isImmersive ? " is-immersive" : ""}${slideZoomed ? " is-zoomed" : ""}`}
                        >
                          <LivePhotoViewer
                            variant="inline"
                            showBottomActions={false}
                            active={slideActive}
                            autoLoopWithDwell={{
                              active: slideActive && !isPaused,
                              dwellMs: 2000,
                            }}
                            posterUrl={slide.url}
                            motionUrl={slide.motionUrl}
                            alt={`${item.title} ${i + 1}`}
                            width={slide.width ?? null}
                            height={slide.height ?? null}
                            hasAudio={slide.motionHasAudio}
                            durationMs={slide.motionDurationMs ?? null}
                            onZoomActiveChange={idx === activeIndex && i === imgIdx ? setArticleZoomed : undefined}
                            onOpenFullscreen={() => {
                              openMediaViewer({
                                items: viewerItems,
                                index: i,
                                group: `vf-article-${item.id}`,
                              });
                            }}
                            onSwipeHorizontal={mediaSlides.length > 1
                              ? (dir) => scrollToSlide(imgIdx + (dir === "next" ? 1 : -1))
                              : undefined}
                          />
                        </div>
                      );
                    }
                    return (
                      <ZoomableSlideImage
                        key={`${item.id}-img-${i}`}
                        src={slide.url}
                        alt={`${item.title} ${i + 1}`}
                        ariaLabel={isImmersive
                          ? `查看大图（第 ${i + 1} 张，共 ${mediaSlides.length} 张）`
                          : `进入全屏阅读（第 ${i + 1} 张，共 ${mediaSlides.length} 张）`}
                        className={`vf-article-slide-btn${isImmersive ? " is-immersive" : ""}`}
                        imgClassName={`vf-article-img${isImmersive ? " is-immersive" : ""}`}
                        loading={idx === activeIndex && i === 0 ? "eager" : "lazy"}
                        fetchPriority={idx === activeIndex && i === 0 ? "high" : undefined}
                        resetKey={`${activeIndex}:${imgIdx}`}
                        onZoomActiveChange={idx === activeIndex && i === imgIdx ? setArticleZoomed : undefined}
                        onTap={() => {
                          if (isImmersive) {
                            openMediaViewer({
                              items: viewerItems,
                              index: i,
                              group: `vf-article-${item.id}`,
                            });
                          } else {
                            setFullscreenArticle(item);
                          }
                        }}
                      />
                    );
                  };
                  const showPaceBar = Boolean(streamPrefs.pacePredict) && Boolean(endPromptMap[item.id]) && (!liked || !saved);

                  if (isImmersiveArticle) {
                    const isCurrentZoomed = idx === activeIndex && articleZoomed;
                    return (
                      <div className={`vf-article-stage is-immersive${isCurrentZoomed ? " has-zoomed-media" : ""}`} onClick={handleArticleDoubleTap}>
                        {heartPulseKey?.id === item.id && (
                          <span key={heartPulseKey.seq} className="vf-dbl-heart" aria-hidden="true">
                            <Heart size={64} fill="currentColor" strokeWidth={0} />
                          </span>
                        )}

                        <div className={`vf-immersive-center${isCurrentZoomed ? " has-zoomed-media" : ""}`}>
                          <div className={`vf-immersive-media-frame${isCurrentZoomed ? " is-zoomed has-zoomed-media" : ""}`}>
                            <div
                              ref={(el) => { articleCarouselRefs.current[item.id] = el; }}
                              className={`vf-article-carousel is-immersive${isCurrentZoomed ? " is-zoomed" : ""}`}
                              style={isCurrentZoomed && imgIdx > 0 ? { transform: `translateX(-${imgIdx * 100}%)` } : undefined}
                              onScroll={(e) => {
                                if (articleZoomedRef.current) return;
                                const box = e.currentTarget;
                                if (!box.clientWidth) return;
                                const nextIdx = Math.round(box.scrollLeft / box.clientWidth);
                                if (nextIdx !== (articleImgIdxMap[item.id] || 0)) {
                                  setArticleImgIdxMap((prev) => ({ ...prev, [item.id]: nextIdx }));
                                  setArticleZoomed(false);
                                }
                              }}
                            >
                              {mediaSlides.map((slide, i) => renderCarouselSlide(slide, i, true))}
                            </div>
                            {mediaSlides.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  className="vf-article-arrow is-prev"
                                  aria-label="上一张图片"
                                  disabled={imgIdx <= 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    scrollToSlide(imgIdx - 1);
                                  }}
                                >
                                  <ChevronLeft size={18} />
                                </button>
                                <button
                                  type="button"
                                  className="vf-article-arrow is-next"
                                  aria-label="下一张图片"
                                  disabled={imgIdx >= mediaSlides.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    scrollToSlide(imgIdx + 1);
                                  }}
                                >
                                  <ChevronRight size={18} />
                                </button>
                                <span className={`vf-article-counter${isCurrentZoomed ? " is-hidden" : ""}`} aria-hidden="true">
                                  {imgIdx + 1} / {mediaSlides.length}
                                </span>
                              </>
                            )}
                          </div>

                          {mediaSlides.length > 1 && (
                            <div className="vf-immersive-pagination" aria-label="图片分页" onClick={(e) => e.stopPropagation()}>
                              {mediaSlides.map((_s, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  className={i === imgIdx ? "is-active" : ""}
                                  aria-label={`切换到第 ${i + 1} 张`}
                                  onClick={() => scrollToSlide(i)}
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="vf-immersive-scrim" aria-hidden="true" />

                        <div className="vf-immersive-meta" onClick={handleArticleDoubleTap}>
                          <div className="vf-article-meta-line">
                            <span className="vf-author-group">
                              <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                                @{item.authorName}
                              </Link>
                              {relTime && (
                                <time className="vf-pub-time" dateTime={item.createdAt} suppressHydrationWarning>
                                  · {relTime}
                                </time>
                              )}
                            </span>
                            <span className="vf-article-badge">
                              <BookOpen size={11} aria-hidden="true" /> 图文
                            </span>
                            {renderArticleBgmPill("vf-article-bgm")}
                          </div>
                          {item.title && <h2 className="vf-immersive-title">{item.title}</h2>}
                          {shortBody && <p className="vf-immersive-body">{shortBody}</p>}
                          <div className="vf-immersive-foot">
                            {(item.topics || []).length > 0 && (
                              <div className="vf-topics vf-immersive-topics">
                                {(item.topics || []).slice(0, 2).map((t) => (
                                  <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                                ))}
                              </div>
                            )}
                            <button
                              type="button"
                              className="vf-immersive-expand-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFullscreenArticle(item);
                              }}
                            >
                              展开
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  const isCurrentZoomed = idx === activeIndex && articleZoomed;
                  return (
                    <div className={`vf-article-stage${mediaSlides.length ? "" : " is-text-only"}${isCurrentZoomed ? " has-zoomed-media" : ""}`} onClick={handleArticleDoubleTap}>
                      {heartPulseKey?.id === item.id && (
                        <span key={heartPulseKey.seq} className="vf-dbl-heart" aria-hidden="true">
                          <Heart size={64} fill="currentColor" strokeWidth={0} />
                        </span>
                      )}
                      {mediaSlides.length > 0 && (
                        <div className={`vf-article-gallery-wrap${isCurrentZoomed ? " has-zoomed-media" : ""}`}>
                          <div
                            ref={(el) => { articleCarouselRefs.current[item.id] = el; }}
                            className={`vf-article-carousel${isCurrentZoomed ? " is-zoomed" : ""}`}
                            style={isCurrentZoomed && imgIdx > 0 ? { transform: `translateX(-${imgIdx * 100}%)` } : undefined}
                            onScroll={(e) => {
                              if (articleZoomedRef.current) return;
                              const box = e.currentTarget;
                              if (!box.clientWidth) return;
                              const nextIdx = Math.round(box.scrollLeft / box.clientWidth);
                              if (nextIdx !== (articleImgIdxMap[item.id] || 0)) {
                                setArticleImgIdxMap((prev) => ({ ...prev, [item.id]: nextIdx }));
                                setArticleZoomed(false);
                              }
                            }}
                          >
                            {mediaSlides.map((slide, i) => renderCarouselSlide(slide, i, false))}
                          </div>
                          {mediaSlides.length > 1 && (
                            <>
                              <button
                                type="button"
                                className="vf-article-arrow is-prev"
                                aria-label="上一张图片"
                                disabled={imgIdx <= 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  scrollToSlide(imgIdx - 1);
                                }}
                              >
                                <ChevronLeft size={18} />
                              </button>
                              <button
                                type="button"
                                className="vf-article-arrow is-next"
                                aria-label="下一张图片"
                                disabled={imgIdx >= mediaSlides.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  scrollToSlide(imgIdx + 1);
                                }}
                              >
                                <ChevronRight size={18} />
                              </button>
                              <span className={`vf-article-counter${isCurrentZoomed ? " is-hidden" : ""}`} aria-hidden="true">
                                {imgIdx + 1} / {mediaSlides.length}
                              </span>
                              <div className="vf-article-dots" onClick={(e) => e.stopPropagation()}>
                                {mediaSlides.map((_u, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    className={i === imgIdx ? "is-active" : ""}
                                    aria-label={`切换到第 ${i + 1} 张`}
                                    onClick={() => scrollToSlide(i)}
                                  />
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      <div className="vf-article-lower" onClick={handleArticleDoubleTap}>
                        <div className="vf-article-head">
                          <div className="vf-article-meta-line">
                            <span className="vf-author-group">
                              <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                                @{item.authorName}
                              </Link>
                              {relTime && (
                                <time className="vf-pub-time" dateTime={item.createdAt} suppressHydrationWarning>
                                  · {relTime}
                                </time>
                              )}
                            </span>
                            <span className="vf-article-badge">
                              <BookOpen size={11} aria-hidden="true" /> 图文
                            </span>
                            {item.category && (
                              <span className="vf-tag-chip">{item.category}</span>
                            )}
                            {renderArticleBgmPill("vf-article-bgm")}
                          </div>
                          <h2 className="vf-article-title">{item.title}</h2>
                        </div>

                        <div className="vf-article-scroll-wrap">
                          <div
                            ref={getArticleScrollRef(item.id)}
                            className="vf-article-scroll"
                            onScroll={(e) => {
                              const hasMore = updateArticleScrollFade(e.currentTarget);
                              if (hasMore === false && idx === activeIndex && streamPrefs.pacePredict) {
                                if (articleEnterRef.current?.id === item.id && !articleEnterRef.current.hitBottomAt) {
                                  articleEnterRef.current.hitBottomAt = Date.now();
                                }
                                if (!liked && !saved) scheduleEndPrompt(item.id);
                              }
                            }}
                            onTouchStart={(e) => {
                              const el = e.currentTarget;
                              articleTouchYRef.current = e.touches[0]?.clientY ?? null;
                              el.dataset.edgeTop = el.scrollTop <= 6 ? "1" : "0";
                              el.dataset.edgeBot = el.scrollTop + el.clientHeight >= el.scrollHeight - 6 ? "1" : "0";
                            }}
                            onTouchMove={(e) => {
                              const el = e.currentTarget;
                              const startY = articleTouchYRef.current;
                              const curY = e.touches[0]?.clientY;
                              if (startY === null || curY === undefined) return;
                              const dy = curY - startY;
                              const scrollable = el.scrollHeight > el.clientHeight + 6;
                              if (!scrollable) return;
                              const startedAtTop = el.dataset.edgeTop === "1";
                              const startedAtBot = el.dataset.edgeBot === "1";
                              if ((dy < 0 && !startedAtBot) || (dy > 0 && !startedAtTop)) {
                                e.stopPropagation();
                              }
                            }}
                            onTouchEnd={(e) => {
                              articleTouchYRef.current = null;
                              delete e.currentTarget.dataset.edgeTop;
                              delete e.currentTarget.dataset.edgeBot;
                            }}
                            onWheel={(e) => {
                              const el = e.currentTarget;
                              if (el.scrollHeight <= el.clientHeight + 6) return;
                              const atTop = el.scrollTop <= 6;
                              const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 6;
                              if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) {
                                e.stopPropagation();
                              }
                            }}
                          >
                            {paragraphs.length > 0 ? paragraphs.map((para, pIdx) => (
                              <p key={pIdx} className="vf-article-para">{para}</p>
                            )) : (
                              <p className="vf-article-para">{plainArticleExcerpt(item.body, 400) || "点击下方查看完整图文内容"}</p>
                            )}

                            {(item.topics || []).length > 0 && (
                              <div className="vf-topics vf-article-topics">
                                {(item.topics || []).slice(0, 2).map((t) => (
                                  <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                                ))}
                              </div>
                            )}

                            {(item.seriesId && item.seriesTitle) || primaryApp || firstLink ? (
                              <div className="vf-article-extras">
                                {item.seriesId && item.seriesTitle && (
                                  <Link href={`/series/${encodeURIComponent(item.seriesId)}`} className="vf-series-pill">
                                    <Layers size={12} />
                                    <span>合集 · {item.seriesTitle}</span>
                                  </Link>
                                )}

                                {primaryApp ? (
                                  <Link href={`/apps/${encodeURIComponent(primaryApp.slug)}`} className="vf-attach-bar">
                                    {primaryApp.iconUrl && (
                                      <img src={primaryApp.iconUrl} alt="" className="vf-attach-icon" loading="lazy" decoding="async" />
                                    )}
                                    <span>应用 · {primaryApp.name}</span>
                                    <ChevronRight size={14} />
                                  </Link>
                                ) : firstLink ? (
                                  <Link href={`/link-warning?url=${encodeURIComponent(firstLink)}`} className="vf-attach-bar">
                                    <ExternalLink size={13} />
                                    <span>打开附带链接</span>
                                    <ChevronRight size={14} />
                                  </Link>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        <div className="vf-article-foot">
                          <Link href={articleHref} className="vf-article-read-btn" onClick={() => emitDesktopNavEvent()}>
                            <span>阅读全文</span>
                            <ExternalLink size={13} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="vf-article-action-btn"
                            aria-label="全屏阅读"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFullscreenArticle(item);
                            }}
                          >
                            <Maximize2 size={13} aria-hidden="true" />
                            <span>全屏</span>
                          </button>
                          <button
                            type="button"
                            className="vf-article-action-btn"
                            aria-label="收起为小窗继续阅读"
                            onClick={(e) => {
                              e.stopPropagation();
                              dockArticleMiniWindow(item);
                            }}
                          >
                            <PictureInPicture2 size={13} aria-hidden="true" />
                            <span>小窗</span>
                          </button>
                        </div>

                        {showPaceBar && (
                          <div className="vf-pace-bar" role="status" aria-live="polite">
                            <span className="vf-pace-label">
                              {predictedPace === "slow" ? "慢慢看 · 觉得不错？" : predictedPace === "fast" ? "快刷模式" : "已读完 · 留个反馈？"}
                            </span>
                            <div className="vf-pace-actions">
                              {!liked && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (articleEnterRef.current?.id === item.id) articleEnterRef.current.interacted = true;
                                    void handleToggleLike(item);
                                  }}
                                >
                                  <Heart size={12} /> 点赞
                                </button>
                              )}
                              {!saved && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (articleEnterRef.current?.id === item.id) articleEnterRef.current.interacted = true;
                                    void handleToggleSave(item);
                                  }}
                                >
                                  <Bookmark size={12} /> 收藏
                                </button>
                              )}
                              {idx < items.length - 1 && (
                                <button
                                  type="button"
                                  className="is-next"
                                  onClick={() => scrollToIndex(idx + 1)}
                                >
                                  下一条 ↓
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })() : (
                <div className="vf-theater-frame">
                <div
                  ref={idx === activeIndex ? activeVideoStageElRef : undefined}
                  className={`vf-stage${idx === activeIndex && zoom > ZOOM_LOCK ? " is-zoomed" : ""}${idx === activeIndex && isVideoPinching ? " is-pinching" : ""}`}
                  style={idx === activeIndex && (zoom > 1.01 || pan.x !== 0 || pan.y !== 0)
                    ? {
                        transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                        transformOrigin: "center center",
                        transition: isVideoPinching ? "none" : "transform 180ms ease",
                      }
                    : undefined}
                  onPointerDown={(e) => { if (zoom <= ZOOM_LOCK) onStagePointerDown(item.id, e); }}
                  onPointerMove={onStagePointerMove}
                  onPointerUp={() => clearLongPress(item.id)}
                  onPointerCancel={() => clearLongPress(item.id)}
                  onPointerLeave={() => clearLongPress(item.id)}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    if (isFullscreen) {
                      setFsControlsVisible((v) => !v);
                      return;
                    }
                    const now = Date.now();
                    const prevTap = lastTapRef.current;
                    if (prevTap && prevTap.id === item.id && now - prevTap.time < 340) {
                      if (singleTapTimerRef.current !== null) {
                        window.clearTimeout(singleTapTimerRef.current);
                        singleTapTimerRef.current = null;
                      }
                      lastTapRef.current = { id: item.id, time: now };
                      setHeartPulseKey({ id: item.id, seq: now });
                      if (!likedMap[item.id]) void handleToggleLike(item);
                      return;
                    }
                    lastTapRef.current = { id: item.id, time: now };
                    if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
                    singleTapTimerRef.current = window.setTimeout(() => {
                      singleTapTimerRef.current = null;
                      togglePlay(item.id);
                    }, 230);
                  }}
                >
                  {shouldMountVideo ? (
                    <>
                      {item.posterUrl && (
                        <img
                          src={item.posterUrl}
                          alt=""
                          className="vf-video vf-poster-under"
                          aria-hidden="true"
                          loading={idx === activeIndex ? "eager" : "lazy"}
                          fetchPriority={idx === activeIndex ? "high" : undefined}
                          decoding="async"
                        />
                      )}
                      <HlsVideoPlayer
                        item={item}
                        active={idx === activeIndex}
                        paused={Boolean(pausedMap[item.id])}
                        preloadMode={
                          idx === activeIndex
                            ? "auto"
                            : idx === activeIndex + 1
                              ? (allowNextPreload ? "metadata" : "none")
                              : "metadata"
                        }
                        muted={muted || tempMutedId === item.id}
                        loop={!autoplayNext}
                        fitMode={fitMode}
                        normalizeAudio={volumeNormalize}
                        getSavedPosition={getSavedPosition}
                        onResumeToast={(sec) => showToast(`已恢复至 ${fmtTime(sec)}`)}
                        onAutoplayBlocked={() => {
                          autoplayBlockedRef.current[item.id] = true;
                          setTempMutedId(item.id);
                        }}
                        registerRef={(el) => { videoRefs.current[item.id] = el; }}
                        onEnded={() => {
                          if (autoplayNext && idx === activeIndex) {
                            const el = scrollerRef.current;
                            if (el && el.clientHeight) {
                              el.scrollTo({ top: (idx + 1) * el.clientHeight, behavior: "smooth" });
                            }
                          }
                        }}
                      />
                      <VideoLoadOverlay
                        videoMapRef={videoRefs}
                        itemId={item.id}
                        active={idx === activeIndex}
                        sourceKey={item.hlsUrl || item.videoUrl}
                      />
                    </>
                  ) : item.posterUrl ? (
                    <img src={item.posterUrl} alt={item.title} className="vf-video" loading="lazy" decoding="async" />
                  ) : null}

                  {heartPulseKey?.id === item.id && (
                    <span key={heartPulseKey.seq} className="vf-dbl-heart" aria-hidden="true">
                      <Heart size={64} fill="currentColor" strokeWidth={0} />
                    </span>
                  )}

                  {isPaused && (
                    <span className="vf-pause-indicator" aria-hidden="true">
                      <Play size={34} fill="currentColor" />
                    </span>
                  )}
                </div>

                <div className="vf-meta">
                  <div className="vf-meta-row">
                    <span className="vf-author-group">
                      <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                        @{item.authorName}
                      </Link>
                      {relTime && (
                        <time className="vf-pub-time" dateTime={item.createdAt} suppressHydrationWarning>
                          · {relTime}
                        </time>
                      )}
                    </span>
                    {item.category && (
                      <span className="vf-tag-chip">{item.category}</span>
                    )}
                    {(item.topics || []).slice(0, 2).map((t) => (
                      <Link key={t} href={`/topic/${encodeURIComponent(t)}`} className="vf-topic-chip">#{t}</Link>
                    ))}
                  </div>
                  <div className="vf-title-row">
                    <strong>{item.title}</strong>
                  </div>
                  {hasLongBody && (
                    <div className={`vf-body-preview${bodyExpanded ? " is-expanded" : ""}`}>
                      <p>{item.body}</p>
                    </div>
                  )}
                  <div className="vf-meta-footer">
                    <div className="vf-body-actions">
                      {hasLongBody && (
                        <button
                          type="button"
                          onClick={() => setExpandedBodyMap((p) => ({ ...p, [item.id]: !p[item.id] }))}
                        >
                          {bodyExpanded ? "收起" : "展开"}
                        </button>
                      )}
                      <Link href={articleHref}>详情 ↗</Link>
                    </div>

                    {item.seriesId && item.seriesTitle && (
                      <Link href={`/series/${encodeURIComponent(item.seriesId)}`} className="vf-series-pill">
                        <Layers size={12} />
                        <span>合集 · {item.seriesTitle}</span>
                      </Link>
                    )}

                    {primaryApp ? (
                      <Link href={`/apps/${encodeURIComponent(primaryApp.slug)}`} className="vf-attach-bar">
                        {primaryApp.iconUrl && (
                          <img src={primaryApp.iconUrl} alt="" className="vf-attach-icon" loading="lazy" decoding="async" />
                        )}
                        <span>应用 · {primaryApp.name}</span>
                        <ChevronRight size={14} />
                      </Link>
                    ) : firstLink ? (
                      <Link href={`/link-warning?url=${encodeURIComponent(firstLink)}`} className="vf-attach-bar">
                        <ExternalLink size={13} />
                        <span>打开附带链接</span>
                        <ChevronRight size={14} />
                      </Link>
                    ) : null}
                  </div>
                </div>

                {/* 独立进度条（内部监听 timeupdate，避免父组件高频重绘） */}
                <VideoProgressBar
                  videoMapRef={videoRefs}
                  itemId={item.id}
                  active={idx === activeIndex}
                  isPaused={isPaused}
                  onTogglePlay={() => togglePlay(item.id)}
                  onSavePosition={saveMemoryPosition}
                />
                </div>
                )}

                {/* 右侧竖排极简操作栏（桌面端锚定在视频/图文卡片外侧右侧，绝不遮挡画面） */}
                <aside className="vf-rail" aria-label={item.itemKind === "article" ? "图文操作" : "视频操作"}>
                  <div className="vf-avatar-slot">
                    <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-avatar-wrap" aria-label={item.authorName}>
                      {item.authorAvatar ? (
                        <img src={item.authorAvatar} alt={item.authorName} loading="lazy" decoding="async" />
                      ) : (
                        <span>{(item.authorName || "黑").slice(0, 1)}</span>
                      )}
                    </Link>
                    {!isSelf && item.authorId && (
                      <button
                        type="button"
                        className={`vf-follow-dot${following ? " is-following" : ""}${following && !justFollowedMap[item.authorId] ? " is-hidden" : ""}`}
                        aria-label={following ? "已关注" : `关注 ${item.authorName}`}
                        onClick={(e) => void handleToggleFollow(item, e)}
                      >
                        {following ? <Check size={11} strokeWidth={2.8} /> : <Plus size={12} strokeWidth={2.8} />}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`vf-rail-btn${liked ? " is-liked" : ""}`}
                    aria-label="点赞"
                    onClick={() => void handleToggleLike(item)}
                  >
                    <Heart size={22} fill={liked ? "currentColor" : "none"} />
                    <span>{fmtCount(likeShown)}</span>
                  </button>

                  <button type="button" className="vf-rail-btn" aria-label="评论" onClick={() => void openDrawer(item)}>
                    <MessageCircle size={22} />
                    <span>{fmtCount(commentShown)}</span>
                  </button>

                  <button
                    type="button"
                    className={`vf-rail-btn${saved ? " is-saved" : ""}`}
                    aria-label="收藏"
                    onClick={() => void handleToggleSave(item)}
                  >
                    <Bookmark size={21} fill={saved ? "currentColor" : "none"} />
                    <span>{fmtCount(saveShown)}</span>
                  </button>

                  <button type="button" className="vf-rail-btn" aria-label="更多" onClick={() => openMoreSheet(item)}>
                    <MoreHorizontal size={22} />
                    <span>更多</span>
                  </button>
                </aside>
                </div>
              </section>
            );
          })}

          {/* 末尾占位页：滑到最后一个内容后继续滑动 → 提示「当前已刷完」 */}
          {streamAd && (
            <section className="vf-slide vf-ad-slide" aria-label="推广内容">
              <div className="vf-ad-card">
                <span className="vf-ad-tag">推广</span>
                {streamAd.image && <img src={streamAd.image} alt="" className="vf-ad-cover" loading="lazy" decoding="async" />}
                <h3>{streamAd.title}</h3>
                {streamAd.body && <p>{streamAd.body}</p>}
                {streamAd.landingUrl && (
                  <button
                    type="button"
                    className="vf-article-read-btn"
                    onClick={() => {
                      if (streamAd.placementId && streamAd.creativeId) {
                        void trackAdEvent({ placementId: streamAd.placementId, creativeId: streamAd.creativeId, slot: "stream.feed", kind: "click", surface: "web" });
                        window.open(adClickUrl(streamAd.placementId, "web"), "_blank", "noopener,noreferrer");
                      } else {
                        window.open(streamAd.landingUrl!, "_blank", "noopener,noreferrer");
                      }
                    }}
                  >
                    了解详情 ↗
                  </button>
                )}
              </div>
            </section>
          )}
          <section className="vf-slide vf-end-slide" aria-label="当前已刷完">
            <div className="vf-end-card">
              <span className="vf-end-badge" aria-hidden="true">
                <Check size={22} strokeWidth={2.4} />
              </span>
              <h3>当前已刷完</h3>
              <p>已看完本轮 {items.length} 条{streamPrefs.mode === "video" ? "视频" : streamPrefs.mode === "article" ? "图文" : "内容"}</p>
              <div className="vf-end-actions">
                <button type="button" className="vf-end-btn is-primary" onClick={replayFromTop}>
                  <RotateCcw size={14} />
                  <span>从头再看</span>
                </button>
                <Link href="/?tab=discover" className="vf-end-btn" onClick={() => emitDesktopNavEvent()}>
                  返回发现
                </Link>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* 纯净评论抽屉：桌面端右侧 400px 侧栏滑出，移动端底部抽屉 */}
      {drawerItem && resolvedPortalTarget && createPortal(
        <div
          className={`vf-drawer-backdrop vf-comment-backdrop${drawerClosing ? " is-closing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label="评论"
          onClick={(e) => { if (e.target === e.currentTarget) closeDrawer(); }}
        >
          <div className="vf-drawer hk-jelly-expand">
            <header className="vf-drawer-head">
              <strong>评论 ({Math.max(comments.length, drawerItem.commentCount + (commentDeltaMap[drawerItem.id] || 0))})</strong>
              <button type="button" className="vf-drawer-close" aria-label="关闭" onClick={closeDrawer}>
                <X size={19} />
              </button>
            </header>

            <div className="vf-drawer-scroll">
              {drawerApps.length > 0 && (
                <div className="vf-resource-stack" aria-label="作者关联资源">
                  {drawerApps.map((app) => (
                    <Link
                      key={app.slug}
                      href={`/apps/${encodeURIComponent(app.slug)}`}
                      className="vf-resource-card"
                      onClick={closeDrawer}
                    >
                      <span className="vf-resource-icon">
                        {app.iconUrl ? <img src={app.iconUrl} alt="" loading="lazy" decoding="async" /> : app.name.slice(0, 1)}
                      </span>
                      <span className="vf-resource-info">
                        <small>{drawerItem.authorName} 发布资源</small>
                        <strong>{app.name}</strong>
                      </span>
                      <span className="vf-resource-cta">获取</span>
                    </Link>
                  ))}
                </div>
              )}

              {commentsLoading ? (
                <p className="vf-drawer-muted">加载评论中…</p>
              ) : comments.length === 0 ? (
                <p className="vf-drawer-muted">还没有评论，来抢个沙发</p>
              ) : (
                <ul className="vf-comment-list detail-comment-list">
                  {groupedComments.roots.map((c) => {
                    const name = c.author?.nickname || c.profiles?.nickname || "黑卡成员";
                    const avatar = c.author?.avatar_url || c.profiles?.avatar_url || null;
                    const commentAuthorId = c.author?.id || c.author_id || "";
                    const isPostAuthor = Boolean(viewerId && drawerItem && viewerId === drawerItem.authorId);
                    const canDelete = Boolean(viewerId && (viewerId === commentAuthorId || isPostAuthor));
                    const isPinned = Boolean(c.pinned);
                    const replies = groupedComments.repliesMap[c.id] || [];
                    const expanded = Boolean(expandedReplyIds[c.id]);
                    const visibleReplies = expanded ? replies : replies.slice(0, 2);
                    const hiddenCount = Math.max(0, replies.length - visibleReplies.length);

                    const renderCommentMenu = (row: CommentRow, isRoot: boolean, rowCanDelete: boolean) => (
                      <div className="vf-comment-more-wrap">
                        <button
                          type="button"
                          className="vf-comment-act"
                          aria-label="更多操作"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                            if (openCommentMenuId === row.id) {
                              setOpenCommentMenuId(null);
                              setCommentMenuAnchor(null);
                              return;
                            }
                            const rect = e.currentTarget.getBoundingClientRect();
                            const menuWidth = 160;
                            const estHeight = 190;
                            const vw = typeof window !== "undefined" ? window.innerWidth : 390;
                            const vh = typeof window !== "undefined" ? window.innerHeight : 844;
                            const openDown = rect.top < estHeight + 24 || (vh - rect.bottom >= estHeight + 16);
                            const top = openDown
                              ? Math.min(vh - estHeight - 12, rect.bottom + 6)
                              : Math.max(12, rect.top - estHeight - 6);
                            const left = Math.max(12, Math.min(vw - menuWidth - 12, rect.right - menuWidth));
                            setOpenCommentMenuId(row.id);
                            setCommentMenuAnchor({ row, isRoot, canDelete: rowCanDelete, top, left, openDown });
                          }}
                        >
                          <MoreHorizontal size={14} />
                        </button>
                      </div>
                    );

                    return (
                      <li
                        id={`vf-comment-${c.id}`}
                        key={c.id}
                        className={`vf-comment-item detail-comment-row${isPinned ? " is-pinned" : ""}${highlightedCommentId === c.id ? " is-highlighted" : ""}`}
                        onClick={() => { if (openCommentMenuId) setOpenCommentMenuId(null); }}
                      >
                        <span className="vf-comment-avatar" aria-hidden="true">
                          {avatar ? <img src={avatar} alt="" loading="lazy" decoding="async" /> : name.slice(0, 1)}
                        </span>
                        <div className="vf-comment-content">
                          <div className="vf-comment-meta">
                            <strong>{name}</strong>
                            {(c.isAuthor || (drawerItem?.authorId && commentAuthorId === drawerItem.authorId)) && <span className="vf-author-badge">作者</span>}
                            {isPinned && <span className="vf-pin-badge">作者置顶</span>}
                            {c.authorLiked && <span className="vf-author-liked-badge"><Heart size={10} fill="currentColor" />作者赞过</span>}
                            <span>{new Date(c.created_at).toLocaleDateString("zh-CN")}</span>
                          </div>
                          <p><CommentInlineText text={c.body} /></p>
                          <div className="vf-comment-foot">
                            <button
                              type="button"
                              className="vf-comment-act"
                              onClick={() => {
                                setReplyTarget({ id: c.id, name });
                                setCommentInput((cur) => cur.startsWith(`@${name} `) ? cur : `@${name} ${cur}`);
                              }}
                            >
                              回复
                            </button>
                            <button
                              type="button"
                              className={`vf-comment-act${c.liked ? " is-liked" : ""}`}
                              onClick={() => void toggleCommentLike(c)}
                            >
                              <Heart size={12} fill={c.liked ? "currentColor" : "none"} />
                              <span>{c.likeCount || 0}</span>
                            </button>
                            {renderCommentMenu(c, true, canDelete)}
                          </div>

                          {replies.length > 0 && (
                            <div className="vf-comment-replies">
                              {visibleReplies.map((r) => {
                                const rName = r.author?.nickname || r.profiles?.nickname || "黑卡成员";
                                const rAvatar = r.author?.avatar_url || r.profiles?.avatar_url || null;
                                const rAuthorId = r.author?.id || r.author_id || "";
                                const rCanDelete = Boolean(viewerId && (viewerId === rAuthorId || isPostAuthor));
                                return (
                                  <div
                                    id={`vf-comment-${r.id}`}
                                    key={r.id}
                                    className={`vf-comment-reply-row${highlightedCommentId === r.id ? " is-highlighted" : ""}`}
                                  >
                                    <span className="vf-comment-avatar is-sm" aria-hidden="true">
                                      {rAvatar ? <img src={rAvatar} alt="" loading="lazy" decoding="async" /> : rName.slice(0, 1)}
                                    </span>
                                    <div className="vf-comment-content">
                                      <div className="vf-comment-meta">
                                        <strong>{rName}</strong>
                                        {(r.isAuthor || (drawerItem?.authorId && rAuthorId === drawerItem.authorId)) && <span className="vf-author-badge">作者</span>}
                                        {r.authorLiked && <span className="vf-author-liked-badge"><Heart size={10} fill="currentColor" />作者赞过</span>}
                                        <span>{new Date(r.created_at).toLocaleDateString("zh-CN")}</span>
                                      </div>
                                      <p><CommentInlineText text={r.body} /></p>
                                      <div className="vf-comment-foot">
                                        <button
                                          type="button"
                                          className="vf-comment-act"
                                          onClick={() => {
                                            setReplyTarget({ id: c.id, name: rName });
                                            setCommentInput((cur) => cur.startsWith(`@${rName} `) ? cur : `@${rName} ${cur}`);
                                          }}
                                        >
                                          回复
                                        </button>
                                        <button
                                          type="button"
                                          className={`vf-comment-act${r.liked ? " is-liked" : ""}`}
                                          onClick={() => void toggleCommentLike(r)}
                                        >
                                          <Heart size={12} fill={r.liked ? "currentColor" : "none"} />
                                          <span>{r.likeCount || 0}</span>
                                        </button>
                                        {renderCommentMenu(r, false, rCanDelete)}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                              {hiddenCount > 0 ? (
                                <button
                                  type="button"
                                  className="vf-comment-expand-btn"
                                  onClick={() => setExpandedReplyIds((p) => ({ ...p, [c.id]: true }))}
                                >
                                  展开其余 {hiddenCount} 条回复
                                </button>
                              ) : replies.length > 2 ? (
                                <button
                                  type="button"
                                  className="vf-comment-expand-btn"
                                  onClick={() => setExpandedReplyIds((p) => ({ ...p, [c.id]: false }))}
                                >
                                  收起回复
                                </button>
                              ) : null}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {replyTarget && (
              <div className="vf-reply-bar">
                <span>回复 @{replyTarget.name}</span>
                <button type="button" onClick={() => setReplyTarget(null)}>取消</button>
              </div>
            )}

            <form className="vf-drawer-input" onSubmit={(e) => void submitComment(e)}>
              <CommentReferencePicker
                value={commentInput}
                onInsert={insertCommentToken}
                authenticated={Boolean(viewerId)}
                disabled={commentBusy}
                compact
                dark
              />
              <input
                ref={commentInputRef}
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="写下你的评论…"
                maxLength={500}
              />
              <button
                type="submit"
                className="vf-send-arrow"
                aria-label="发送评论"
                disabled={commentBusy || !commentInput.trim()}
              >
                <ArrowUp size={17} strokeWidth={2.4} />
              </button>
            </form>
          </div>
        </div>,
        resolvedPortalTarget,
      )}

      {/* 单条评论转发给好友面板 */}
      {forwardComment && resolvedPortalTarget && createPortal(
        <div
          className="vf-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="转发评论给好友"
          onClick={(e) => { if (e.target === e.currentTarget) setForwardComment(null); }}
        >
          <div className="vf-more-sheet hk-jelly-expand">
            <header className="vf-drawer-head">
              <strong>转发评论给好友</strong>
              <button type="button" className="vf-drawer-close" aria-label="关闭" onClick={() => setForwardComment(null)}>
                <X size={19} />
              </button>
            </header>

            <div className="vf-comment-quote-box">
              <small>{forwardComment.comment.author?.nickname || forwardComment.comment.profiles?.nickname || "黑卡成员"} 的评论</small>
              <p>{forwardComment.comment.body}</p>
            </div>

            <div className="vf-more-contacts">
              {contactsLoading ? (
                <span className="vf-drawer-muted">加载最近联系人…</span>
              ) : recentContacts.length === 0 ? (
                <span className="vf-drawer-muted">暂无最近联系人，可先复制评论或直达链接</span>
              ) : (
                recentContacts.map((contact) => (
                  <button
                    key={contact.id}
                    type="button"
                    className="vf-contact-chip"
                    disabled={quickSendingId === contact.id}
                    onClick={() => void quickSendCommentToContact(contact)}
                  >
                    <span className="vf-contact-avatar">
                      {contact.avatar_url ? <img src={contact.avatar_url} alt="" loading="lazy" decoding="async" /> : contact.nickname.slice(0, 1)}
                    </span>
                    <small>{contact.nickname}</small>
                  </button>
                ))
              )}
            </div>

            <div className="vf-more-actions">
              <button
                type="button"
                className="vf-more-action"
                onClick={() => {
                  void copyCommentText(forwardComment.comment);
                  setForwardComment(null);
                }}
              >
                <span><Copy size={20} /></span>
                <small>复制评论</small>
              </button>
              <button
                type="button"
                className="vf-more-action"
                onClick={() => {
                  void copyCommentLink(forwardComment.item, forwardComment.comment);
                  setForwardComment(null);
                }}
              >
                <span><ExternalLink size={20} /></span>
                <small>复制直达链接</small>
              </button>
            </div>
          </div>
        </div>,
        resolvedPortalTarget,
      )}

      {/* 抖音式「更多」面板：最近好友 + 分享 / 小窗 / 复制链接 / 查看详情 */}
      {moreItem && resolvedPortalTarget && createPortal(
        <div
          className="vf-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="分享与更多"
          onClick={(e) => { if (e.target === e.currentTarget) setMoreItem(null); }}
        >
          <div className="vf-more-sheet hk-jelly-expand">
            <header className="vf-drawer-head">
              <strong>分享给</strong>
              <button type="button" className="vf-drawer-close" aria-label="关闭" onClick={() => setMoreItem(null)}>
                <X size={19} />
              </button>
            </header>

            <div className="vf-more-contacts">
              {contactsLoading ? (
                <span className="vf-drawer-muted">加载最近联系人…</span>
              ) : recentContacts.length === 0 ? (
                <span className="vf-drawer-muted">点击下方「分享」发送给好友或导出海报</span>
              ) : (
                recentContacts.map((contact) => (
                  <button
                    key={contact.id}
                    type="button"
                    className="vf-contact-chip"
                    disabled={quickSendingId === contact.id}
                    onClick={() => void quickSendToContact(contact)}
                  >
                    <span className="vf-contact-avatar">
                      {contact.avatar_url ? <img src={contact.avatar_url} alt="" loading="lazy" decoding="async" /> : contact.nickname.slice(0, 1)}
                    </span>
                    <small>{contact.nickname}</small>
                  </button>
                ))
              )}
            </div>

            <div className="vf-more-actions">
              <button
                type="button"
                className="vf-more-action"
                onClick={() => {
                  const target = moreItem;
                  setMoreItem(null);
                  setShareItem(target);
                }}
              >
                <span><Share2 size={20} /></span>
                <small>分享</small>
              </button>
              <button type="button" className="vf-more-action" onClick={() => openMiniPlayer(moreItem)}>
                <span><PictureInPicture2 size={20} /></span>
                <small>小窗</small>
              </button>
              <button type="button" className="vf-more-action" onClick={() => void copyVideoLink(moreItem)}>
                <span><Copy size={20} /></span>
                <small>复制链接</small>
              </button>
              <Link
                href={`/p/${encodeURIComponent(String(moreItem.clientId ?? moreItem.id))}?view=article`}
                className="vf-more-action"
                onClick={() => setMoreItem(null)}
              >
                <span><ExternalLink size={20} /></span>
                <small>查看详情</small>
              </Link>
              <button
                type="button"
                className={`vf-more-action${isFullscreen ? " is-active" : ""}`}
                onClick={() => {
                  setMoreItem(null);
                  void toggleFullscreen();
                }}
              >
                <span>{isFullscreen ? <Minimize2 size={19} /> : <Maximize2 size={19} />}</span>
                <small>{isFullscreen ? "退出全屏" : "全屏"}</small>
              </button>
              <button
                type="button"
                className={`vf-more-action${cleanMode ? " is-active" : ""}`}
                onClick={() => { setCleanMode((v) => !v); setMoreItem(null); }}
              >
                <span><EyeOff size={19} /></span>
                <small>{cleanMode ? "退出清屏" : "清屏"}</small>
              </button>
              <button
                type="button"
                className={`vf-more-action${fitMode === "cover" ? " is-active" : ""}`}
                onClick={toggleFitMode}
              >
                <span><Layers size={19} /></span>
                <small>{fitMode === "cover" ? "铺满" : "完整"}</small>
              </button>
              <button
                type="button"
                className={`vf-more-action${autoplayNext ? " is-active" : ""}`}
                onClick={toggleAutoplayNext}
              >
                <span><Play size={19} /></span>
                <small>自动连播</small>
              </button>
            </div>
            <label className="vf-more-toggle-row">
              <span>音量自动均衡</span>
              <span className={`vf-switch${volumeNormalize ? " is-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={volumeNormalize}
                  aria-label="音量自动均衡"
                  onChange={toggleVolumeNormalize}
                />
                <i aria-hidden="true" />
              </span>
            </label>
            <div className="vf-more-speed-row">
              <span>倍速</span>
              <div className="vf-speed-chips">
                {SPEED_OPTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={playbackSpeed === s ? "is-on" : ""}
                    onClick={() => chooseSpeed(s)}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>,
        resolvedPortalTarget,
      )}

      {/* 评论「更多」悬浮菜单通过 Portal 脱离滚动容器渲染，彻底防裁切 */}
      {openCommentMenuId && commentMenuAnchor && drawerItem && resolvedPortalTarget && createPortal(
        <>
          <div
            className="vf-comment-menu-backdrop"
            onClick={(e) => {
              e.stopPropagation();
              setOpenCommentMenuId(null);
              setCommentMenuAnchor(null);
              setConfirmDeleteId(null);
            }}
          />
          <div
            className="vf-comment-menu"
            style={{ top: commentMenuAnchor.top, left: commentMenuAnchor.left }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setCommentMenuAnchor(null);
                void copyCommentText(commentMenuAnchor.row);
              }}
            >
              <Copy size={13} />
              <span>复制评论</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const row = commentMenuAnchor.row;
                setCommentMenuAnchor(null);
                openForwardCommentSheet(drawerItem, row);
              }}
            >
              <Share2 size={13} />
              <span>转发给好友</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const row = commentMenuAnchor.row;
                setCommentMenuAnchor(null);
                void copyCommentLink(drawerItem, row);
              }}
            >
              <ExternalLink size={13} />
              <span>复制评论链接</span>
            </button>
            {commentMenuAnchor.isRoot && Boolean(viewerId && viewerId === drawerItem.authorId) && (
              <button
                type="button"
                onClick={() => {
                  const row = commentMenuAnchor.row;
                  setOpenCommentMenuId(null);
                  setCommentMenuAnchor(null);
                  void togglePinComment(row);
                }}
              >
                <Pin size={13} />
                <span>{commentMenuAnchor.row.pinned ? "取消置顶" : "设为置顶"}</span>
              </button>
            )}
            {commentMenuAnchor.canDelete && (
              confirmDeleteId === commentMenuAnchor.row.id ? (
                <button
                  type="button"
                  className="is-danger"
                  onClick={() => {
                    const row = commentMenuAnchor.row;
                    setOpenCommentMenuId(null);
                    setCommentMenuAnchor(null);
                    setConfirmDeleteId(null);
                    void deleteComment(row);
                  }}
                >
                  <Trash2 size={13} />
                  <span>确认删除</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="is-danger"
                  onClick={() => setConfirmDeleteId(commentMenuAnchor.row.id)}
                >
                  <Trash2 size={13} />
                  <span>删除评论</span>
                </button>
              )
            )}
          </div>
        </>,
        resolvedPortalTarget,
      )}

      {/* 官方 SharePanel 通过 Portal 渲染至全屏容器或 document.body，彻底避免弹跳闪烁 */}
      {shareItem && sharePayload && resolvedPortalTarget && createPortal(
        <div className="vf-share-portal">
          <SharePanel
            open={true}
            target={{ type: "post", id: shareItem.id }}
            payload={sharePayload}
            onClose={closeShare}
            onNotice={showToast}
          />
        </div>,
        resolvedPortalTarget,
      )}

      {streamPrefsOpen && resolvedPortalTarget && createPortal(
        <div
          className="vf-drawer-backdrop vf-prefs-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="内容流偏好设置"
          onClick={(e) => { if (e.target === e.currentTarget) setStreamPrefsOpen(false); }}
        >
          <div className="vf-prefs-sheet">
            <div className="vf-prefs-grab" aria-hidden="true" />
            <header className="vf-prefs-head">
              <strong>刷内容偏好</strong>
              <button type="button" className="vf-prefs-close" aria-label="关闭" onClick={() => setStreamPrefsOpen(false)}><X size={15} /></button>
            </header>
            <div className="vf-prefs-seg" role="radiogroup" aria-label="浏览模式">
              {([
                ["mixed", "混刷"],
                ["video", "视频"],
                ["article", "图文"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={draftMode === key}
                  className={draftMode === key ? "is-active" : undefined}
                  onClick={() => setDraftMode(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {draftMode === "mixed" && (
              <div className="vf-prefs-ratio">
                <div className="vf-prefs-ratio-head">
                  <span>视频 <b>{draftRatio}%</b></span>
                  <span>图文 <b>{100 - draftRatio}%</b></span>
                </div>
                <input
                  type="range"
                  className="vf-prefs-slider"
                  min={10}
                  max={90}
                  step={10}
                  value={draftRatio}
                  style={{ "--vf-slider-pct": `${((draftRatio - 10) / 80) * 100}%` } as CSSProperties}
                  aria-label="视频和图文比例"
                  onChange={(e) => setDraftRatio(Number(e.target.value))}
                />
              </div>
            )}
            <label className="vf-prefs-switch-row">
              <span>文末互动提示{predictedPace === "slow" ? " · 慢看" : predictedPace === "fast" ? " · 快刷" : ""}</span>
              <span className={`vf-switch${draftPacePredict ? " is-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={draftPacePredict}
                  onChange={(e) => setDraftPacePredict(e.target.checked)}
                />
                <i aria-hidden="true" />
              </span>
            </label>
            <button
              type="button"
              className="vf-prefs-save"
              onClick={() => {
                const next = {
                  mode: draftMode,
                  videoRatio: draftMode === "mixed" ? draftRatio : draftMode === "video" ? 100 : 0,
                  pacePredict: draftPacePredict,
                };
                setStreamPrefs(next);
                saveStreamPrefs(next);
                setStreamPrefsOpen(false);
              }}
            >
              应用
            </button>
          </div>
        </div>,
        resolvedPortalTarget,
      )}

      {/* 单例全局图文 BGM 节点 + 持续存在的图文小窗音频节点（严格互斥，杜绝重叠） */}
      <audio
        ref={feedBgmAudioRef}
        loop
        preload="auto"
        style={{ display: "none" }}
      />
      <audio
        ref={miniBgmAudioRef}
        loop
        preload="none"
        style={{ display: "none" }}
        onPlay={(e) => {
          if (e.currentTarget.getAttribute("src")) setMiniBgmPlaying(true);
        }}
        onPause={() => setMiniBgmPlaying(false)}
      />

      {/* 图文全屏沉浸阅读覆盖层（隐藏右侧操作栏与顶栏杂项，支持图片点击放大） */}
      {fullscreenArticle && resolvedPortalTarget && (() => {
        const readerMediaSlides = getArticleMediaSlides(fullscreenArticle);
        const readerViewerItems = toMediaViewerItems(readerMediaSlides, fullscreenArticle);
        const readerParas = articleParagraphs(fullscreenArticle.body);
        const readerRelTime = formatRelativeTime(fullscreenArticle.createdAt);
        const readerApps = linkedAppsOf(fullscreenArticle);
        const readerLink = extractFirstLink(fullscreenArticle.body);
        const readerHref = `/p/${encodeURIComponent(String(fullscreenArticle.clientId ?? fullscreenArticle.id))}?view=article`;
        const readerLiked = Boolean(likedMap[fullscreenArticle.id]);
        const readerSaved = Boolean(savedMap[fullscreenArticle.id]);
        const readerPaused = Boolean(pausedMap[fullscreenArticle.id]);
        const readerLikeCount = Math.max(0, fullscreenArticle.likeCount + (likeDeltaMap[fullscreenArticle.id] || 0));
        const readerCommentCount = Math.max(0, fullscreenArticle.commentCount + (commentDeltaMap[fullscreenArticle.id] || 0));
        const readerSaveCount = Math.max(0, fullscreenArticle.bookmarkCount + (saveDeltaMap[fullscreenArticle.id] || 0));
        return createPortal(
          <div
            className="vf-reader-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={fullscreenArticle.title || "全屏阅读"}
            onClick={(e) => {
              if (e.target === e.currentTarget) setFullscreenArticle(null);
            }}
          >
            <header className="vf-reader-head">
              <div className="vf-reader-head-left">
                <BookOpen size={15} aria-hidden="true" />
                <span>图文阅读</span>
              </div>
              <div className="vf-reader-head-actions">
                {fullscreenArticle.bgmUrl && (() => {
                  const fsIdx = items.findIndex((it) => it.id === fullscreenArticle.id);
                  const isActiveBgm = bgmState.itemId === fullscreenArticle.id;
                  const curDur = isActiveBgm && bgmState.duration > 0 ? bgmState.duration : (fullscreenArticle.bgmDurationSec || 0);
                  const curBufPct = isActiveBgm ? bgmState.bufferedPct : 0;
                  const curLoading = isActiveBgm && bgmState.loading;
                  const curFailed = isActiveBgm && bgmState.failed;
                  const curPlaying = isActiveBgm && bgmState.playing;
                  const curScrubbing = isActiveBgm && bgmState.scrubbing;
                  const curReadySeq = isActiveBgm ? bgmState.readyFlashSeq : 0;
                  const curTimeShown = isActiveBgm ? (curScrubbing ? bgmState.scrubTime : bgmState.currentTime) : 0;
                  const playedPct = curDur > 0 ? Math.max(0, Math.min(100, (curTimeShown / curDur) * 100)) : 0;
                  return (
                    <button
                      type="button"
                      className={`vf-reader-pill-btn is-bgm${curPlaying ? " is-playing" : ""}${curFailed ? " is-failed" : ""}${curScrubbing ? " is-scrubbing" : ""}`}
                      aria-label={curFailed ? "背景音乐加载失败，点击重试" : readerPaused ? "播放背景音乐（左右拖动调整进度）" : "暂停背景音乐（左右拖动调整进度）"}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (e.button !== 0 && e.pointerType === "mouse") return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        bgmScrubDragRef.current = {
                          itemId: fullscreenArticle.id,
                          pointerId: e.pointerId,
                          startX: e.clientX,
                          moved: false,
                          rectLeft: rect.left,
                          rectWidth: Math.max(1, rect.width),
                          targetTime: curTimeShown,
                          duration: curDur,
                        };
                        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                      }}
                      onPointerMove={(e) => {
                        const drag = bgmScrubDragRef.current;
                        if (!drag || drag.itemId !== fullscreenArticle.id || drag.pointerId !== e.pointerId) return;
                        e.stopPropagation();
                        if (!drag.moved && Math.abs(e.clientX - drag.startX) < 6) return;
                        const liveEl = activeBgmItemIdRef.current === fullscreenArticle.id ? feedBgmAudioRef.current : null;
                        const dur = liveEl && Number.isFinite(liveEl.duration) && liveEl.duration > 0 ? liveEl.duration : drag.duration;
                        if (dur <= 0) return;
                        e.preventDefault();
                        drag.moved = true;
                        drag.duration = dur;
                        const ratio = Math.max(0, Math.min(1, (e.clientX - drag.rectLeft) / drag.rectWidth));
                        const targetTime = ratio * dur;
                        drag.targetTime = targetTime;
                        setBgmState((prev) => (prev.itemId === fullscreenArticle.id ? { ...prev, scrubbing: true, scrubTime: targetTime, duration: dur } : prev));
                      }}
                      onPointerUp={(e) => {
                        const drag = bgmScrubDragRef.current;
                        if (!drag || drag.itemId !== fullscreenArticle.id || drag.pointerId !== e.pointerId) return;
                        e.stopPropagation();
                        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
                        bgmScrubDragRef.current = null;
                        if (drag.moved) {
                          e.preventDefault();
                          bgmSuppressClickRef.current = true;
                          window.setTimeout(() => { bgmSuppressClickRef.current = false; }, 0);
                          const liveEl = activeBgmItemIdRef.current === fullscreenArticle.id ? feedBgmAudioRef.current : null;
                          if (liveEl && Number.isFinite(drag.targetTime)) {
                            try { liveEl.currentTime = drag.targetTime; } catch { /* ignore */ }
                          }
                          setBgmState((prev) => (prev.itemId === fullscreenArticle.id ? { ...prev, scrubbing: false, currentTime: drag.targetTime, scrubTime: drag.targetTime } : prev));
                        }
                      }}
                      onPointerCancel={(e) => {
                        const drag = bgmScrubDragRef.current;
                        if (!drag || drag.itemId !== fullscreenArticle.id || drag.pointerId !== e.pointerId) return;
                        e.stopPropagation();
                        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
                        bgmScrubDragRef.current = null;
                        setBgmState((prev) => (prev.itemId === fullscreenArticle.id ? { ...prev, scrubbing: false } : prev));
                      }}
                      onClick={() => {
                        if (bgmSuppressClickRef.current) return;
                        toggleArticleBgm(fullscreenArticle, fsIdx >= 0 ? fsIdx : activeIndex);
                      }}
                    >
                      <i className="vf-article-bgm-clip" aria-hidden="true">
                        {curReadySeq > 0 && <b key={curReadySeq} className="vf-article-bgm-shimmer" />}
                        <b className="vf-article-bgm-progress">
                          <b className="vf-article-bgm-buf" style={{ width: `${curBufPct}%` }} />
                          <b className="vf-article-bgm-fill" style={{ width: `${playedPct}%` }} />
                        </b>
                      </i>
                      {curScrubbing && curDur > 0 && (
                        <em className="vf-article-bgm-tooltip" style={{ fontStyle: "normal" }}>
                          {formatBgmClock(curTimeShown)} / {formatBgmClock(curDur)}
                        </em>
                      )}
                      <i className="vf-article-bgm-note" aria-hidden="true">
                        <Music size={13} />
                      </i>
                      <span className="vf-article-bgm-title">{fullscreenArticle.bgmTitle || "BGM"}</span>
                      {curFailed ? (
                        <em className="vf-article-bgm-pct is-error">重试</em>
                      ) : curLoading ? (
                        <em className="vf-article-bgm-pct">{curBufPct > 0 ? `${curBufPct}%` : "…"}</em>
                      ) : null}
                    </button>
                  );
                })()}
                <button
                  type="button"
                  className="vf-reader-pill-btn"
                  onClick={() => dockArticleMiniWindow(fullscreenArticle)}
                >
                  <PictureInPicture2 size={13} aria-hidden="true" />
                  <span>小窗</span>
                </button>
                <Link
                  href={readerHref}
                  className="vf-reader-icon-btn"
                  aria-label="打开完整详情页"
                  title="打开完整详情页"
                  onClick={() => {
                    setFullscreenArticle(null);
                    emitDesktopNavEvent();
                  }}
                >
                  <ExternalLink size={16} />
                </Link>
                <button
                  type="button"
                  className="vf-reader-icon-btn"
                  aria-label="关闭全屏阅读"
                  title="关闭 (ESC)"
                  onClick={() => setFullscreenArticle(null)}
                >
                  <X size={19} />
                </button>
              </div>
            </header>

            <div className="vf-reader-scroll">
              <article className="vf-reader-article">
                <div className="vf-reader-author-row">
                  <Link href={`/u/${encodeURIComponent(fullscreenArticle.authorId)}`} className="vf-reader-author-avatar">
                    {fullscreenArticle.authorAvatar ? (
                      <img src={fullscreenArticle.authorAvatar} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <span>{(fullscreenArticle.authorName || "黑").slice(0, 1)}</span>
                    )}
                  </Link>
                  <div className="vf-reader-author-meta">
                    <Link href={`/u/${encodeURIComponent(fullscreenArticle.authorId)}`} className="vf-reader-author-name">
                      @{fullscreenArticle.authorName}
                    </Link>
                    <span className="vf-reader-author-sub">
                      {readerRelTime && (
                        <time dateTime={fullscreenArticle.createdAt} suppressHydrationWarning>{readerRelTime}</time>
                      )}
                      {fullscreenArticle.category && <span>{readerRelTime ? ` · ${fullscreenArticle.category}` : fullscreenArticle.category}</span>}
                    </span>
                  </div>
                </div>

                <h1 className="vf-reader-title">{fullscreenArticle.title}</h1>

                {readerMediaSlides.length > 0 && (
                  <div className={`vf-reader-gallery${readerMediaSlides.length === 1 ? " is-single" : ""}`}>
                    {readerMediaSlides.map((slide, i) => (
                      <button
                        key={`${fullscreenArticle.id}-reader-img-${i}`}
                        type="button"
                        className="vf-reader-img-btn"
                        aria-label={`点击放大第 ${i + 1} ${slide.kind === "live_photo" && slide.motionUrl ? "张实况动图" : "张图片"}（共 ${readerMediaSlides.length} 张）`}
                        onClick={() => {
                          openMediaViewer({
                            items: readerViewerItems,
                            index: i,
                            group: `vf-reader-${fullscreenArticle.id}`,
                          });
                        }}
                      >
                        <img src={slide.url} alt={`${fullscreenArticle.title} ${i + 1}`} loading="lazy" decoding="async" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="vf-reader-prose">
                  {readerParas.length > 0 ? (
                    readerParas.map((para, idx) => <p key={idx}>{para}</p>)
                  ) : (
                    <p className="vf-reader-muted">暂无正文内容</p>
                  )}
                </div>

                {(fullscreenArticle.topics || []).length > 0 && (
                  <div className="vf-reader-topics">
                    {(fullscreenArticle.topics || []).map((t) => (
                      <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                    ))}
                  </div>
                )}

                {((fullscreenArticle.seriesId && fullscreenArticle.seriesTitle) || readerApps.length > 0 || readerLink) && (
                  <div className="vf-reader-extras">
                    {fullscreenArticle.seriesId && fullscreenArticle.seriesTitle && (
                      <Link href={`/series/${encodeURIComponent(fullscreenArticle.seriesId)}`} className="vf-reader-extra-chip">
                        <Layers size={13} />
                        <span>合集 · {fullscreenArticle.seriesTitle}</span>
                      </Link>
                    )}
                    {readerApps.map((app) => (
                      <Link key={app.slug} href={`/apps/${encodeURIComponent(app.slug)}`} className="vf-reader-extra-chip">
                        {app.iconUrl && <img src={app.iconUrl} alt="" className="vf-attach-icon" loading="lazy" decoding="async" />}
                        <span>应用 · {app.name}</span>
                        <ChevronRight size={13} />
                      </Link>
                    ))}
                    {!readerApps.length && readerLink && (
                      <Link href={`/link-warning?url=${encodeURIComponent(readerLink)}`} className="vf-reader-extra-chip">
                        <ExternalLink size={13} />
                        <span>打开附带链接</span>
                        <ChevronRight size={13} />
                      </Link>
                    )}
                  </div>
                )}

                <div className="vf-reader-footer-bar">
                  <button
                    type="button"
                    className={`vf-reader-stat-btn${readerLiked ? " is-liked" : ""}`}
                    onClick={() => void handleToggleLike(fullscreenArticle)}
                  >
                    <Heart size={16} fill={readerLiked ? "currentColor" : "none"} />
                    <span>{fmtCount(readerLikeCount)}</span>
                  </button>
                  <button
                    type="button"
                    className="vf-reader-stat-btn"
                    onClick={() => {
                      const target = fullscreenArticle;
                      setFullscreenArticle(null);
                      void openDrawer(target);
                    }}
                  >
                    <MessageCircle size={16} />
                    <span>{fmtCount(readerCommentCount)}</span>
                  </button>
                  <button
                    type="button"
                    className={`vf-reader-stat-btn${readerSaved ? " is-saved" : ""}`}
                    onClick={() => void handleToggleSave(fullscreenArticle)}
                  >
                    <Bookmark size={16} fill={readerSaved ? "currentColor" : "none"} />
                    <span>{fmtCount(readerSaveCount)}</span>
                  </button>
                  <Link
                    href={readerHref}
                    className="vf-reader-full-link"
                    onClick={() => {
                      setFullscreenArticle(null);
                      emitDesktopNavEvent();
                    }}
                  >
                    <span>完整详情</span>
                    <ExternalLink size={13} />
                  </Link>
                </div>
              </article>
            </div>
          </div>,
          resolvedPortalTarget,
        );
      })()}

      {/* 浮动右下角「继续阅读」图文小窗 */}
      {miniArticle && !fullscreenArticle && !(drawerItem && !drawerClosing) && resolvedPortalTarget && createPortal(
        <div
          className="vf-mini-article"
          role="region"
          aria-label={`继续阅读：${miniArticle.title}`}
        >
          <button
            type="button"
            className="vf-mini-main"
            aria-label={`返回并展开阅读：${miniArticle.title}`}
            onClick={restoreMiniArticle}
          >
            <span className="vf-mini-thumb" aria-hidden="true">
              {miniArticle.posterUrl || miniArticle.images?.[0] ? (
                <img src={miniArticle.posterUrl || miniArticle.images?.[0]} alt="" loading="lazy" decoding="async" />
              ) : (
                <BookOpen size={16} />
              )}
            </span>
            <span className="vf-mini-copy">
              <small>
                <span>继续阅读</span>
                {miniArticle.bgmUrl && miniBgmPlaying && (
                  <i className="vf-mini-bgm-dot" aria-label="背景音乐播放中" />
                )}
              </small>
              <strong>{miniArticle.title || "未命名图文"}</strong>
            </span>
          </button>
          {miniArticle.bgmUrl && (
            <button
              type="button"
              className="vf-mini-icon-btn"
              aria-label={miniBgmPlaying ? "暂停背景音乐" : "播放背景音乐"}
              onClick={toggleMiniBgm}
            >
              {miniBgmPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            </button>
          )}
          <button
            type="button"
            className="vf-mini-icon-btn is-close"
            aria-label="关闭小窗"
            onClick={closeMiniArticle}
          >
            <X size={14} />
          </button>
        </div>,
        resolvedPortalTarget,
      )}
    </div>
  );
}
