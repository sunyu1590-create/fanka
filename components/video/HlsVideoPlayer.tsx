"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { VideoFeedItem } from "@/app/api/v1/posts/video-feed/route";
import { applyAudioNormalize } from "./audioNormalize";

export type HlsVideoPlayerProps = {
  item: VideoFeedItem;
  active: boolean;
  preloadMode: "auto" | "metadata" | "none";
  muted: boolean;
  loop: boolean;
  fitMode: "contain" | "cover";
  normalizeAudio: boolean;
  getSavedPosition?: (id: string) => number | null;
  onEnded: () => void;
  onResumeToast?: (sec: number) => void;
  registerRef: (el: HTMLVideoElement | null) => void;
};

/**
 * 自适应 HLS 播放器（hls.js / Safari 原生 HLS），
 * 在异常或不支持环境下自动无感回落至直签 faststart MP4，并支持安全的 Web Audio 响度均衡。
 */
export const HlsVideoPlayer = memo(function HlsVideoPlayer({
  item,
  active,
  preloadMode,
  muted,
  loop,
  fitMode,
  normalizeAudio,
  getSavedPosition,
  onEnded,
  onResumeToast,
  registerRef,
}: HlsVideoPlayerProps) {
  const localRef = useRef<HTMLVideoElement | null>(null);
  const resumedRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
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
          maxBufferLength: activeRef.current ? 10 : 4,
          maxMaxBufferLength: 20,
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
  }, [item.hlsUrl, item.videoUrl, forceMp4]);

  // muted prop 变更时同步到底层 video 元素（不销毁重建 HLS 实例）
  useEffect(() => {
    const video = localRef.current;
    if (video) video.muted = muted;
  }, [muted]);

  // 滑回已加载元数据的长视频时恢复内存播放进度（若仍在 10 条以内）
  useEffect(() => {
    if (!active) {
      resumedRef.current = false;
      return;
    }
    const video = localRef.current;
    if (!video || resumedRef.current || video.readyState < 1) return;
    if (!Number.isFinite(video.duration) || video.duration < 30) return;
    const saved = getSavedPosition?.(item.id) ?? null;
    if (saved && saved >= 3 && saved < video.duration - 4) {
      resumedRef.current = true;
      try {
        video.currentTime = saved;
      } catch {
        /* ignore */
      }
      onResumeToast?.(saved);
    }
  }, [active, item.id, getSavedPosition, onResumeToast]);

  // 安全挂载/切换 Web Audio 响度均衡（内部自带 CORS 与 AudioContext.state 守卫）
  useEffect(() => {
    if (!active) return;
    const video = localRef.current;
    if (!video) return;
    applyAudioNormalize(video, normalizeAudio);
  }, [active, normalizeAudio, hasFrame, item.hlsUrl, item.videoUrl, forceMp4]);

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
          const saved = getSavedPosition?.(item.id) ?? null;
          if (saved && saved >= 3 && saved < v.duration - 4) {
            resumedRef.current = true;
            try {
              v.currentTime = saved;
            } catch {
              /* ignore */
            }
            onResumeToast?.(saved);
          }
        }
      }}
      onLoadedData={() => setHasFrame(true)}
      onCanPlay={() => setHasFrame(true)}
      onPlay={() => {
        if (active && localRef.current) {
          applyAudioNormalize(localRef.current, normalizeAudio);
        }
      }}
      onEnded={onEnded}
      className={`vf-video${hasFrame ? " is-ready" : ""}${fitMode === "cover" ? " is-cover" : ""}`}
    />
  );
});

export default HlsVideoPlayer;
