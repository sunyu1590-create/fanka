"use client";

/**
 * 浏览器端背景音乐校验与自动压缩（复用已安装的 mediabunny）：
 * - 输入限制：≤ 200 MB、≤ 10 分钟（600 秒）
 * - 输出目标：自动压制为 AAC (.m4a) ≤ 15 MB（动态计算码率，确保 10 分钟长音频也稳稳在 15MB 以内）
 * - 若浏览器不支持 WebCodecs AudioEncoder，则按 OfflineAudioContext 回退校验（仅原文件 ≤15MB 时直传）
 */

export const MAX_RAW_AUDIO_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_COMPRESSED_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_AUDIO_DURATION_SEC = 600; // 10 min
const TARGET_BUDGET_BYTES = 14.2 * 1024 * 1024; // 留 0.8MB 容器封装余量

export type AudioPrecompressResult = {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
  durationSec: number;
};

export function validateAudioInputMeta(file: { size: number; name?: string; type?: string }): string | null {
  if (!file.size || file.size <= 0) return "请选择有效的音频文件";
  if (file.size > MAX_RAW_AUDIO_BYTES) return "音频原文件不能超过 200 MB";
  const extOk = /\.(mp3|m4a|aac|wav|flac|ogg|opus|webm)$/i.test(file.name || "");
  const mimeOk = /^(audio\/|video\/webm)/i.test(file.type || "");
  if (!extOk && !mimeOk) return "仅支持 MP3 / M4A / AAC / WAV / FLAC / OGG / WebM 音频";
  return null;
}

export function computeTargetAudioBitrate(durationSec: number): number {
  const safeDuration = Math.max(1, durationSec);
  const budgetBps = Math.floor((TARGET_BUDGET_BYTES * 8) / safeDuration);
  return Math.max(48_000, Math.min(128_000, budgetBps));
}

function supportsWebCodecsAudio(): boolean {
  if (typeof window === "undefined") return false;
  return (
    typeof (window as unknown as { AudioEncoder?: unknown }).AudioEncoder === "function" &&
    typeof (window as unknown as { AudioDecoder?: unknown }).AudioDecoder === "function"
  );
}

async function probeDurationViaElement(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    const done = (sec: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(sec) && sec > 0 ? sec : 0);
    };
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
    audio.src = url;
    setTimeout(() => done(0), 6000);
  });
}

function writeWavFromAudioBuffer(buffer: AudioBuffer, sampleRate: number): ArrayBuffer {
  const numChannels = 1;
  const srcLen = buffer.length;
  const outLen = Math.max(1, Math.floor((srcLen * sampleRate) / buffer.sampleRate));
  const dataBytes = outLen * numChannels * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(arrayBuffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const ratio = buffer.sampleRate / sampleRate;
  let offset = 44;
  for (let i = 0; i < outLen; i += 1) {
    const idx = Math.min(srcLen - 1, Math.floor(i * ratio));
    const sample = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return arrayBuffer;
}

export async function precompressAudioInBrowser(
  file: File,
  opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
): Promise<AudioPrecompressResult> {
  const err = validateAudioInputMeta(file);
  if (err) throw new Error(err);

  const originalBytes = file.size;
  let durationSec = await probeDurationViaElement(file);
  if (durationSec > MAX_AUDIO_DURATION_SEC + 0.5) {
    throw new Error(`音频时长超过 10 分钟限制（当前约 ${Math.ceil(durationSec / 60)} 分钟）`);
  }

  // 优先走 mediabunny WebCodecs AAC 压缩
  if (supportsWebCodecsAudio()) {
    let disposableInput: { dispose?: () => void } | null = null;
    try {
      const mb = await import("mediabunny");
      const createdInput = new mb.Input({
        source: new mb.BlobSource(file),
        formats: mb.ALL_FORMATS,
      });
      disposableInput = createdInput as unknown as { dispose?: () => void };
      const audioTrack = await createdInput.getPrimaryAudioTrack();
      if (!audioTrack) throw new Error("未检测到有效音轨");

      const probedDuration = await createdInput.computeDuration().catch(() => 0);
      if (probedDuration > 0) durationSec = probedDuration;
      if (durationSec > MAX_AUDIO_DURATION_SEC + 0.5) {
        throw new Error(`音频时长超过 10 分钟限制（当前约 ${Math.ceil(durationSec / 60)} 分钟）`);
      }

      // 如果原文件已经是紧凑的 m4a/mp3 且 ≤ 15MB 且码率 ≤ 160kbps，直接跳过重编码
      const isCompactFormat = /\.(mp3|m4a|aac|ogg|opus)$/i.test(file.name || "") || /mpeg|mp4|aac|ogg|opus/i.test(file.type || "");
      const estBitrate = durationSec > 0 ? (originalBytes * 8) / durationSec : 0;
      if (isCompactFormat && originalBytes <= MAX_COMPRESSED_AUDIO_BYTES && estBitrate > 0 && estBitrate <= 165_000) {
        opts?.onProgress?.(100);
        return { file, compressed: false, originalBytes, finalBytes: originalBytes, durationSec: Math.round(durationSec) };
      }

      const targetBitrate = computeTargetAudioBitrate(durationSec || 300);
      const bufferTarget = new mb.BufferTarget();
      const output = new mb.Output({
        format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }),
        target: bufferTarget,
      });
      const conversion = await mb.Conversion.init({
        input: createdInput,
        output,
        tracks: "primary",
        showWarnings: false,
        video: { discard: true },
        audio: {
          codec: "aac",
          bitrate: targetBitrate,
          ...(durationSec > 480 ? { numberOfChannels: 1 } : {}),
        },
      });
      if (!conversion.isValid) throw new Error("AUDIO_CONV_INVALID");

      let lastPct = -1;
      conversion.onProgress = (progress: number) => {
        const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
        if (pct !== lastPct) {
          lastPct = pct;
          opts?.onProgress?.(pct);
        }
      };
      const onAbort = () => { void conversion.cancel(); };
      if (opts?.signal) {
        if (opts.signal.aborted) throw new Error("__ABORTED__");
        opts.signal.addEventListener("abort", onAbort, { once: true });
      }
      try {
        await conversion.execute();
      } finally {
        opts?.signal?.removeEventListener("abort", onAbort);
      }

      const buf = bufferTarget.buffer;
      if (buf && buf.byteLength > 0 && buf.byteLength <= MAX_COMPRESSED_AUDIO_BYTES) {
        const baseName = (file.name || "audio").replace(/\.[^.]+$/, "");
        const outFile = new File([buf], `${baseName}.m4a`, { type: "audio/mp4", lastModified: Date.now() });
        opts?.onProgress?.(100);
        return {
          file: outFile,
          compressed: true,
          originalBytes,
          finalBytes: outFile.size,
          durationSec: Math.round(durationSec),
        };
      }
    } catch (e) {
      if (e instanceof Error && (e.message === "__ABORTED__" || e.message.includes("超过 10 分钟"))) throw e;
      // 落入下方兜底路径
    } finally {
      try { disposableInput?.dispose?.(); } catch { /* ignore */ }
    }
  }

  // 兜底 1：原文件已 ≤ 15MB 直接放行
  if (originalBytes <= MAX_COMPRESSED_AUDIO_BYTES) {
    opts?.onProgress?.(100);
    return { file, compressed: false, originalBytes, finalBytes: originalBytes, durationSec: Math.round(durationSec) };
  }

  // 兜底 2：尝试 OfflineAudioContext 降采样单声道 WAV（适合 1–3 分钟大无损 WAV/FLAC）
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        durationSec = decoded.duration;
        if (durationSec > MAX_AUDIO_DURATION_SEC + 0.5) {
          throw new Error(`音频时长超过 10 分钟限制（当前约 ${Math.ceil(durationSec / 60)} 分钟）`);
        }
        const maxSr = Math.min(22050, Math.floor((TARGET_BUDGET_BYTES - 44) / Math.max(2, durationSec * 2)));
        if (maxSr >= 8000) {
          const wav = writeWavFromAudioBuffer(decoded, maxSr);
          if (wav.byteLength <= MAX_COMPRESSED_AUDIO_BYTES) {
            const baseName = (file.name || "audio").replace(/\.[^.]+$/, "");
            const outFile = new File([wav], `${baseName}.wav`, { type: "audio/wav", lastModified: Date.now() });
            opts?.onProgress?.(100);
            return { file: outFile, compressed: true, originalBytes, finalBytes: outFile.size, durationSec: Math.round(durationSec) };
          }
        }
      } finally {
        void ctx.close().catch(() => {});
      }
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes("超过 10 分钟")) throw e;
  }

  throw new Error("当前浏览器无法将此音频压缩至 15 MB 以内，请先使用 Chrome/Edge 或转为 128kbps MP3/M4A 后重试");
}
