"use client";

/**
 * 轻量级 Web Audio API 动态响度均衡（DynamicsCompressorNode + 柔和 GainNode）。
 *
 * 安全策略（严禁把未授权跨域媒体变为静音）：
 * 1. 仅在 AudioContext 已存在且处于 running 状态（用户手势后）时才调用 createMediaElementSource，
 *    避免浏览器自动播放限制下把正常播放的视频/音频路由进 suspended context 导致静音。
 * 2. 对于 http(s) 媒体资源（包括 `/api/v1/media?...&redirect=1` 302 跳转到跨域签名地址），
 *    仅在元素显式设置了 `crossOrigin === "anonymous"` 时才挂载；否则跳过并保持原生直播。
 * 3. `blob:`（如 hls.js MediaSource，底层分片已通过 CORS XHR 获取）和 `data:` 源可安全挂载。
 * 4. 所有 Web Audio 调用均包裹 try/catch，任何异常自动无感回落至原生媒体播放。
 */

type AudioChain = {
  source: MediaElementAudioSourceNode;
  compressor: DynamicsCompressorNode;
  gain: GainNode;
  enabled: boolean;
};

let sharedCtx: AudioContext | null = null;
const attachedMap = new WeakMap<HTMLMediaElement, AudioChain>();

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { webkitAudioContext?: new () => AudioContext };
  return window.AudioContext || win.webkitAudioContext || null;
}

function getOrCreateContext(): AudioContext | null {
  if (sharedCtx && sharedCtx.state !== "closed") return sharedCtx;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function resumeAudioNormalizeContext(): boolean {
  const ctx = getOrCreateContext();
  if (!ctx) return false;
  if (ctx.state === "running") return true;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  return false;
}

export function canSafelyNormalizeElement(el: HTMLMediaElement | null): boolean {
  if (!el || typeof window === "undefined") return false;
  if (!getAudioContextConstructor()) return false;
  const src = el.currentSrc || el.getAttribute("src") || "";
  if (!src) return false;
  if (src.startsWith("blob:") || src.startsWith("data:")) return true;
  return el.crossOrigin === "anonymous";
}

function routeChain(ctx: AudioContext, chain: AudioChain, enabled: boolean) {
  try {
    chain.source.disconnect();
    chain.compressor.disconnect();
    chain.gain.disconnect();
    if (enabled) {
      chain.source.connect(chain.compressor);
      chain.compressor.connect(chain.gain);
      chain.gain.connect(ctx.destination);
    } else {
      chain.source.connect(ctx.destination);
    }
    chain.enabled = enabled;
  } catch {
    // 若重连异常，尽可能直连目标以保证有声
    try {
      chain.source.connect(ctx.destination);
    } catch {
      /* ignore */
    }
  }
}

export function applyAudioNormalize(el: HTMLMediaElement | null, enabled: boolean): boolean {
  if (!el) return false;

  const existing = attachedMap.get(el);
  if (existing) {
    const ctx = getOrCreateContext();
    if (!ctx) return false;
    if (existing.enabled !== enabled) {
      routeChain(ctx, existing, enabled);
    }
    return enabled;
  }

  // 未挂载时若关闭均衡，完全不介入原生播放管线
  if (!enabled) return false;

  // CORS 安全校验，防止跨域 tainted 静音
  if (!canSafelyNormalizeElement(el)) return false;

  const ctx = getOrCreateContext();
  if (!ctx || ctx.state !== "running") return false;

  try {
    const source = ctx.createMediaElementSource(el);
    const compressor = ctx.createDynamicsCompressor();
    // 温和的短视频/BGM 响度均衡参数：压制爆音、抬升偏小素材、减少抽吸感
    compressor.threshold.setValueAtTime(-22, ctx.currentTime);
    compressor.knee.setValueAtTime(20, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.008, ctx.currentTime);
    compressor.release.setValueAtTime(0.2, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1.25, ctx.currentTime);

    const chain: AudioChain = { source, compressor, gain, enabled: false };
    routeChain(ctx, chain, true);
    attachedMap.set(el, chain);
    return true;
  } catch {
    return false;
  }
}
