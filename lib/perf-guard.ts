"use client";

import { applyMotionSettings, readMotionSettings } from "./motion";

export type PerfHint = {
  isLowSpec: boolean;
  reason: string | null;
  cores: number;
  deviceMemoryGb: number | null;
  avgFps: number | null;
};

const DISMISS_KEY = "heika-lowspec-hint-dismissed-v1";

export function detectLowSpecDevice(): PerfHint {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { isLowSpec: false, reason: null, cores: 4, deviceMemoryGb: null, avgFps: null };
  }
  const cores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 4;
  const mem = typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === "number"
    ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory!
    : null;

  let softwareGpu = false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (gl && "getParameter" in gl) {
      const dbg = (gl as WebGLRenderingContext).getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        const renderer = String((gl as WebGLRenderingContext).getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
        if (/swiftshader|llvmpipe|software|microsoft basic render/i.test(renderer)) {
          softwareGpu = true;
        }
      }
    }
  } catch {
    /* ignore WebGL probe failure */
  }

  if (softwareGpu) {
    return { isLowSpec: true, reason: "检测到软渲染图形通道，建议开启低配流畅模式", cores, deviceMemoryGb: mem, avgFps: null };
  }
  if (cores <= 2 || (mem !== null && mem <= 2)) {
    return { isLowSpec: true, reason: "检测到低功耗设备，建议关闭实时模糊以提升帧率", cores, deviceMemoryGb: mem, avgFps: null };
  }
  return { isLowSpec: false, reason: null, cores, deviceMemoryGb: mem, avgFps: null };
}

export function isLowSpecHintDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissLowSpecHint() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function enableLowSpecSmoothMode() {
  applyMotionSettings({
    mode: "lite",
    speed: "fast",
    glass: false,
    highRefresh: false,
    pressBloom: 0.55,
    turboMode: true,
    depthPushBlur: false,
  });
  dismissLowSpecHint();
}

export function isAlreadyLiteMode(): boolean {
  const m = readMotionSettings();
  return m.mode === "lite" || m.mode === "reduce" || !m.glass;
}

/**
 * Samples 18 consecutive animation frames once after idle to detect sustained frame drops (< 38fps).
 */
export function probeRuntimeFps(onLowFps: (avgFps: number) => void): () => void {
  if (typeof window === "undefined" || typeof requestAnimationFrame !== "function") return () => {};
  let cancelled = false;
  let rafId = 0;
  const times: number[] = [];

  const startTimer = window.setTimeout(() => {
    const step = (ts: number) => {
      if (cancelled) return;
      times.push(ts);
      if (times.length < 18) {
        rafId = requestAnimationFrame(step);
        return;
      }
      const span = times[times.length - 1] - times[0];
      if (span > 0) {
        const avgFps = Math.round(((times.length - 1) * 1000) / span);
        if (avgFps > 0 && avgFps < 38) {
          onLowFps(avgFps);
        }
      }
    };
    rafId = requestAnimationFrame(step);
  }, 1500);

  return () => {
    cancelled = true;
    window.clearTimeout(startTimer);
    if (rafId) cancelAnimationFrame(rafId);
  };
}
