"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import {
  ArrowLeft,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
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
import SharePanel from "@/components/SharePanel";
import { adClickUrl, serveAd, trackAdEvent, type ServedAd } from "@/lib/ads-client";
import { openMediaViewer } from "@/lib/media-viewer";
import { cloudFetch, cloudRequest, publicRequest } from "@/lib/cloud";
import type { VideoFeedItem, VideoLinkedApp } from "@/app/api/v1/posts/video-feed/route";
import "./video-feed.css";

type CommentRow = {
  id: string;
  parent_id?: string | null;
  author_id?: string;
  isAuthor?: boolean;
  body: string;
  created_at: string;
  pinned?: boolean;
  pinned_at?: string | null;
  likeCount?: number;
  liked?: boolean;
  authorLiked?: boolean;
  author?: { id?: string; nickname?: string; avatar_url?: string | null } | null;
  profiles?: { nickname?: string; avatar_url?: string | null } | null;
};

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const POS_STORAGE_KEY = "heika-video-pos";
const STREAM_PREFS_KEY = "heika-stream-prefs-v1";
const PACE_HISTORY_KEY = "heika-reading-pace-v1";
type StreamMode = "video" | "mixed" | "article";
type StreamPrefs = { mode: StreamMode; videoRatio: number; pacePredict?: boolean };
type ReadingPace = "fast" | "normal" | "slow";
type PaceSample = {
  skippedFast: boolean;
  lingeredBottom: boolean;
  interacted: boolean;
  readMs: number;
  chars: number;
  ts: number;
};

function readStreamPrefs(): StreamPrefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STREAM_PREFS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as { mode?: string; videoRatio?: number; pacePredict?: boolean };
    const mode: StreamMode = p.mode === "article" ? "article" : p.mode === "mixed" ? "mixed" : "video";
    const videoRatio = Number.isFinite(Number(p.videoRatio)) ? Math.max(0, Math.min(100, Math.round(Number(p.videoRatio)))) : 60;
    return { mode, videoRatio, pacePredict: p.pacePredict === true };
  } catch {
    return null;
  }
}

function saveStreamPrefs(prefs: StreamPrefs) {
  try {
    window.localStorage.setItem(STREAM_PREFS_KEY, JSON.stringify(prefs));
  } catch { /* ignore */ }
}

function readPaceSamples(): PaceSample[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PACE_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-12) : [];
  } catch {
    return [];
  }
}

function recordPaceSample(sample: PaceSample): PaceSample[] {
  const next = [...readPaceSamples(), sample].slice(-12);
  try {
    window.localStorage.setItem(PACE_HISTORY_KEY, JSON.stringify(next));
  } catch { /* ignore */ }
  return next;
}

function predictReadingPace(samples: PaceSample[]): ReadingPace {
  if (samples.length < 2) return "normal";
  const last3 = samples.slice(-3);
  if (last3.length === 3 && last3.every((s) => s.skippedFast && !s.interacted)) {
    return "fast";
  }
  const recent = samples.slice(-6);
  const deepCount = recent.filter((s) => {
    const expectedSec = Math.max(1, s.chars / 6);
    return s.lingeredBottom || s.interacted || s.readMs / 1000 / expectedSec >= 0.45;
  }).length;
  if (deepCount >= 3) return "slow";
  return "normal";
}

function plainArticleExcerpt(body: string, max = 140): string {
  const txt = (body || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return txt.length > max ? `${txt.slice(0, max)}…` : txt;
}

function articleParagraphs(body: string): string[] {
  const cleaned = (body || "")
    .replace(/\r\n/g, "\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
  return cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^\s*[-*]\s+/, "• ").trim())
    .filter(Boolean);
}

function readSavedPositions(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSavedPosition(id: string, sec: number, dur: number) {
  if (!Number.isFinite(dur) || dur < 30 || !Number.isFinite(sec)) return;
  try {
    const map = readSavedPositions();
    if (sec < 3 || sec >= dur - 4) {
      delete map[id];
    } else {
      map[id] = Math.round(sec);
    }
    const keys = Object.keys(map);
    if (keys.length > 50) delete map[keys[0]];
    window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(map));
  } catch { /* ignore */ }
}

type ShareContact = {
  id: string;
  nickname: string;
  avatar_url?: string | null;
  can_message?: boolean;
};

function fmtCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  return String(Math.max(0, n));
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function linkedAppsOf(item: VideoFeedItem): VideoLinkedApp[] {
  if (Array.isArray(item.linkedApps) && item.linkedApps.length > 0) return item.linkedApps;
  if (item.linkedApp) return [item.linkedApp];
  return [];
}

/** 独立进度条组件：直接持有 ref + itemId，避免内联回调重绑监听，不触发父级重绘 */
const VideoProgressBar = memo(function VideoProgressBar({
  videoMapRef,
  itemId,
  active,
  isPaused,
  onTogglePlay,
}: {
  videoMapRef: React.MutableRefObject<Record<string, HTMLVideoElement | null>>;
  itemId: string;
  active: boolean;
  isPaused: boolean;
  onTogglePlay: () => void;
}) {
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [buf, setBuf] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);

  useEffect(() => {
    if (!active) return;
    const v = videoMapRef.current[itemId];
    if (!v) return;
    const sync = () => {
      if (!scrubbing) setCur(v.currentTime || 0);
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
      if (d >= 30 && !scrubbing && (v.currentTime || 0) > 3) {
        writeSavedPosition(itemId, v.currentTime || 0, d);
      }
    };
    sync();
    v.addEventListener("timeupdate", sync);
    v.addEventListener("loadedmetadata", sync);
    v.addEventListener("progress", sync);
    v.addEventListener("canplay", sync);
    v.addEventListener("emptied", sync);
    return () => {
      v.removeEventListener("timeupdate", sync);
      v.removeEventListener("loadedmetadata", sync);
      v.removeEventListener("progress", sync);
      v.removeEventListener("canplay", sync);
      v.removeEventListener("emptied", sync);
    };
  }, [active, videoMapRef, itemId, scrubbing]);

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
        {isPaused ? <Play size={11} /> : <Pause size={11} />}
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

/** 支持自适应 HLS（hls.js / Safari 原生）并在异常时自动无感回落至直签 faststart MP4 的视频组件 */
const AdaptiveFeedVideo = memo(function AdaptiveFeedVideo({
  item,
  active,
  preloadMode,
  muted,
  loop,
  fitMode,
  onEnded,
  onResumeToast,
  registerRef,
}: {
  item: VideoFeedItem;
  active: boolean;
  preloadMode: "auto" | "metadata";
  muted: boolean;
  loop: boolean;
  fitMode: "contain" | "cover";
  onEnded: () => void;
  onResumeToast?: (sec: number) => void;
  registerRef: (el: HTMLVideoElement | null) => void;
}) {
  const localRef = useRef<HTMLVideoElement | null>(null);
  const resumedRef = useRef(false);
  const [forceMp4, setForceMp4] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);

  const setRef = useCallback(
    (el: HTMLVideoElement | null) => {
      localRef.current = el;
      registerRef(el);
    },
    [registerRef],
  );

  useEffect(() => {
    setForceMp4(false);
    setHasFrame(false);
    resumedRef.current = false;
  }, [item.id, item.hlsUrl, item.videoUrl]);

  useEffect(() => {
    const video = localRef.current;
    if (!video) return;

    const hlsUrl = !forceMp4 ? item.hlsUrl || null : null;
    if (!hlsUrl) {
      if (video.getAttribute("src") !== item.videoUrl) {
        video.src = item.videoUrl;
      }
      return;
    }

    // iOS Safari / macOS Safari 原生支持 HLS
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = hlsUrl;
      const onNativeErr = () => setForceMp4(true);
      video.addEventListener("error", onNativeErr, { once: true });
      return () => video.removeEventListener("error", onNativeErr);
    }

    let cancelled = false;
    let hlsInstance: { destroy: () => void } | null = null;

    void import("hls.js")
      .then((mod) => {
        if (cancelled || !localRef.current) return;
        const Hls = mod.default;
        if (!Hls.isSupported()) {
          setForceMp4(true);
          return;
        }
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: active ? 15 : 6,
          maxMaxBufferLength: 30,
          startLevel: -1,
        });
        hlsInstance = hls;
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data?.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            try {
              hls.recoverMediaError();
              return;
            } catch {
              // fallback below
            }
          }
          hls.destroy();
          hlsInstance = null;
          setForceMp4(true);
        });
        hls.loadSource(hlsUrl);
        hls.attachMedia(localRef.current);
      })
      .catch(() => {
        if (!cancelled) setForceMp4(true);
      });

    return () => {
      cancelled = true;
      if (hlsInstance) {
        hlsInstance.destroy();
        hlsInstance = null;
      }
    };
  }, [item.hlsUrl, item.videoUrl, forceMp4, active]);

  return (
    <video
      ref={setRef}
      poster={item.posterUrl || undefined}
      playsInline
      loop={loop}
      muted={muted}
      preload={preloadMode}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (!resumedRef.current && active && Number.isFinite(v.duration) && v.duration >= 30) {
          const saved = readSavedPositions()[item.id];
          if (saved && saved >= 3 && saved < v.duration - 4) {
            resumedRef.current = true;
            try { v.currentTime = saved; } catch { /* ignore */ }
            onResumeToast?.(saved);
          }
        }
      }}
      onLoadedData={() => setHasFrame(true)}
      onCanPlay={() => setHasFrame(true)}
      onEnded={onEnded}
      className={`vf-video${hasFrame ? " is-ready" : ""}${fitMode === "cover" ? " is-cover" : ""}`}
    />
  );
});

export default function VideoFeedClient({ initialItems }: { initialItems: VideoFeedItem[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const startId = searchParams.get("start") || "";
  const targetCommentId = searchParams.get("comment") || "";
  const fromPage = searchParams.get("from") || "";

  const [items, setItems] = useState<VideoFeedItem[]>(initialItems);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialItems.length === 0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(() => {
    if (typeof window === "undefined") return 0.85;
    try {
      const saved = Number(window.localStorage.getItem("heika-video-vol"));
      return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
    } catch { return 0.85; }
  });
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
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const articleCarouselRefs = useRef<Record<string, HTMLDivElement | null>>({});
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
    } else {
      articleEnterRef.current = null;
    }
    return () => {
      if (endPromptTimerRef.current !== null) {
        window.clearTimeout(endPromptTimerRef.current);
        endPromptTimerRef.current = null;
      }
    };
  }, [activeIndex, items, streamPrefs.pacePredict]);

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
  const [saveDeltaMap, setSaveDeltaMap] = useState<Record<string, number>>({});
  const [followMap, setFollowMap] = useState<Record<string, boolean>>({});
  const [justFollowedMap, setJustFollowedMap] = useState<Record<string, boolean>>({});
  const [commentDeltaMap, setCommentDeltaMap] = useState<Record<string, number>>({});
  const [toast, setToast] = useState("");

  // 分享面板（通过 Portal 渲染，避免父层 overflow/backdrop 抖动）
  const [shareItem, setShareItem] = useState<VideoFeedItem | null>(null);

  // 抖音式「更多」面板（最近好友 + 分享 / 小窗 / 复制链接 / 查看详情）
  const [moreItem, setMoreItem] = useState<VideoFeedItem | null>(null);
  const [recentContacts, setRecentContacts] = useState<ShareContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [quickSendingId, setQuickSendingId] = useState<string | null>(null);

  // 纯净评论抽屉（若有关联应用则置顶展示资源卡片，不展示正文与标点）
  const [drawerItem, setDrawerItem] = useState<VideoFeedItem | null>(null);
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);

  // 自动连播下一条（持久化 localStorage）+ 双击点赞提示
  const [autoplayNext, setAutoplayNext] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [fitMode, setFitMode] = useState<"contain" | "cover">("contain");
  const [cleanMode, setCleanMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsControlsVisible, setFsControlsVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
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
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      setAutoplayNext(window.localStorage.getItem("heika-video-autoplay") === "1");
      const savedSpeed = Number(window.localStorage.getItem("heika-video-speed") || 1);
      if (SPEED_OPTIONS.includes(savedSpeed as (typeof SPEED_OPTIONS)[number])) setPlaybackSpeed(savedSpeed);
      if (window.localStorage.getItem("heika-video-fit") === "cover") setFitMode("cover");
      if (window.localStorage.getItem("heika-video-muted") === "1") setMuted(true);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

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
  }, [activeIndex]);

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
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2400);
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
    if (initialItems.length > 0) hydrateFromFeed(initialItems);
  }, [initialItems, hydrateFromFeed]);

  const handleBack = useCallback(() => {
    const fallback = fromPage === "mine" ? "/?tab=mine" : "/?tab=discover";
    goBack(router, fallback);
  }, [fromPage, router]);

  useEffect(() => {
    if (!streamPrefsReady) return;
    let alive = true;
    const params = new URLSearchParams();
    if (startId) params.set("startId", startId);
    params.set("mode", streamPrefs.mode);
    params.set("videoRatio", String(streamPrefs.videoRatio));
    setLoading(true);
    void publicRequest<{ items?: VideoFeedItem[]; viewerId?: string | null }>(`/api/v1/posts/video-feed?${params.toString()}`)
      .then((res) => {
        if (!alive) return;
        setViewerId(res?.viewerId ?? null);
        const rawList = res?.items || [];
        const list = streamPrefs.mode === "article"
          ? rawList.filter((it) => it.itemKind === "article" && !it.videoUrl)
          : rawList;
        setItems(list);
        if (list.length > 0) hydrateFromFeed(list);
        setActiveIndex(0);
        if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [startId, streamPrefsReady, streamPrefs.mode, streamPrefs.videoRatio, hydrateFromFeed]);

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !el.clientHeight) return;
    const next = Math.round(el.scrollTop / el.clientHeight);
    // 允许滑到末尾「当前已刷完」占位页（index === items.length）
    const clamped = Math.max(0, Math.min(items.length, next));
    if (clamped !== activeIndex) setActiveIndex(clamped);
  }, [activeIndex, items.length]);

  const autoMutedToastShownRef = useRef(false);

  useEffect(() => {
    items.forEach((item, idx) => {
      const el = videoRefs.current[item.id];
      const audioEl = audioRefs.current[item.id];
      if (el) {
        if (idx === activeIndex && !pausedMap[item.id] && item.itemKind !== "article") {
          el.muted = muted;
          el.volume = volume > 0 ? volume : 0.85;
          el.playbackRate = speed2xId === item.id ? 2 : playbackSpeed;
          void el.play().catch(() => {
            el.muted = true;
            setMuted(true);
            if (!autoMutedToastShownRef.current) {
              autoMutedToastShownRef.current = true;
              showToast("浏览器限制自动播放声音，点右上角喇叭开启");
            }
            void el.play().catch(() => {});
          });
        } else {
          el.pause();
        }
      }
      if (audioEl) {
        if (idx === activeIndex && !pausedMap[item.id] && item.itemKind === "article" && item.bgmUrl) {
          audioEl.muted = muted;
          audioEl.volume = volume > 0 ? volume : 0.7;
          void audioEl.play().catch(() => {
            if (!autoMutedToastShownRef.current) {
              autoMutedToastShownRef.current = true;
              showToast("点一下屏幕或右上角喇叭开启背景音乐");
            }
          });
        } else {
          audioEl.pause();
        }
      }
    });
  }, [activeIndex, items, muted, volume, pausedMap, speed2xId, playbackSpeed, showToast]);

  const scrollToIndex = useCallback((targetIdx: number) => {
    const el = scrollerRef.current;
    if (!el || !el.clientHeight) return;
    const clamped = Math.max(0, Math.min(items.length, targetIdx));
    el.scrollTo({ top: clamped * el.clientHeight, behavior: "smooth" });
    setActiveIndex(clamped);
  }, [items.length]);

  const togglePlay = useCallback((id: string) => {
    const el = videoRefs.current[id];
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
      setPausedMap((prev) => ({ ...prev, [id]: false }));
    } else {
      el.pause();
      setPausedMap((prev) => ({ ...prev, [id]: true }));
    }
  }, []);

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
      const res = await cloudRequest("/api/v1/creator-follows", { creatorId: aid }, "POST") as { following?: boolean; data?: { following?: boolean } } | null;
      if (res === null) {
        setFollowMap((p) => ({ ...p, [aid]: prev }));
        showToast("请先登录后再关注");
        return;
      }
      const confirmed = Boolean(res?.data?.following ?? res?.following);
      setFollowMap((p) => ({ ...p, [aid]: confirmed }));
      if (confirmed) {
        setJustFollowedMap((p) => ({ ...p, [aid]: true }));
        window.setTimeout(() => {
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
      window.setTimeout(() => {
        delete followBusyRef.current[aid];
      }, 360);
    }
  }, [followMap, showToast, viewerId]);

  const openDrawer = useCallback(async (item: VideoFeedItem) => {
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
    window.setTimeout(() => {
      const el = document.getElementById(`vf-comment-${found.id}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    window.setTimeout(() => {
      setHighlightedCommentId((cur) => (cur === found.id ? null : cur));
    }, 1800);
  }, [targetCommentId, drawerItem, commentsLoading, comments, showToast]);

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
    const { comment } = forwardComment;
    try {
      const res = await cloudFetch("/api/v1/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          resourceType: "comment",
          resourceId: comment.id,
          note: "",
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
  }, [forwardComment, quickSendingId, showToast]);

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

  const extractFirstLink = (body: string): string | null => {
    const m = body.match(/https?:\/\/[^\s)>"']+/i);
    return m ? m[0] : null;
  };

  // 稳定分享 payload，防止无关重渲染引起 SharePanel 弹跳或重置联系人
  const sharePayload = useMemo(() => {
    if (!shareItem) return null;
    const shareUrl = typeof window !== "undefined"
      ? `${window.location.origin}/videos?start=${encodeURIComponent(shareItem.clientId ?? shareItem.id)}`
      : `https://heika.cloud/videos?start=${encodeURIComponent(shareItem.clientId ?? shareItem.id)}`;
    return {
      title: shareItem.title || "黑卡视频",
      blurb: shareItem.body.slice(0, 80),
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
    const nextMuted = !muted;
    const targetVol = !nextMuted && volume <= 0.05 ? 0.85 : volume;
    if (!nextMuted && volume <= 0.05) {
      setVolume(targetVol);
      try { window.localStorage.setItem("heika-video-vol", String(targetVol)); } catch { /* ignore */ }
    }
    setMuted(nextMuted);
    try { window.localStorage.setItem("heika-video-muted", nextMuted ? "1" : "0"); } catch { /* ignore */ }
    // 必须在用户点击手势的同步调用栈内直接取消静音并触发 play()，否则浏览器仍会拦截声音
    const curItem = items[activeIndex];
    const el = curItem ? videoRefs.current[curItem.id] : null;
    if (el) {
      el.muted = nextMuted;
      if (!nextMuted) {
        el.volume = targetVol;
        void el.play().catch(() => {});
      }
    }
  }, [muted, volume, items, activeIndex]);

  const handleVolumeChange = useCallback((nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    try { window.localStorage.setItem("heika-video-vol", String(clamped)); } catch { /* ignore */ }
    if (clamped === 0 && !muted) {
      setMuted(true);
      try { window.localStorage.setItem("heika-video-muted", "1"); } catch { /* ignore */ }
    } else if (clamped > 0 && muted) {
      setMuted(false);
      try { window.localStorage.setItem("heika-video-muted", "0"); } catch { /* ignore */ }
    }
    const curItem = items[activeIndex];
    const el = curItem ? videoRefs.current[curItem.id] : null;
    if (el) {
      el.volume = clamped;
      el.muted = clamped === 0;
      if (clamped > 0 && el.paused) {
        void el.play().catch(() => {});
      }
    }
  }, [items, activeIndex, muted]);

  // 桌面端键盘快捷键：↑/↓ 或 J/K 切视频，空格暂停/播放，M 静音，F 全屏，C 评论侧栏，Esc 关闭
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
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
        if (drawerItem && drawerItem.id === curItem.id) {
          setDrawerItem(null);
        } else {
          void openDrawer(curItem);
        }
      } else if (e.key === "Escape") {
        if (forwardComment) setForwardComment(null);
        else if (moreItem) setMoreItem(null);
        else if (shareItem) setShareItem(null);
        else if (drawerItem) setDrawerItem(null);
        else if (cleanMode) setCleanMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items, activeIndex, scrollToIndex, togglePlay, toggleMute, toggleFullscreen, drawerItem, openDrawer, forwardComment, moreItem, shareItem, cleanMode]);

  const activeArticleHref = items[activeIndex]
    ? `/p/${encodeURIComponent(String(items[activeIndex].clientId ?? items[activeIndex].id))}?view=article`
    : "/?tab=discover";

  return (
    <div
      ref={rootRef}
      className={`vf-root${isFullscreen ? " is-fullscreen" : ""}${isFullscreen && !fsControlsVisible ? " is-fs-hud-hidden" : ""}${cleanMode ? " is-clean" : ""}${speed2xId ? " is-holding-2x" : ""}${drawerItem ? " has-desktop-drawer" : ""}`}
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
            <Link href={activeArticleHref} className="vf-topbar-tab" onClick={(e) => e.stopPropagation()}>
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
            <button
              type="button"
              className="vf-desktop-chip"
              title="切换倍速"
              onClick={cyclePlaybackSpeed}
            >
              {playbackSpeed}×
            </button>
            <div className="vf-desktop-vol">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label="音量"
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
              />
            </div>
            <button
              type="button"
              className="vf-glass-circle"
              aria-label={isFullscreen ? "退出全屏 (F)" : "全屏 (F)"}
              title={isFullscreen ? "退出全屏 (F)" : "全屏 (F)"}
              onClick={() => void toggleFullscreen()}
            >
              {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </div>
          <button
            type="button"
            className="vf-glass-circle"
            aria-label={muted ? "取消静音" : "静音"}
            title={muted ? "取消静音 (M)" : "静音 (M)"}
            onClick={(e) => {
              e.stopPropagation();
              toggleMute();
            }}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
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

      {zoom > 1.02 && (
        <button
          type="button"
          className="vf-zoom-reset"
          onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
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
          <Link href="/?tab=discover" className="soft-button">返回发现</Link>
        </div>
      ) : (
        <div
          ref={scrollerRef}
          className={`vf-scroller${zoom > 1.02 ? " is-zoomed" : ""}`}
          onScroll={handleScroll}
        >
          {items.map((item, idx) => {
            const shouldMountVideo = Math.abs(idx - activeIndex) <= 1;
            const isPaused = Boolean(pausedMap[item.id]);
            const liked = Boolean(likedMap[item.id]);
            const saved = Boolean(savedMap[item.id]);
            const isSelf = Boolean(viewerId && viewerId === item.authorId);
            const following = Boolean(item.authorId && followMap[item.authorId]);
            const firstLink = extractFirstLink(item.body);
            const bodyExpanded = Boolean(expandedBodyMap[item.id]);
            const hasLongBody = item.body && item.body.trim() !== item.title.trim();
            const articleHref = `/p/${encodeURIComponent(String(item.clientId ?? item.id))}?view=article`;
            const likeShown = Math.max(0, item.likeCount + (likeDeltaMap[item.id] || 0));
            const saveShown = Math.max(0, item.bookmarkCount + (saveDeltaMap[item.id] || 0));
            const commentShown = Math.max(0, item.commentCount + (commentDeltaMap[item.id] || 0));
            const primaryApp = linkedAppsOf(item)[0] || null;

            return (
              <section key={item.id} className="vf-slide" aria-label={item.title || "视频"}>
                {item.posterUrl && (
                  <img src={item.posterUrl} alt="" className="vf-ambient" aria-hidden="true" />
                )}

                {/* 底层舞台：图文为上下分体（多图横滑画廊 + 可滚动完整正文），视频维持原互动舞台 */}
                {item.itemKind === "article" ? (() => {
                  const imgs = Array.from(new Set(
                    (item.images && item.images.length ? item.images : (item.posterUrl ? [item.posterUrl] : [])).filter(Boolean),
                  ));
                  const imgIdx = Math.min(Math.max(0, articleImgIdxMap[item.id] || 0), Math.max(0, imgs.length - 1));
                  const paragraphs = articleParagraphs(item.body);
                  const syncFade = (el: HTMLDivElement | null) => {
                    if (!el) return;
                    const hasTop = el.scrollTop > 6;
                    const hasMore = el.scrollHeight - el.scrollTop - el.clientHeight > 6;
                    el.classList.toggle("has-top", hasTop);
                    el.classList.toggle("has-more", hasMore);
                    if (!hasMore && idx === activeIndex && streamPrefs.pacePredict) {
                      if (articleEnterRef.current?.id === item.id && !articleEnterRef.current.hitBottomAt) {
                        articleEnterRef.current.hitBottomAt = Date.now();
                      }
                      if (!liked && !saved) scheduleEndPrompt(item.id);
                    }
                  };
                  const handleArticleDoubleTap = (e: React.MouseEvent) => {
                    e.stopPropagation();
                    const target = e.target as HTMLElement | null;
                    if (target?.closest("a, button, audio, input, label")) return;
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
                  const showPaceBar = Boolean(streamPrefs.pacePredict) && Boolean(endPromptMap[item.id]) && (!liked || !saved);
                  return (
                    <div className={`vf-article-stage${imgs.length ? "" : " is-text-only"}`} onClick={handleArticleDoubleTap}>
                      {heartPulseKey?.id === item.id && (
                        <span key={heartPulseKey.seq} className="vf-dbl-heart" aria-hidden="true">
                          <Heart size={64} fill="currentColor" strokeWidth={0} />
                        </span>
                      )}
                      {imgs.length > 0 && (
                        <div className="vf-article-gallery-wrap">
                          <div
                            ref={(el) => { articleCarouselRefs.current[item.id] = el; }}
                            className="vf-article-carousel"
                            onScroll={(e) => {
                              const box = e.currentTarget;
                              if (!box.clientWidth) return;
                              const nextIdx = Math.round(box.scrollLeft / box.clientWidth);
                              if (nextIdx !== (articleImgIdxMap[item.id] || 0)) {
                                setArticleImgIdxMap((prev) => ({ ...prev, [item.id]: nextIdx }));
                              }
                            }}
                          >
                            {imgs.map((imgUrl, i) => (
                              <button
                                key={`${item.id}-img-${i}`}
                                type="button"
                                className="vf-article-slide-btn"
                                aria-label={`查看第 ${i + 1} 张图片（共 ${imgs.length} 张）`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openMediaViewer({
                                    items: imgs.map((url) => ({
                                      url,
                                      type: "image" as const,
                                      title: item.title,
                                      authorName: item.authorName,
                                    })),
                                    index: i,
                                    group: `vf-article-${item.id}`,
                                  });
                                }}
                              >
                                <img src={imgUrl} alt={`${item.title} ${i + 1}`} className="vf-article-img" loading="lazy" decoding="async" />
                              </button>
                            ))}
                          </div>
                          {imgs.length > 1 && (
                            <>
                              <span className="vf-article-counter" aria-hidden="true">
                                {imgIdx + 1} / {imgs.length}
                              </span>
                              <div className="vf-article-dots" onClick={(e) => e.stopPropagation()}>
                                {imgs.map((_u, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    className={i === imgIdx ? "is-active" : ""}
                                    aria-label={`切换到第 ${i + 1} 张`}
                                    onClick={() => {
                                      const box = articleCarouselRefs.current[item.id];
                                      if (box) box.scrollTo({ left: i * box.clientWidth, behavior: "smooth" });
                                      setArticleImgIdxMap((prev) => ({ ...prev, [item.id]: i }));
                                    }}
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
                            <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                              @{item.authorName}
                            </Link>
                            <span className="vf-article-badge">
                              <BookOpen size={11} aria-hidden="true" /> 图文
                            </span>
                            {item.bgmUrl && (
                              <>
                                <audio
                                  ref={(el) => { audioRefs.current[item.id] = el; }}
                                  src={item.bgmUrl}
                                  loop
                                  preload="metadata"
                                />
                                <button
                                  type="button"
                                  className="vf-article-bgm"
                                  aria-label={isPaused ? "播放背景音乐" : "暂停背景音乐"}
                                  onClick={() => {
                                    const a = audioRefs.current[item.id];
                                    if (!a) return;
                                    if (a.paused) {
                                      void a.play().catch(() => {});
                                      setPausedMap((prev) => ({ ...prev, [item.id]: false }));
                                    } else {
                                      a.pause();
                                      setPausedMap((prev) => ({ ...prev, [item.id]: true }));
                                    }
                                  }}
                                >
                                  <Music size={11} aria-hidden="true" />
                                  <span>{item.bgmTitle || "背景音乐"}</span>
                                  {isPaused ? <Play size={10} fill="currentColor" /> : <Pause size={10} fill="currentColor" />}
                                </button>
                              </>
                            )}
                          </div>
                          <h2>{item.title}</h2>
                        </div>

                        <div className="vf-article-scroll-wrap">
                          <div
                            ref={syncFade}
                            className="vf-article-scroll"
                            onScroll={(e) => syncFade(e.currentTarget)}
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
                              // 两段式手势隔离：只有手指落下前就已经停在顶/底边缘，才放行给外层翻页；避免中途滑到底误翻下一篇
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

                            {item.topics.length > 0 && (
                              <div className="vf-topics vf-article-topics">
                                {item.topics.map((t) => (
                                  <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                                ))}
                              </div>
                            )}

                            {item.seriesId && item.seriesTitle && (
                              <Link href={`/series/${encodeURIComponent(item.seriesId)}`} className="vf-series-pill">
                                <Layers size={12} />
                                <span>合集 · {item.seriesTitle}</span>
                              </Link>
                            )}

                            {primaryApp ? (
                              <Link href={`/apps/${encodeURIComponent(primaryApp.slug)}`} className="vf-attach-bar">
                                {primaryApp.iconUrl && (
                                  <img src={primaryApp.iconUrl} alt="" className="vf-attach-icon" />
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

                            <div className="vf-article-foot">
                              <Link href={articleHref} className="vf-article-read-btn">
                                查看原文章详情 ↗
                              </Link>
                            </div>
                          </div>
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
                <div
                  className="vf-stage"
                  style={idx === activeIndex && (zoom > 1.01 || pan.x !== 0 || pan.y !== 0)
                    ? { transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: "center center" }
                    : undefined}
                  onWheel={(e) => {
                    if (idx !== activeIndex || (!e.ctrlKey && !isFullscreen && zoom <= 1.01)) return;
                    e.preventDefault();
                    const next = Math.max(1, Math.min(3, zoom + (e.deltaY < 0 ? 0.25 : -0.25)));
                    setZoom(next);
                    if (next <= 1.01) setPan({ x: 0, y: 0 });
                  }}
                  onTouchStart={(e) => {
                    if (idx !== activeIndex) return;
                    if (e.touches.length === 2) {
                      clearLongPress();
                      const dx = e.touches[0].clientX - e.touches[1].clientX;
                      const dy = e.touches[0].clientY - e.touches[1].clientY;
                      pinchStartRef.current = { dist: Math.hypot(dx, dy) || 1, zoom };
                    } else if (e.touches.length === 1 && zoom > 1.02) {
                      panStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, px: pan.x, py: pan.y };
                    }
                  }}
                  onTouchMove={(e) => {
                    if (idx !== activeIndex) return;
                    if (e.touches.length === 2 && pinchStartRef.current) {
                      const dx = e.touches[0].clientX - e.touches[1].clientX;
                      const dy = e.touches[0].clientY - e.touches[1].clientY;
                      const next = Math.max(1, Math.min(3, pinchStartRef.current.zoom * (Math.hypot(dx, dy) / pinchStartRef.current.dist)));
                      setZoom(next);
                      if (next <= 1.02) setPan({ x: 0, y: 0 });
                    } else if (e.touches.length === 1 && zoom > 1.02 && panStartRef.current) {
                      const maxPan = 180 * (zoom - 1);
                      const nx = Math.max(-maxPan, Math.min(maxPan, panStartRef.current.px + (e.touches[0].clientX - panStartRef.current.x)));
                      const ny = Math.max(-maxPan, Math.min(maxPan, panStartRef.current.py + (e.touches[0].clientY - panStartRef.current.y)));
                      setPan({ x: nx, y: ny });
                    }
                  }}
                  onTouchEnd={() => {
                    pinchStartRef.current = null;
                    panStartRef.current = null;
                  }}
                  onPointerDown={(e) => { if (zoom <= 1.02) onStagePointerDown(item.id, e); }}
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
                        <img src={item.posterUrl} alt="" className="vf-video vf-poster-under" aria-hidden="true" />
                      )}
                      <AdaptiveFeedVideo
                        item={item}
                        active={idx === activeIndex}
                        preloadMode={idx === activeIndex || idx === activeIndex + 1 ? "auto" : "metadata"}
                        muted={muted}
                        loop={!autoplayNext}
                        fitMode={fitMode}
                        onResumeToast={(sec) => showToast(`已恢复至 ${fmtTime(sec)}`)}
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
                    <img src={item.posterUrl} alt={item.title} className="vf-video" />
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
                )}

                {/* 右侧竖排极简操作栏（对标抖音：大头像 + 黑卡关注按钮 + 纯图标 + 「更多」） */}
                <aside className="vf-rail" aria-label="视频操作">
                  <div className="vf-avatar-slot">
                    <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-avatar-wrap" aria-label={item.authorName}>
                      {item.authorAvatar ? (
                        <img src={item.authorAvatar} alt={item.authorName} />
                      ) : (
                        <span>{item.authorName.slice(0, 1)}</span>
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

                {/* 左下角信息区与进度条：仅视频模式显示，图文已在上下分体卡片中完整呈现 */}
                {item.itemKind !== "article" && (
                  <>
                <div className="vf-meta">
                  <Link href={`/u/${encodeURIComponent(item.authorId)}`} className="vf-author">
                    @{item.authorName}
                  </Link>
                  <div className="vf-title-row">
                    <strong>{item.title}</strong>
                  </div>
                  {hasLongBody && (
                    <div className={`vf-body-preview${bodyExpanded ? " is-expanded" : ""}`}>
                      <p>{item.body}</p>
                      <div className="vf-body-actions">
                        <button
                          type="button"
                          onClick={() => setExpandedBodyMap((p) => ({ ...p, [item.id]: !p[item.id] }))}
                        >
                          {bodyExpanded ? "收起" : "展开"}
                        </button>
                        <Link href={articleHref}>详情 ↗</Link>
                      </div>
                    </div>
                  )}
                  {!hasLongBody && (
                    <div className="vf-body-actions">
                      <Link href={articleHref}>查看详情 ↗</Link>
                    </div>
                  )}
                  {item.topics.length > 0 && (
                    <div className="vf-topics">
                      {item.topics.map((t) => (
                        <Link key={t} href={`/topic/${encodeURIComponent(t)}`}>#{t}</Link>
                      ))}
                    </div>
                  )}

                  {item.seriesId && item.seriesTitle && (
                    <Link href={`/series/${encodeURIComponent(item.seriesId)}`} className="vf-series-pill">
                      <Layers size={12} />
                      <span>合集 · {item.seriesTitle}</span>
                    </Link>
                  )}

                  {primaryApp ? (
                    <Link href={`/apps/${encodeURIComponent(primaryApp.slug)}`} className="vf-attach-bar">
                      {primaryApp.iconUrl && (
                        <img src={primaryApp.iconUrl} alt="" className="vf-attach-icon" />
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

                {/* 独立进度条（内部监听 timeupdate，避免父组件高频重绘） */}
                <VideoProgressBar
                  videoMapRef={videoRefs}
                  itemId={item.id}
                  active={idx === activeIndex}
                  isPaused={isPaused}
                  onTogglePlay={() => togglePlay(item.id)}
                />
                  </>
                )}
              </section>
            );
          })}

          {/* 末尾占位页：滑到最后一个内容后继续滑动 → 提示「当前已刷完」 */}
          {streamAd && (
            <section className="vf-slide vf-ad-slide" aria-label="推广内容">
              <div className="vf-ad-card">
                <span className="vf-ad-tag">推广</span>
                {streamAd.image && <img src={streamAd.image} alt="" className="vf-ad-cover" />}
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
              <p>已看完本轮 {items.length} 条视频</p>
              <div className="vf-end-actions">
                <button type="button" className="vf-end-btn is-primary" onClick={replayFromTop}>
                  <RotateCcw size={14} />
                  <span>从头再看</span>
                </button>
                <Link href="/?tab=discover" className="vf-end-btn">
                  返回发现
                </Link>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* 纯净评论抽屉：桌面端右侧 400px 侧栏滑出，移动端底部抽屉 */}
      {drawerItem && typeof document !== "undefined" && createPortal(
        <div
          className="vf-drawer-backdrop vf-comment-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="评论"
          onClick={(e) => { if (e.target === e.currentTarget) setDrawerItem(null); }}
        >
          <div className="vf-drawer hk-jelly-expand">
            <header className="vf-drawer-head">
              <strong>评论 ({Math.max(comments.length, drawerItem.commentCount + (commentDeltaMap[drawerItem.id] || 0))})</strong>
              <button type="button" className="vf-drawer-close" aria-label="关闭" onClick={() => setDrawerItem(null)}>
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
                      onClick={() => setDrawerItem(null)}
                    >
                      <span className="vf-resource-icon">
                        {app.iconUrl ? <img src={app.iconUrl} alt="" /> : app.name.slice(0, 1)}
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
                          {avatar ? <img src={avatar} alt="" /> : name.slice(0, 1)}
                        </span>
                        <div className="vf-comment-content">
                          <div className="vf-comment-meta">
                            <strong>{name}</strong>
                            {(c.isAuthor || (drawerItem?.authorId && commentAuthorId === drawerItem.authorId)) && <span className="vf-author-badge">作者</span>}
                            {isPinned && <span className="vf-pin-badge">作者置顶</span>}
                            {c.authorLiked && <span className="vf-author-liked-badge"><Heart size={10} fill="currentColor" />作者赞过</span>}
                            <span>{new Date(c.created_at).toLocaleDateString("zh-CN")}</span>
                          </div>
                          <p>{c.body}</p>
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
                                      {rAvatar ? <img src={rAvatar} alt="" /> : rName.slice(0, 1)}
                                    </span>
                                    <div className="vf-comment-content">
                                      <div className="vf-comment-meta">
                                        <strong>{rName}</strong>
                                        {(r.isAuthor || (drawerItem?.authorId && rAuthorId === drawerItem.authorId)) && <span className="vf-author-badge">作者</span>}
                                        {r.authorLiked && <span className="vf-author-liked-badge"><Heart size={10} fill="currentColor" />作者赞过</span>}
                                        <span>{new Date(r.created_at).toLocaleDateString("zh-CN")}</span>
                                      </div>
                                      <p>{r.body}</p>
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
              <input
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
        document.body,
      )}

      {/* 单条评论转发给好友面板 */}
      {forwardComment && typeof document !== "undefined" && createPortal(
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
                      {contact.avatar_url ? <img src={contact.avatar_url} alt="" /> : contact.nickname.slice(0, 1)}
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
        document.body,
      )}

      {/* 抖音式「更多」面板：最近好友 + 分享 / 小窗 / 复制链接 / 查看详情 */}
      {moreItem && typeof document !== "undefined" && createPortal(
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
                      {contact.avatar_url ? <img src={contact.avatar_url} alt="" /> : contact.nickname.slice(0, 1)}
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
        document.body,
      )}

      {/* 评论「更多」悬浮菜单通过 Portal 脱离滚动容器渲染，彻底防裁切 */}
      {openCommentMenuId && commentMenuAnchor && drawerItem && typeof document !== "undefined" && createPortal(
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
        document.body,
      )}

      {/* 官方 SharePanel 通过 Portal 渲染至 document.body，彻底避免弹跳闪烁 */}
      {shareItem && sharePayload && typeof document !== "undefined" && createPortal(
        <div className="vf-share-portal">
          <SharePanel
            open={true}
            target={{ type: "post", id: shareItem.id }}
            payload={sharePayload}
            onClose={closeShare}
            onNotice={showToast}
          />
        </div>,
        document.body,
      )}

      {streamPrefsOpen && typeof document !== "undefined" && createPortal(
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
        document.body,
      )}

      {toast && <div className="vf-toast" role="status">{toast}</div>}
    </div>
  );
}
