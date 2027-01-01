"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Volume2, VolumeX } from "lucide-react";
import {
  resolveInitialMediaMuted,
  setLastMediaMuted,
  subscribeMediaMuteChange,
} from "@/lib/media-mute-pref";
import "./live-photo.css";

const HINT_SEEN_KEY = "heika-live-photo-hint-seen";
const HOLD_DELAY_MS = 160;
const DRAG_CANCEL_PX = 10;
const SWIPE_HORIZONTAL_PX = 48;
const AUDIO_FADE_IN_MS = 120;
const AUDIO_FADE_OUT_MS = 220;
const EXIT_SETTLE_MS = 320;
const LP_MIN_SCALE = 1;
const LP_MAX_SCALE = 4;
const LP_LOCK_THRESHOLD = 1.01;
const LP_SNAP_THRESHOLD = 1.04;
const LP_DBLCLICK_SCALE = 2.2;
const LP_DEFAULT_DWELL_MS = 2000;
const LP_CACHE_MAX = 8;
const LP_AUTO_RETRY_DELAY_MS = 600;
const LP_READY_FLASH_MS = 700;
const LP_PCT_FADE_MS = 220;

type MotionCacheEntry = { blobUrl: string; refs: number };
const motionBlobCache = new Map<string, MotionCacheEntry>();

function evictUnusedMotionBlobs(): void {
  if (motionBlobCache.size <= LP_CACHE_MAX) return;
  for (const [key, entry] of motionBlobCache) {
    if (motionBlobCache.size <= LP_CACHE_MAX) break;
    if (entry.refs === 0) {
      motionBlobCache.delete(key);
      try { URL.revokeObjectURL(entry.blobUrl); } catch { /* ignore */ }
    }
  }
}

function retainCachedMotionBlob(url: string): string | null {
  const entry = motionBlobCache.get(url);
  if (!entry) return null;
  motionBlobCache.delete(url);
  motionBlobCache.set(url, entry);
  entry.refs += 1;
  return entry.blobUrl;
}

function storeAndRetainMotionBlob(url: string, blob: Blob): string {
  const existing = motionBlobCache.get(url);
  if (existing) {
    existing.refs += 1;
    motionBlobCache.delete(url);
    motionBlobCache.set(url, existing);
    return existing.blobUrl;
  }
  const blobUrl = URL.createObjectURL(blob);
  motionBlobCache.set(url, { blobUrl, refs: 1 });
  evictUnusedMotionBlobs();
  return blobUrl;
}

function releaseMotionBlob(url: string, blobUrl: string): void {
  const entry = motionBlobCache.get(url);
  if (!entry || entry.blobUrl !== blobUrl) return;
  entry.refs = Math.max(0, entry.refs - 1);
  evictUnusedMotionBlobs();
}

function dropMotionBlobIfCorrupt(url: string, blobUrl: string): void {
  const entry = motionBlobCache.get(url);
  if (!entry || entry.blobUrl !== blobUrl) return;
  motionBlobCache.delete(url);
  if (entry.refs <= 0) {
    try { URL.revokeObjectURL(entry.blobUrl); } catch { /* ignore */ }
  }
}

export type LivePhotoViewerProps = {
  posterUrl: string;
  motionUrl: string;
  alt: string;
  width?: number | null;
  height?: number | null;
  active?: boolean;
  hasAudio?: boolean;
  durationMs?: number | null;
  onSaveStatic?: () => void;
  onSaveMotion?: () => void;
  onOpenFullscreen?: () => void;
  onHoldChange?: (holding: boolean) => void;
  onSwipeHorizontal?: (direction: "prev" | "next") => void;
  className?: string;
  variant?: "inline" | "lightbox";
  showBottomActions?: boolean;
  onZoomActiveChange?: (zoomed: boolean) => void;
  initialStaticOnly?: boolean;
  autoLoopWithDwell?: { active: boolean; dwellMs?: number };
};

function safeUrl(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return "";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^(?:https?:|blob:)/i.test(trimmed)) return trimmed;
  return "";
}

async function defaultDownloadUrl(url: string, fallbackName: string): Promise<void> {
  const safe = safeUrl(url);
  if (!safe) return;
  if (safe.startsWith("blob:")) {
    const a = document.createElement("a");
    a.href = safe;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  try {
    const res = await fetch(safe, { credentials: "omit" });
    if (!res.ok) throw new Error("download failed");
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  } catch {
    window.open(safe, "_blank", "noopener,noreferrer");
  }
}

export function LivePhotoIcon({ dashed = false }: { dashed?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true">
      <circle
        className="heika-lp-ring-outer"
        cx="12"
        cy="12"
        r="9.2"
        strokeDasharray={dashed ? "2.6 2.6" : "2.1 2.2"}
        strokeOpacity="0.88"
      />
      <circle
        className="heika-lp-ring-mid"
        cx="12"
        cy="12"
        r="5.8"
        strokeOpacity="0.92"
      />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Standalone ceremonial iOS-style Live Photo viewer.
 * STRICTLY no progress bar, scrubber, timecode, center play triangle, or video toolbar.
 */
export default function LivePhotoViewer({
  posterUrl,
  motionUrl,
  alt,
  width,
  height,
  active = true,
  hasAudio = true,
  onSaveStatic,
  onSaveMotion,
  onOpenFullscreen,
  onHoldChange,
  onSwipeHorizontal,
  className = "",
  variant = "inline",
  showBottomActions,
  onZoomActiveChange,
  initialStaticOnly = false,
  autoLoopWithDwell,
}: LivePhotoViewerProps) {
  const shouldShowBottomActions = showBottomActions ?? variant === "lightbox";
  const onZoomActiveChangeRef = useRef(onZoomActiveChange);
  onZoomActiveChangeRef.current = onZoomActiveChange;
  const safePoster = safeUrl(posterUrl);
  const safeMotion = safeUrl(motionUrl);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const dwellTimerRef = useRef<number | null>(null);
  const autoInitTimerRef = useRef<number | null>(null);
  const fadeRafRef = useRef<number | null>(null);
  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    holding: boolean;
    moved: boolean;
    swiped: boolean;
  } | null>(null);
  const mousePanRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const touchPinchRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const touchPanRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const touchCountRef = useRef(0);
  const hadMultiTouchRef = useRef(false);
  const suppressTapUntilRef = useRef(0);
  const zoomScaleRef = useRef(1);
  const zoomPanRef = useRef({ x: 0, y: 0 });
  const isPinchingRef = useRef(false);
  const playModeRef = useRef<"idle" | "hold" | "once">("idle");
  const mutedRef = useRef<boolean>(true);
  const hasAudioRef = useRef<boolean>(hasAudio !== false);
  hasAudioRef.current = hasAudio !== false;
  const onHoldChangeRef = useRef(onHoldChange);
  onHoldChangeRef.current = onHoldChange;
  const isHoldingRef = useRef(false);
  const motionErrorRef = useRef(false);
  const autoLoopActiveRef = useRef(false);
  const prevAutoActiveRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const autoDwellMsRef = useRef(LP_DEFAULT_DWELL_MS);
  autoDwellMsRef.current = Math.max(400, autoLoopWithDwell?.dwellMs ?? LP_DEFAULT_DWELL_MS);

  const [playing, setPlaying] = useState(false);
  const [motionReady, setMotionReady] = useState(false);
  const [motionError, setMotionError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [fallbackMode, setFallbackMode] = useState<"none" | "direct">("none");
  const [resolvedMotionSrc, setResolvedMotionSrc] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadPct, setLoadPct] = useState<number | null>(null);
  const [readyFlash, setReadyFlash] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [staticOnly, setStaticOnly] = useState(initialStaticOnly);
  const [muted, setMuted] = useState<boolean>(true);
  const [saveOpen, setSaveOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomPan, setZoomPan] = useState({ x: 0, y: 0 });
  const [isPinching, setIsPinching] = useState(false);
  const motionReadyRef = useRef(false);
  const autoRetryDoneRef = useRef(false);
  const autoRetryTimerRef = useRef<number | null>(null);
  const readyFlashTimerRef = useRef<number | null>(null);
  const fadePctTimerRef = useRef<number | null>(null);
  const pendingPlayModeRef = useRef<"hold" | "once" | null>(null);
  const wasCachedAtStartRef = useRef(false);
  const sawLoadingRef = useRef(false);
  const didFlashReadyRef = useRef(false);
  const retainedBlobRef = useRef<{ key: string; url: string } | null>(null);
  const fallbackModeRef = useRef<"none" | "direct">("none");
  motionErrorRef.current = motionError;
  motionReadyRef.current = motionReady;
  fallbackModeRef.current = fallbackMode;

  const clampPan = useCallback((nextPan: { x: number; y: number }, nextScale: number) => {
    const el = rootRef.current;
    if (nextScale <= LP_LOCK_THRESHOLD || !el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(0, (rect.width * (nextScale - 1)) / 2);
    const maxY = Math.max(0, (rect.height * (nextScale - 1)) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextPan.x)),
      y: Math.min(maxY, Math.max(-maxY, nextPan.y)),
    };
  }, []);

  const commitZoom = useCallback((nextScaleRaw: number, nextPanRaw: { x: number; y: number }) => {
    const nextScale = Math.min(LP_MAX_SCALE, Math.max(LP_MIN_SCALE, nextScaleRaw));
    const nextPan = nextScale <= LP_LOCK_THRESHOLD ? { x: 0, y: 0 } : clampPan(nextPanRaw, nextScale);
    zoomScaleRef.current = nextScale;
    zoomPanRef.current = nextPan;
    setZoomScale(nextScale);
    setZoomPan(nextPan);
  }, [clampPan]);

  const resetZoom = useCallback(() => {
    commitZoom(1, { x: 0, y: 0 });
  }, [commitZoom]);

  const setHoldingState = useCallback((next: boolean) => {
    if (isHoldingRef.current === next) return;
    isHoldingRef.current = next;
    setIsHolding(next);
    onHoldChangeRef.current?.(next);
  }, []);

  const clearLoaderTimers = useCallback(() => {
    if (autoRetryTimerRef.current !== null) {
      window.clearTimeout(autoRetryTimerRef.current);
      autoRetryTimerRef.current = null;
    }
    if (readyFlashTimerRef.current !== null) {
      window.clearTimeout(readyFlashTimerRef.current);
      readyFlashTimerRef.current = null;
    }
    if (fadePctTimerRef.current !== null) {
      window.clearTimeout(fadePctTimerRef.current);
      fadePctTimerRef.current = null;
    }
  }, []);

  const releaseRetainedBlob = useCallback(() => {
    const held = retainedBlobRef.current;
    if (held) {
      retainedBlobRef.current = null;
      releaseMotionBlob(held.key, held.url);
    }
  }, []);

  const markMotionReady = useCallback(() => {
    setMotionReady(true);
    motionReadyRef.current = true;
    setIsLoading(false);
    if (fadePctTimerRef.current !== null) window.clearTimeout(fadePctTimerRef.current);
    fadePctTimerRef.current = window.setTimeout(() => {
      fadePctTimerRef.current = null;
      setLoadPct(null);
    }, LP_PCT_FADE_MS);

    if (
      sawLoadingRef.current &&
      !wasCachedAtStartRef.current &&
      !didFlashReadyRef.current &&
      !reducedMotionRef.current
    ) {
      didFlashReadyRef.current = true;
      setReadyFlash(true);
      if (readyFlashTimerRef.current !== null) window.clearTimeout(readyFlashTimerRef.current);
      readyFlashTimerRef.current = window.setTimeout(() => {
        readyFlashTimerRef.current = null;
        setReadyFlash(false);
      }, LP_READY_FLASH_MS);
    }
  }, []);

  // Reset decoded/error/zoom/loader state whenever the media URL changes.
  useEffect(() => {
    clearLoaderTimers();
    releaseRetainedBlob();
    motionErrorRef.current = false;
    motionReadyRef.current = false;
    autoRetryDoneRef.current = false;
    wasCachedAtStartRef.current = false;
    sawLoadingRef.current = false;
    didFlashReadyRef.current = false;
    pendingPlayModeRef.current = null;
    fallbackModeRef.current = "none";
    setMotionError(false);
    setMotionReady(false);
    setRetryNonce(0);
    setFallbackMode("none");
    setResolvedMotionSrc("");
    setIsLoading(false);
    setLoadPct(null);
    setReadyFlash(false);
    resetZoom();
  }, [safeMotion, safePoster, resetZoom, clearLoaderTimers, releaseRetainedBlob]);

  useEffect(() => () => {
    clearLoaderTimers();
    releaseRetainedBlob();
  }, [clearLoaderTimers, releaseRetainedBlob]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotionRef.current = mq.matches;
    const onChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches;
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const rampVolume = useCallback((node: HTMLVideoElement, from: number, to: number, durationMs: number, onDone?: () => void) => {
    if (fadeRafRef.current !== null) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
    const start = performance.now();
    node.volume = Math.max(0, Math.min(1, from));
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(1, durationMs));
      const eased = to > from ? 1 - Math.pow(1 - t, 2) : t * t;
      node.volume = Math.max(0, Math.min(1, from + (to - from) * eased));
      if (t < 1) {
        fadeRafRef.current = requestAnimationFrame(step);
      } else {
        fadeRafRef.current = null;
        onDone?.();
      }
    };
    fadeRafRef.current = requestAnimationFrame(step);
  }, []);

  // Sync mute state with global preference (defaults to muted on first entry).
  useEffect(() => {
    const initial = resolveInitialMediaMuted();
    mutedRef.current = initial;
    setMuted(initial);
    const unsub = subscribeMediaMuteChange(({ muted: nextMuted }) => {
      mutedRef.current = nextMuted;
      setMuted(nextMuted);
      const node = videoRef.current;
      if (!node) return;
      if (!hasAudioRef.current || nextMuted) {
        if (fadeRafRef.current !== null) {
          cancelAnimationFrame(fadeRafRef.current);
          fadeRafRef.current = null;
        }
        node.muted = true;
        node.volume = 0;
      } else if (playModeRef.current !== "idle") {
        const from = node.muted ? 0 : node.volume;
        node.muted = false;
        rampVolume(node, from, 1, AUDIO_FADE_IN_MS);
      }
    });
    return unsub;
  }, [rampVolume]);

  // Show first-time gesture hint once until the user triggers playback.
  useEffect(() => {
    try {
      setHintVisible(window.localStorage.getItem(HINT_SEEN_KEY) !== "1");
    } catch {
      setHintVisible(false);
    }
  }, []);

  const markHintSeen = useCallback(() => {
    setHintVisible(false);
    try {
      window.localStorage.setItem(HINT_SEEN_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  const clearAutoTimers = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      window.clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (autoInitTimerRef.current !== null) {
      window.clearTimeout(autoInitTimerRef.current);
      autoInitTimerRef.current = null;
    }
  }, []);

  const cancelTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    clearAutoTimers();
    if (fadeRafRef.current !== null) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
  }, [clearAutoTimers]);

  const stopImmediately = useCallback(() => {
    cancelTimers();
    pendingPlayModeRef.current = null;
    playModeRef.current = "idle";
    setPlaying(false);
    setHoldingState(false);
    const node = videoRef.current;
    if (node) {
      node.muted = true;
      node.volume = 0;
      try {
        node.pause();
        node.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }, [cancelTimers, setHoldingState]);

  const stopWithSettle = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (playModeRef.current === "idle") return;
    playModeRef.current = "idle";
    setPlaying(false);
    const node = videoRef.current;
    if (!node) return;
    const currentVol = node.muted ? 0 : node.volume;
    if (currentVol > 0.01) {
      rampVolume(node, currentVol, 0, AUDIO_FADE_OUT_MS, () => {
        node.muted = true;
        node.volume = 0;
      });
    } else {
      node.muted = true;
      node.volume = 0;
    }
    if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      const v = videoRef.current;
      if (v && playModeRef.current === "idle") {
        v.muted = true;
        v.volume = 0;
        try {
          v.pause();
          v.currentTime = 0;
        } catch {
          /* ignore */
        }
      }
    }, EXIT_SETTLE_MS);
  }, [rampVolume]);

  const startPlayback = useCallback((mode: "hold" | "once") => {
    if (!active || !safeMotion || motionErrorRef.current) return;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    const node = videoRef.current;
    if (!node) return;
    if (node.readyState >= 2) {
      setMotionReady(true);
    }
    markHintSeen();
    setSaveOpen(false);
    playModeRef.current = mode;

    try {
      if (node.ended || node.currentTime > 0.05) {
        node.currentTime = 0;
      }
    } catch {
      /* ignore */
    }

    const canUnmute = hasAudioRef.current && !mutedRef.current;
    node.muted = !canUnmute;
    node.volume = 0;
    setPlaying(true);

    const attempt = node.play();
    const afterPlay = () => {
      if (playModeRef.current === "idle") return;
      if (hasAudioRef.current && !mutedRef.current) {
        node.muted = false;
        rampVolume(node, 0, 1, AUDIO_FADE_IN_MS);
      }
    };
    if (attempt && typeof attempt.then === "function") {
      attempt.then(afterPlay).catch(() => {
        // Autoplay with audio blocked — fall back seamlessly to muted live playback.
        // Update UI-only mute state without overwriting the global preference.
        if (playModeRef.current === "idle") return;
        if (canUnmute) {
          mutedRef.current = true;
          setMuted(true);
        }
        node.muted = true;
        node.volume = 0;
        void node.play().catch(() => {
          stopImmediately();
        });
      });
    } else {
      afterPlay();
    }
  }, [active, safeMotion, markHintSeen, rampVolume, stopImmediately]);

  // Active-only streaming fetch with real byte progress + module-level LRU Blob cache.
  useEffect(() => {
    if (!active || staticOnly || motionError || !safeMotion) {
      setIsLoading(false);
      setLoadPct(null);
      if (fallbackModeRef.current === "direct" && !active) {
        setResolvedMotionSrc("");
      }
      return;
    }

    // Already a blob URL — use directly without re-fetching.
    if (safeMotion.startsWith("blob:")) {
      wasCachedAtStartRef.current = true;
      setIsLoading(false);
      setLoadPct(null);
      setResolvedMotionSrc(safeMotion);
      return;
    }

    // Direct fallback mode (CORS / no Content-Length / opaque / video retry).
    if (fallbackMode === "direct") {
      sawLoadingRef.current = true;
      setIsLoading(!motionReadyRef.current);
      setResolvedMotionSrc(safeMotion);
      return;
    }

    // Cache hit — instant playback without percentage indicator or ready flash.
    const cachedUrl = retainCachedMotionBlob(safeMotion);
    if (cachedUrl) {
      if (retainedBlobRef.current && retainedBlobRef.current.url !== cachedUrl) {
        releaseRetainedBlob();
      }
      if (!retainedBlobRef.current) {
        retainedBlobRef.current = { key: safeMotion, url: cachedUrl };
      } else {
        releaseMotionBlob(safeMotion, cachedUrl);
      }
      wasCachedAtStartRef.current = true;
      sawLoadingRef.current = false;
      setIsLoading(false);
      setLoadPct(null);
      setResolvedMotionSrc(cachedUrl);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    wasCachedAtStartRef.current = false;
    sawLoadingRef.current = true;
    setIsLoading(true);
    setLoadPct(0);
    setResolvedMotionSrc("");

    const switchToDirectFallback = () => {
      if (cancelled) return;
      fallbackModeRef.current = "direct";
      setFallbackMode("direct");
      setLoadPct(null);
      setIsLoading(true);
      setResolvedMotionSrc(safeMotion);
    };

    const runFetch = async () => {
      try {
        const res = await fetch(safeMotion, { signal: controller.signal, credentials: "omit" });
        if (cancelled) return;
        if (res.type === "opaque" || !res.body) {
          switchToDirectFallback();
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const rawLen = res.headers.get("content-length") || res.headers.get("x-content-length");
        const totalBytes = rawLen ? Number(rawLen) : 0;
        if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
          void res.body.cancel().catch(() => { /* ignore */ });
          switchToDirectFallback();
          return;
        }

        const reader = res.body.getReader();
        const chunks: BlobPart[] = [];
        let received = 0;
        let lastPct = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done || cancelled) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            received += value.byteLength;
            const nextPct = Math.min(99, Math.max(0, Math.round((received / totalBytes) * 100)));
            if (nextPct !== lastPct) {
              lastPct = nextPct;
              setLoadPct(nextPct);
            }
          }
        }
        if (cancelled) return;
        const mimeType = res.headers.get("content-type")?.split(";")[0]?.trim() || "video/mp4";
        const blobUrl = storeAndRetainMotionBlob(safeMotion, new Blob(chunks, { type: mimeType }));
        if (cancelled) {
          releaseMotionBlob(safeMotion, blobUrl);
          return;
        }
        releaseRetainedBlob();
        retainedBlobRef.current = { key: safeMotion, url: blobUrl };
        setResolvedMotionSrc(blobUrl);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        // TypeError typically signals CORS rejection or offline drop — fall back directly.
        if (err instanceof TypeError) {
          switchToDirectFallback();
          return;
        }
        // Transient HTTP / stream read error: 1x silent auto-retry before falling back.
        if (!autoRetryDoneRef.current) {
          autoRetryDoneRef.current = true;
          if (autoRetryTimerRef.current !== null) window.clearTimeout(autoRetryTimerRef.current);
          autoRetryTimerRef.current = window.setTimeout(() => {
            autoRetryTimerRef.current = null;
            if (!cancelled) setRetryNonce((prev) => prev + 1);
          }, LP_AUTO_RETRY_DELAY_MS);
          return;
        }
        switchToDirectFallback();
      }
    };

    void runFetch();
    return () => {
      cancelled = true;
      controller.abort();
      if (autoRetryTimerRef.current !== null) {
        window.clearTimeout(autoRetryTimerRef.current);
        autoRetryTimerRef.current = null;
      }
    };
  }, [active, staticOnly, motionError, safeMotion, fallbackMode, retryNonce, releaseRetainedBlob]);

  // Immediately stop & mute when slide becomes inactive, staticOnly turns on, or unmounts.
  useEffect(() => {
    if (!active || staticOnly) {
      stopImmediately();
      if (!active) resetZoom();
    }
  }, [active, staticOnly, stopImmediately, resetZoom]);

  // Optional auto-play once -> settle back to static cover (320ms) -> dwell -> replay loop.
  const autoLoopActive = Boolean(autoLoopWithDwell?.active && active && !staticOnly && safeMotion && !motionError);
  autoLoopActiveRef.current = autoLoopActive;

  useEffect(() => {
    const wasActive = prevAutoActiveRef.current;
    prevAutoActiveRef.current = autoLoopActive;
    if (autoLoopActive) {
      if (reducedMotionRef.current) return;
      clearAutoTimers();
      autoInitTimerRef.current = window.setTimeout(() => {
        autoInitTimerRef.current = null;
        if (autoLoopActiveRef.current && !reducedMotionRef.current && playModeRef.current === "idle" && !isHoldingRef.current) {
          startPlayback("once");
        }
      }, 180);
      return () => clearAutoTimers();
    }
    clearAutoTimers();
    if (wasActive) {
      stopImmediately();
    }
  }, [autoLoopActive, clearAutoTimers, startPlayback, stopImmediately]);

  // Native non-passive touch & wheel listeners so pinch-to-zoom IN & OUT works cleanly on mobile browsers.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const isInteractiveControl = (target: EventTarget | null) =>
      target instanceof HTMLElement && Boolean(target.closest("button, .heika-lp-save-menu, .heika-lp-error-hint"));

    const rebaselineTouches = (touches: TouchList) => {
      if (touches.length >= 2) {
        const a = touches[0];
        const b = touches[1];
        touchPinchRef.current = {
          startDist: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
          startScale: zoomScaleRef.current,
          startMidX: (a.clientX + b.clientX) / 2,
          startMidY: (a.clientY + b.clientY) / 2,
          startPanX: zoomPanRef.current.x,
          startPanY: zoomPanRef.current.y,
        };
        touchPanRef.current = null;
        isPinchingRef.current = true;
        setIsPinching(true);
      } else if (touches.length === 1) {
        touchPinchRef.current = null;
        touchPanRef.current = {
          startX: touches[0].clientX,
          startY: touches[0].clientY,
          startPanX: zoomPanRef.current.x,
          startPanY: zoomPanRef.current.y,
        };
        isPinchingRef.current = false;
        setIsPinching(false);
      } else {
        touchPinchRef.current = null;
        touchPanRef.current = null;
        isPinchingRef.current = false;
        setIsPinching(false);
      }
      touchCountRef.current = touches.length;
    };

    const onTouchStart = (event: TouchEvent) => {
      if (isInteractiveControl(event.target)) return;
      if (event.touches.length >= 2) {
        hadMultiTouchRef.current = true;
        pointerRef.current = null;
        if (holdTimerRef.current !== null) {
          window.clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        if (isHoldingRef.current || playModeRef.current === "hold") {
          stopWithSettle();
          setHoldingState(false);
        }
        event.stopPropagation();
      } else if (event.touches.length === 1 && zoomScaleRef.current > LP_LOCK_THRESHOLD) {
        if (holdTimerRef.current !== null) {
          window.clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        event.stopPropagation();
      }
      rebaselineTouches(event.touches);
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== touchCountRef.current) {
        if (event.touches.length >= 2) {
          hadMultiTouchRef.current = true;
          pointerRef.current = null;
          if (holdTimerRef.current !== null) {
            window.clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
          }
          if (isHoldingRef.current || playModeRef.current === "hold") {
            stopWithSettle();
            setHoldingState(false);
          }
        }
        rebaselineTouches(event.touches);
      }
      if (event.touches.length >= 2) {
        event.preventDefault();
        event.stopPropagation();
        if (!touchPinchRef.current) rebaselineTouches(event.touches);
        const pinch = touchPinchRef.current;
        if (!pinch) return;
        const a = event.touches[0];
        const b = event.touches[1];
        const curDist = Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY));
        const nextScale = Math.min(LP_MAX_SCALE, Math.max(LP_MIN_SCALE, pinch.startScale * (curDist / pinch.startDist)));
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const curMidX = (a.clientX + b.clientX) / 2;
        const curMidY = (a.clientY + b.clientY) / 2;
        const ratio = nextScale / Math.max(0.01, pinch.startScale);
        const rawPan = {
          x: (pinch.startPanX - (pinch.startMidX - cx)) * ratio + (curMidX - cx),
          y: (pinch.startPanY - (pinch.startMidY - cy)) * ratio + (curMidY - cy),
        };
        commitZoom(nextScale, rawPan);
        return;
      }
      if (event.touches.length === 1 && zoomScaleRef.current > LP_LOCK_THRESHOLD && touchPanRef.current) {
        event.preventDefault();
        event.stopPropagation();
        const dx = event.touches[0].clientX - touchPanRef.current.startX;
        const dy = event.touches[0].clientY - touchPanRef.current.startY;
        commitZoom(zoomScaleRef.current, {
          x: touchPanRef.current.startPanX + dx,
          y: touchPanRef.current.startPanY + dy,
        });
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      rebaselineTouches(event.touches);
      if (event.touches.length === 0) {
        if (zoomScaleRef.current < LP_SNAP_THRESHOLD) {
          commitZoom(1, { x: 0, y: 0 });
        }
        if (hadMultiTouchRef.current) {
          suppressTapUntilRef.current = Date.now() + 360;
          hadMultiTouchRef.current = false;
          pointerRef.current = null;
        }
      }
    };

    const onWheel = (event: WheelEvent) => {
      const shouldZoom = variant === "lightbox" || event.ctrlKey || event.metaKey || zoomScaleRef.current > LP_LOCK_THRESHOLD;
      if (!shouldZoom) return;
      event.preventDefault();
      event.stopPropagation();
      const prevScale = zoomScaleRef.current;
      const factor = Math.exp(-event.deltaY * 0.004);
      const rawNext = Math.min(LP_MAX_SCALE, Math.max(LP_MIN_SCALE, prevScale * factor));
      if (rawNext < LP_SNAP_THRESHOLD) {
        commitZoom(1, { x: 0, y: 0 });
        return;
      }
      const rect = el.getBoundingClientRect();
      const localX = event.clientX - (rect.left + rect.width / 2);
      const localY = event.clientY - (rect.top + rect.height / 2);
      const ratio = rawNext / Math.max(0.01, prevScale);
      commitZoom(rawNext, {
        x: (zoomPanRef.current.x - localX) * ratio + localX,
        y: (zoomPanRef.current.y - localY) * ratio + localY,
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
  }, [variant, commitZoom, stopWithSettle, setHoldingState]);

  useEffect(() => () => {
    stopImmediately();
  }, [stopImmediately]);

  // Close save menu on outside click.
  useEffect(() => {
    if (!saveOpen) return;
    const onDocClick = () => setSaveOpen(false);
    window.addEventListener("pointerdown", onDocClick);
    return () => window.removeEventListener("pointerdown", onDocClick);
  }, [saveOpen]);

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, .heika-lp-save-menu, .heika-lp-error-hint")) return;
    setSaveOpen(false);
    if (hadMultiTouchRef.current || isPinchingRef.current) return;
    if (zoomScaleRef.current > LP_LOCK_THRESHOLD) {
      event.stopPropagation();
      if (event.pointerType === "mouse") {
        mousePanRef.current = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startPanX: zoomPanRef.current.x,
          startPanY: zoomPanRef.current.y,
          moved: false,
        };
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
      }
      return;
    }
    const canHold = !staticOnly && active && Boolean(safeMotion) && !motionErrorRef.current;
    if (!canHold && !onSwipeHorizontal) return;
    pointerRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      holding: false,
      moved: false,
      swiped: false,
    };
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    if (canHold) {
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        if (
          pointerRef.current &&
          !pointerRef.current.moved &&
          !pointerRef.current.swiped &&
          !hadMultiTouchRef.current &&
          !isPinchingRef.current &&
          zoomScaleRef.current <= LP_LOCK_THRESHOLD
        ) {
          pointerRef.current.holding = true;
          setHoldingState(true);
          if (motionReadyRef.current || (videoRef.current && videoRef.current.readyState >= 2)) {
            pendingPlayModeRef.current = null;
            startPlayback("hold");
          } else {
            pendingPlayModeRef.current = "hold";
          }
        }
      }, HOLD_DELAY_MS);
    }
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const mp = mousePanRef.current;
    if (mp && mp.id === event.pointerId) {
      event.stopPropagation();
      const dx = event.clientX - mp.startX;
      const dy = event.clientY - mp.startY;
      if (Math.hypot(dx, dy) > 4) mp.moved = true;
      commitZoom(zoomScaleRef.current, { x: mp.startPanX + dx, y: mp.startPanY + dy });
      return;
    }
    if (hadMultiTouchRef.current || isPinchingRef.current || zoomScaleRef.current > LP_LOCK_THRESHOLD) {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      return;
    }
    const p = pointerRef.current;
    if (!p || p.id !== event.pointerId) return;
    const dx = event.clientX - p.startX;
    const dy = event.clientY - p.startY;
    const dist = Math.hypot(dx, dy);
    if (
      !p.holding &&
      !p.swiped &&
      onSwipeHorizontal &&
      zoomScaleRef.current <= LP_LOCK_THRESHOLD &&
      Math.abs(dx) >= SWIPE_HORIZONTAL_PX &&
      Math.abs(dx) > Math.abs(dy) * 1.15
    ) {
      p.swiped = true;
      p.moved = true;
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      onSwipeHorizontal(dx < 0 ? "next" : "prev");
      return;
    }
    if (dist > DRAG_CANCEL_PX) {
      p.moved = true;
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (p.holding) {
        // Settle playback on drift while keeping holding state active until release
        // so parent galleries never steal an active Live Photo hold gesture.
        stopWithSettle();
      }
    }
  };

  const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const mp = mousePanRef.current;
    if (mp && mp.id === event.pointerId) {
      mousePanRef.current = null;
      event.stopPropagation();
      if (mp.moved) suppressTapUntilRef.current = Date.now() + 260;
      return;
    }
    const p = pointerRef.current;
    if (!p || p.id !== event.pointerId) return;
    pointerRef.current = null;
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (p.holding) {
      event.stopPropagation();
      if (pendingPlayModeRef.current === "hold") pendingPlayModeRef.current = null;
      stopWithSettle();
      setHoldingState(false);
      return;
    }
    if (p.swiped) {
      event.stopPropagation();
      return;
    }
    if (Date.now() < suppressTapUntilRef.current || hadMultiTouchRef.current || zoomScaleRef.current > LP_LOCK_THRESHOLD) {
      return;
    }
    if (!p.moved && variant === "inline" && onOpenFullscreen) {
      onOpenFullscreen();
    }
  };

  const handleStagePointerCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mousePanRef.current?.id === event.pointerId) {
      mousePanRef.current = null;
    }
    const p = pointerRef.current;
    pointerRef.current = null;
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (p?.holding) {
      event.stopPropagation();
      if (pendingPlayModeRef.current === "hold") pendingPlayModeRef.current = null;
      stopWithSettle();
      setHoldingState(false);
    }
  };

  const handleStageDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, .heika-lp-save-menu, .heika-lp-error-hint")) return;
    event.stopPropagation();
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (zoomScaleRef.current > LP_SNAP_THRESHOLD) {
      resetZoom();
      return;
    }
    const el = rootRef.current;
    if (!el) {
      commitZoom(LP_DBLCLICK_SCALE, { x: 0, y: 0 });
      return;
    }
    const rect = el.getBoundingClientRect();
    const localX = event.clientX - (rect.left + rect.width / 2);
    const localY = event.clientY - (rect.top + rect.height / 2);
    commitZoom(LP_DBLCLICK_SCALE, {
      x: localX * (1 - LP_DBLCLICK_SCALE),
      y: localY * (1 - LP_DBLCLICK_SCALE),
    });
  };

  const handleBadgeClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (motionErrorRef.current) return;
    clearAutoTimers();
    if (staticOnly) {
      setStaticOnly(false);
      if (motionReadyRef.current || (videoRef.current && videoRef.current.readyState >= 2)) {
        pendingPlayModeRef.current = null;
        requestAnimationFrame(() => startPlayback("once"));
      } else {
        pendingPlayModeRef.current = "once";
      }
      return;
    }
    if (playing) {
      pendingPlayModeRef.current = null;
      stopWithSettle();
    } else if (motionReadyRef.current || (videoRef.current && videoRef.current.readyState >= 2)) {
      pendingPlayModeRef.current = null;
      startPlayback("once");
    } else {
      pendingPlayModeRef.current = "once";
    }
  };

  const handleMuteClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (hasAudio === false) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    setLastMediaMuted(nextMuted);
    const node = videoRef.current;
    if (node) {
      if (nextMuted) {
        if (fadeRafRef.current !== null) {
          cancelAnimationFrame(fadeRafRef.current);
          fadeRafRef.current = null;
        }
        node.muted = true;
        node.volume = 0;
      } else if (playModeRef.current !== "idle") {
        const from = node.muted ? 0 : node.volume;
        node.muted = false;
        rampVolume(node, from, 1, AUDIO_FADE_IN_MS);
      } else {
        node.muted = false;
        node.volume = 1;
      }
    }
  };

  const handleRetryMotion = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    clearLoaderTimers();
    releaseRetainedBlob();
    motionErrorRef.current = false;
    motionReadyRef.current = false;
    autoRetryDoneRef.current = false;
    wasCachedAtStartRef.current = false;
    sawLoadingRef.current = true;
    didFlashReadyRef.current = false;
    pendingPlayModeRef.current = null;
    fallbackModeRef.current = "none";
    setMotionError(false);
    setMotionReady(false);
    setFallbackMode("none");
    setResolvedMotionSrc("");
    setLoadPct(null);
    setReadyFlash(false);
    setRetryNonce((prev) => prev + 1);
  };

  const handleVideoProgress = () => {
    if (fallbackModeRef.current !== "direct" || motionReadyRef.current || !active || staticOnly) return;
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0 || v.buffered.length === 0) return;
    try {
      const end = v.buffered.end(v.buffered.length - 1);
      const pct = Math.min(99, Math.max(0, Math.round((end / v.duration) * 100)));
      if (pct > 0) setLoadPct(pct);
    } catch {
      /* ignore */
    }
  };

  const handleVideoReady = () => {
    markMotionReady();
    const pendingMode = pendingPlayModeRef.current;
    if (pendingMode && active && !staticOnly && !motionErrorRef.current) {
      pendingPlayModeRef.current = null;
      if (pendingMode === "once" || isHoldingRef.current) {
        startPlayback(pendingMode);
      }
    }
  };

  const handleToggleMode = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setSaveOpen(false);
    setStaticOnly((prev) => {
      const next = !prev;
      if (next) stopWithSettle();
      return next;
    });
  };

  const handleSaveStatic = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setSaveOpen(false);
    if (onSaveStatic) {
      onSaveStatic();
      return;
    }
    void defaultDownloadUrl(safePoster, `heika-live-${Date.now()}.jpg`);
  };

  const handleSaveMotion = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setSaveOpen(false);
    if (onSaveMotion) {
      onSaveMotion();
      return;
    }
    void defaultDownloadUrl(safeMotion, `heika-live-${Date.now()}.mp4`);
  };

  const aspectStyle =
    variant === "inline" && width && height && width > 0 && height > 0
      ? { aspectRatio: `${width} / ${height}` }
      : undefined;

  const isZoomed = zoomScale > LP_LOCK_THRESHOLD;
  const isZoomActive = isZoomed || isPinching;
  const prevZoomActiveRef = useRef(false);
  useEffect(() => {
    if (prevZoomActiveRef.current !== isZoomActive) {
      prevZoomActiveRef.current = isZoomActive;
      onZoomActiveChangeRef.current?.(isZoomActive);
    }
  }, [isZoomActive]);
  useEffect(() => () => {
    if (prevZoomActiveRef.current) {
      prevZoomActiveRef.current = false;
      onZoomActiveChangeRef.current?.(false);
    }
  }, []);
  const zoomStyle = isZoomed || zoomPan.x !== 0 || zoomPan.y !== 0
    ? {
        transform: `translate3d(${zoomPan.x}px, ${zoomPan.y}px, 0) scale(${zoomScale})`,
        transition: isPinching || mousePanRef.current ? "none" : "transform 180ms ease",
      }
    : undefined;

  return (
    <div
      ref={rootRef}
      className={`heika-lp heika-lp-${variant}${shouldShowBottomActions ? " has-bottom-actions" : ""}${playing ? " is-playing" : ""}${staticOnly ? " is-static" : ""}${isZoomed ? " is-zoomed" : ""}${isPinching ? " is-pinching" : ""}${className ? ` ${className}` : ""}`}
      data-lp-holding={isHolding ? "1" : undefined}
      style={aspectStyle}
      role="group"
      aria-label={`${alt}（实况动图）`}
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerCancel}
      onDoubleClick={handleStageDoubleClick}
    >
      <div className="heika-lp-zoom" style={zoomStyle}>
        <div className="heika-lp-stage">
          {safePoster ? (
            <img
              className="heika-lp-poster"
              src={safePoster}
              alt={alt}
              draggable={false}
              decoding="async"
            />
          ) : null}
          {safeMotion && !motionError && resolvedMotionSrc ? (
            <video
              key={`${safeMotion}:${fallbackMode}:${retryNonce}`}
              ref={videoRef}
              className={`heika-lp-video${motionReady ? " is-ready" : ""}`}
              src={resolvedMotionSrc}
              poster={safePoster || undefined}
              playsInline
              muted={muted || hasAudio === false}
              preload={active ? "auto" : "none"}
              controls={false}
              disablePictureInPicture
              controlsList="nodownload noplaybackrate noremoteplayback"
              onLoadedMetadata={handleVideoProgress}
              onProgress={handleVideoProgress}
              onLoadedData={handleVideoReady}
              onCanPlay={handleVideoReady}
              onPlaying={markMotionReady}
              onEnded={() => {
                stopWithSettle();
                if (autoLoopActiveRef.current && !reducedMotionRef.current) {
                  clearAutoTimers();
                  dwellTimerRef.current = window.setTimeout(() => {
                    dwellTimerRef.current = null;
                    if (
                      autoLoopActiveRef.current &&
                      !reducedMotionRef.current &&
                      playModeRef.current === "idle" &&
                      !isHoldingRef.current
                    ) {
                      startPlayback("once");
                    }
                  }, EXIT_SETTLE_MS + autoDwellMsRef.current);
                }
              }}
              onError={() => {
                const held = retainedBlobRef.current;
                if (held && resolvedMotionSrc === held.url) {
                  retainedBlobRef.current = null;
                  dropMotionBlobIfCorrupt(held.key, held.url);
                }
                if (!autoRetryDoneRef.current && active && !staticOnly) {
                  autoRetryDoneRef.current = true;
                  setMotionReady(false);
                  motionReadyRef.current = false;
                  setIsLoading(true);
                  stopImmediately();
                  if (autoRetryTimerRef.current !== null) window.clearTimeout(autoRetryTimerRef.current);
                  autoRetryTimerRef.current = window.setTimeout(() => {
                    autoRetryTimerRef.current = null;
                    fallbackModeRef.current = "direct";
                    setFallbackMode("direct");
                    setRetryNonce((prev) => prev + 1);
                  }, LP_AUTO_RETRY_DELAY_MS);
                  return;
                }
                motionErrorRef.current = true;
                motionReadyRef.current = false;
                setMotionReady(false);
                setIsLoading(false);
                setLoadPct(null);
                setMotionError(true);
                stopImmediately();
              }}
            />
          ) : null}
        </div>
      </div>

      {zoomScale > LP_SNAP_THRESHOLD ? (
        <button
          type="button"
          className="heika-lp-zoom-pill"
          aria-label="重置缩放"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            resetZoom();
          }}
        >
          {zoomScale.toFixed(1)}× · 复位
        </button>
      ) : null}

      {/* Top-left matte frosted LIVE capsule */}
      <button
        type="button"
        className={`heika-lp-badge${playing ? " is-playing" : ""}${staticOnly ? " is-static" : ""}${isLoading && active && !staticOnly && !motionError ? " is-loading" : ""}${readyFlash ? " is-ready-flash" : ""}`}
        aria-label={staticOnly ? "切换为实况动图并播放" : playing ? "停止播放实况" : "播放实况动图"}
        title={staticOnly ? "当前为静态图，点击播放实况" : "点击播放实况，或按住画面感受实况"}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={handleBadgeClick}
      >
        <span className="heika-lp-ring-icon">
          <LivePhotoIcon dashed={staticOnly} />
        </span>
        <span>{staticOnly ? "静图" : variant === "lightbox" ? "LIVE · 实况动图" : "LIVE"}</span>
        {active && !staticOnly && !motionError && safeMotion && loadPct !== null ? (
          <span
            className={`heika-lp-progress${!isLoading ? " is-fade-out" : ""}`}
            aria-hidden={!isLoading}
          >
            {loadPct}%
          </span>
        ) : null}
      </button>

      {/* Top-right sound toggle synced with global preference */}
      <button
        type="button"
        className="heika-lp-mute"
        disabled={hasAudio === false}
        aria-label={hasAudio === false ? "无音轨" : muted ? "开启声音" : "静音"}
        title={hasAudio === false ? "无音轨" : muted ? "开启声音" : "静音"}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={handleMuteClick}
      >
        {muted || hasAudio === false ? <VolumeX size={15} /> : <Volume2 size={15} />}
      </button>

      {/* Hold-while-loading buffering pill */}
      {isHolding && !motionReady && isLoading && !motionError && !staticOnly && active ? (
        <span className="heika-lp-hint heika-lp-buffering-hint" role="status" aria-live="polite">
          {loadPct !== null ? `实况缓冲中 ${loadPct}%` : "实况缓冲中…"}
        </span>
      ) : null}

      {/* First-time subtle hint capsule */}
      {hintVisible && !staticOnly && !playing && !motionError && active && !(isHolding && !motionReady && isLoading) ? (
        <span className="heika-lp-hint" aria-hidden="true">按住画面感受实况</span>
      ) : null}

      {/* Non-intrusive fallback hint when the motion track fails to load */}
      {motionError && active ? (
        <div
          className="heika-lp-error-hint"
          role="status"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <span>实况加载失败，已显示静图</span>
          <button type="button" className="heika-lp-error-retry" onClick={handleRetryMotion}>重试</button>
        </div>
      ) : null}

      {/* Subtle bottom action pill — NOT a video scrubber/toolbar */}
      {shouldShowBottomActions ? (
        <div
          className="heika-lp-actions"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className={`heika-lp-action-btn${!staticOnly ? " is-active" : ""}`}
            aria-pressed={!staticOnly}
            title={staticOnly ? "当前为静态图，点击切回实况" : "当前为实况动图，点击切为静态"}
            onClick={handleToggleMode}
          >
            {staticOnly ? "静态" : "实况"}
          </button>
          <span className="heika-lp-action-sep" aria-hidden="true" />
          <div className="heika-lp-save-wrap">
            <button
              type="button"
              className="heika-lp-action-btn"
              aria-expanded={saveOpen}
              aria-haspopup="menu"
              onClick={(event) => {
                event.stopPropagation();
                setSaveOpen((prev) => !prev);
              }}
            >
              <Download size={12} aria-hidden="true" />
              <span>保存</span>
            </button>
            {saveOpen ? (
              <div className="heika-lp-save-menu" role="menu">
                <button type="button" role="menuitem" onClick={handleSaveStatic}>存为静图</button>
                <button type="button" role="menuitem" onClick={handleSaveMotion}>存为实况</button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
