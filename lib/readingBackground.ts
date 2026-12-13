import { useCallback, useEffect, useState } from "react";

export type ReadingBgMode = "default" | "follow_global" | "ambient" | "solid" | "image";

export interface ReadingBackgroundWebConfig {
  mode: ReadingBgMode;
  solidColorHex: string;
  imageDataUrl: string;
  blurPx: number;
  dimAlpha: number;
}

export const READING_BG_STORAGE_KEY = "heika-reading-bg";

export const DEFAULT_READING_BG: ReadingBackgroundWebConfig = {
  mode: "default",
  solidColorHex: "#121316",
  imageDataUrl: "",
  blurPx: 12,
  dimAlpha: 0.46,
};

export const READING_BG_SOLID_PRESETS = [
  { id: "obsidian", label: "玄曜深墨", hex: "#121316" },
  { id: "slate", label: "冷调夜幕", hex: "#171C24" },
  { id: "pine", label: "深林松墨", hex: "#131D1A" },
  { id: "paper", label: "暖调纸白", hex: "#F8F5EE" },
  { id: "ivory", label: "柔光象牙", hex: "#F2EFE9" },
  { id: "mist", label: "护眼浅绿", hex: "#EBF2EC" },
] as const;

export function isLightHexColor(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance >= 0.62;
}

export function readReadingBackground(): ReadingBackgroundWebConfig {
  if (typeof window === "undefined") return DEFAULT_READING_BG;
  try {
    const raw = window.localStorage.getItem(READING_BG_STORAGE_KEY);
    if (!raw) return DEFAULT_READING_BG;
    const parsed = JSON.parse(raw) as Partial<ReadingBackgroundWebConfig>;
    const mode: ReadingBgMode =
      parsed.mode === "solid" || parsed.mode === "image" ? parsed.mode : "default";
    return {
      mode,
      solidColorHex: typeof parsed.solidColorHex === "string" && parsed.solidColorHex ? parsed.solidColorHex : "#121316",
      imageDataUrl: typeof parsed.imageDataUrl === "string" ? parsed.imageDataUrl : "",
      blurPx: typeof parsed.blurPx === "number" ? Math.max(0, Math.min(28, parsed.blurPx)) : 12,
      dimAlpha: typeof parsed.dimAlpha === "number" ? Math.max(0.05, Math.min(0.85, parsed.dimAlpha)) : 0.46,
    };
  } catch {
    return DEFAULT_READING_BG;
  }
}

export function saveReadingBackground(next: ReadingBackgroundWebConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(READING_BG_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("heika:reading-bg-change", { detail: next }));
  } catch {
    // 忽略配额异常或隐私模式限制
  }
}

export function useReadingBackground() {
  const [config, setConfig] = useState<ReadingBackgroundWebConfig>(DEFAULT_READING_BG);

  useEffect(() => {
    setConfig(readReadingBackground());
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<ReadingBackgroundWebConfig>).detail;
      if (detail) setConfig(detail);
      else setConfig(readReadingBackground());
    };
    window.addEventListener("heika:reading-bg-change", onChange);
    return () => window.removeEventListener("heika:reading-bg-change", onChange);
  }, []);

  const update = useCallback((patch: Partial<ReadingBackgroundWebConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveReadingBackground(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setConfig(DEFAULT_READING_BG);
    saveReadingBackground(DEFAULT_READING_BG);
  }, []);

  return { config, update, reset };
}


export const CHAT_BG_STORAGE_KEY = "heika-chat-bg";

export function readChatBackground(): ReadingBackgroundWebConfig {
  if (typeof window === "undefined") return DEFAULT_READING_BG;
  try {
    const raw = window.localStorage.getItem(CHAT_BG_STORAGE_KEY);
    if (!raw) return DEFAULT_READING_BG;
    const parsed = JSON.parse(raw) as Partial<ReadingBackgroundWebConfig>;
    const mode: ReadingBgMode =
      parsed.mode === "solid" || parsed.mode === "image" ? parsed.mode : "default";
    return {
      mode,
      solidColorHex: typeof parsed.solidColorHex === "string" && parsed.solidColorHex ? parsed.solidColorHex : "#121316",
      imageDataUrl: typeof parsed.imageDataUrl === "string" ? parsed.imageDataUrl : "",
      blurPx: typeof parsed.blurPx === "number" ? Math.max(0, Math.min(28, parsed.blurPx)) : 12,
      dimAlpha: typeof parsed.dimAlpha === "number" ? Math.max(0.05, Math.min(0.85, parsed.dimAlpha)) : 0.46,
    };
  } catch {
    return DEFAULT_READING_BG;
  }
}

export function saveChatBackground(next: ReadingBackgroundWebConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAT_BG_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("heika:chat-bg-change", { detail: next }));
  } catch {
    // 忽略配额异常或隐私模式限制
  }
}

export function readBackgroundByKey(key: string): ReadingBackgroundWebConfig {
  if (typeof window === "undefined") return DEFAULT_READING_BG;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return DEFAULT_READING_BG;
    const parsed = JSON.parse(raw) as Partial<ReadingBackgroundWebConfig>;
    const validModes: ReadingBgMode[] = ["default", "follow_global", "ambient", "solid", "image"];
    const mode: ReadingBgMode = validModes.includes(parsed.mode as ReadingBgMode) ? (parsed.mode as ReadingBgMode) : "default";
    return {
      mode,
      solidColorHex: typeof parsed.solidColorHex === "string" && parsed.solidColorHex ? parsed.solidColorHex : "#000000",
      imageDataUrl: typeof parsed.imageDataUrl === "string" ? parsed.imageDataUrl : "",
      blurPx: typeof parsed.blurPx === "number" ? Math.max(0, Math.min(24, parsed.blurPx)) : 12,
      dimAlpha: typeof parsed.dimAlpha === "number" ? Math.max(0.10, Math.min(0.78, parsed.dimAlpha)) : 0.46,
    };
  } catch {
    return DEFAULT_READING_BG;
  }
}

export function saveBackgroundByKey(key: string, eventName: string, next: ReadingBackgroundWebConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(eventName, { detail: next }));
  } catch {
    // 忽略配额异常或隐私模式限制
  }
}

function useScopedBackground(key: string, eventName: string) {
  const [config, setConfig] = useState<ReadingBackgroundWebConfig>(DEFAULT_READING_BG);

  useEffect(() => {
    setConfig(readBackgroundByKey(key));
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<ReadingBackgroundWebConfig>).detail;
      if (detail) setConfig(detail);
      else setConfig(readBackgroundByKey(key));
    };
    window.addEventListener(eventName, onChange);
    return () => window.removeEventListener(eventName, onChange);
  }, [key, eventName]);

  const update = useCallback((patch: Partial<ReadingBackgroundWebConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveBackgroundByKey(key, eventName, next);
      return next;
    });
  }, [key, eventName]);

  const reset = useCallback(() => {
    setConfig(DEFAULT_READING_BG);
    saveBackgroundByKey(key, eventName, DEFAULT_READING_BG);
  }, [key, eventName]);

  return { config, update, reset };
}

export const GLOBAL_BG_STORAGE_KEY = "heika-global-bg";
export const HOME_BG_STORAGE_KEY = "heika-home-bg";
export const DISCOVER_BG_STORAGE_KEY = "heika-discover-bg";

export function useGlobalBackground() {
  return useScopedBackground(GLOBAL_BG_STORAGE_KEY, "heika:global-bg-change");
}
export function useHomeBackground() {
  return useScopedBackground(HOME_BG_STORAGE_KEY, "heika:home-bg-change");
}
export function useDiscoverBackground() {
  return useScopedBackground(DISCOVER_BG_STORAGE_KEY, "heika:discover-bg-change");
}

export function useChatBackground() {
  const [config, setConfig] = useState<ReadingBackgroundWebConfig>(DEFAULT_READING_BG);

  useEffect(() => {
    setConfig(readChatBackground());
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<ReadingBackgroundWebConfig>).detail;
      if (detail) setConfig(detail);
      else setConfig(readChatBackground());
    };
    window.addEventListener("heika:chat-bg-change", onChange);
    return () => window.removeEventListener("heika:chat-bg-change", onChange);
  }, []);

  const update = useCallback((patch: Partial<ReadingBackgroundWebConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveChatBackground(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setConfig(DEFAULT_READING_BG);
    saveChatBackground(DEFAULT_READING_BG);
  }, []);

  return { config, update, reset };
}
