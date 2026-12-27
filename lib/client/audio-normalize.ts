"use client";

/**
 * 零依赖 Web Audio 实时响度归一化辅助（用于存量未经过服务端 loudnorm 的 <audio>/<video>）：
 * - 通过共享 AudioContext + DynamicsCompressorNode（轻柔限幅/压限）+ GainNode 平衡不同作品音量差异；
 * - 严格 CORS 污染检测：跨域资源未显式声明 crossOrigin="anonymous"/"use-credentials" 时绝不挂载，避免浏览器静音；
 * - 使用 WeakMap<HTMLMediaElement, ...> 跟踪连接状态，重复调用绝不抛出 InvalidStateError。
 */

export type LoudnessNormalizerOptions = {
  threshold?: number;
  knee?: number;
  ratio?: number;
  attack?: number;
  release?: number;
  gain?: number;
};

export type LoudnessNormalizerStatus = {
  attached: boolean;
  enabled: boolean;
  reason?: "ssr" | "unsupported" | "cors-unsafe" | "error";
};

type NormalizerEntry = {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  compressor: DynamicsCompressorNode;
  gainNode: GainNode;
  enabled: boolean;
};

const DEFAULT_OPTS: Required<LoudnessNormalizerOptions> = {
  threshold: -18,
  knee: 20,
  ratio: 3.5,
  attack: 0.01,
  release: 0.18,
  gain: 1.0,
};

const elementRegistry = new WeakMap<HTMLMediaElement, NormalizerEntry>();
let sharedAudioContext: AudioContext | null = null;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function getOrCreateSharedContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

/**
 * 判断媒体元素是否可以安全接入 Web Audio，而不会因 CORS 污染被浏览器静音。
 * 同源 URL、blob:/data: URL，或已显式设置 crossOrigin="anonymous"/"use-credentials" 的跨域 URL 视为安全。
 */
export function isElementCorsSafeForWebAudio(el: HTMLMediaElement): boolean {
  if (typeof window === "undefined") return false;
  const rawSrc = el.currentSrc || el.getAttribute("src") || el.src || "";
  if (!rawSrc) {
    // 尚未设置 src 时，仅在已显式配置 CORS 属性的情况下放行，避免后续赋值跨域源后被静音
    return el.crossOrigin === "anonymous" || el.crossOrigin === "use-credentials";
  }
  if (/^(blob:|data:)/i.test(rawSrc)) return true;
  if (el.crossOrigin === "anonymous" || el.crossOrigin === "use-credentials") return true;
  try {
    const resolved = new URL(rawSrc, window.location.href);
    return resolved.origin === window.location.origin;
  } catch {
    return false;
  }
}

function wireGraph(entry: NormalizerEntry, enabled: boolean): void {
  try {
    entry.source.disconnect();
  } catch {
    /* ignore */
  }
  try {
    entry.compressor.disconnect();
  } catch {
    /* ignore */
  }
  try {
    entry.gainNode.disconnect();
  } catch {
    /* ignore */
  }
  if (enabled) {
    entry.source.connect(entry.compressor);
    entry.compressor.connect(entry.gainNode);
    entry.gainNode.connect(entry.ctx.destination);
  } else {
    entry.source.connect(entry.gainNode);
    entry.gainNode.connect(entry.ctx.destination);
  }
  entry.enabled = enabled;
}

/**
 * 为 <audio> 或 <video> 挂载（或切换）实时响度归一化节点。
 * - 重复调用安全幂等：已挂载元素仅动态切换旁路/压缩链路；
 * - 若遇到无 CORS 声明的跨域流，安全跳过并返回 { attached: false, reason: "cors-unsafe" }。
 */
export function attachLoudnessNormalizer(
  el: HTMLMediaElement | null | undefined,
  enabled = true,
  options?: LoudnessNormalizerOptions,
): LoudnessNormalizerStatus {
  if (!el || typeof window === "undefined") {
    return { attached: false, enabled: false, reason: "ssr" };
  }

  const existing = elementRegistry.get(el);
  if (existing) {
    try {
      // 若后续切到了非 CORS 跨域源且已连接，保持旁路避免额外失真；注意已接入的源本身依赖 CORS
      if (enabled && !isElementCorsSafeForWebAudio(el)) {
        wireGraph(existing, false);
        return { attached: true, enabled: false, reason: "cors-unsafe" };
      }
      if (options) {
        const merged = { ...DEFAULT_OPTS, ...options };
        existing.compressor.threshold.value = merged.threshold;
        existing.compressor.knee.value = merged.knee;
        existing.compressor.ratio.value = merged.ratio;
        existing.compressor.attack.value = merged.attack;
        existing.compressor.release.value = merged.release;
        existing.gainNode.gain.value = merged.gain;
      }
      if (existing.enabled !== enabled) {
        wireGraph(existing, enabled);
      }
      if (enabled && existing.ctx.state === "suspended") {
        void existing.ctx.resume().catch(() => {});
      }
      return { attached: true, enabled: existing.enabled };
    } catch {
      return { attached: true, enabled: false, reason: "error" };
    }
  }

  if (!enabled) {
    return { attached: false, enabled: false };
  }

  if (!isElementCorsSafeForWebAudio(el)) {
    return { attached: false, enabled: false, reason: "cors-unsafe" };
  }

  try {
    const ctx = getOrCreateSharedContext();
    if (!ctx) {
      return { attached: false, enabled: false, reason: "unsupported" };
    }

    const merged = { ...DEFAULT_OPTS, ...options };
    const source = ctx.createMediaElementSource(el);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = merged.threshold;
    compressor.knee.value = merged.knee;
    compressor.ratio.value = merged.ratio;
    compressor.attack.value = merged.attack;
    compressor.release.value = merged.release;

    const gainNode = ctx.createGain();
    gainNode.gain.value = merged.gain;

    const entry: NormalizerEntry = {
      ctx,
      source,
      compressor,
      gainNode,
      enabled: false,
    };
    elementRegistry.set(el, entry);
    wireGraph(entry, true);

    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    return { attached: true, enabled: true };
  } catch {
    return { attached: false, enabled: false, reason: "error" };
  }
}

/**
 * 旁路关闭指定元素的响度归一化（保留音频正常输出，不抛出异常）。
 */
export function detachLoudnessNormalizer(el: HTMLMediaElement | null | undefined): void {
  if (!el) return;
  const existing = elementRegistry.get(el);
  if (!existing) return;
  try {
    wireGraph(existing, false);
  } catch {
    /* ignore */
  }
}
