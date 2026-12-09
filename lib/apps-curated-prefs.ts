"use client";

import { useEffect, useState } from "react";

export type SearchCuratedModuleKey = "editor_picks" | "high_rated" | "open_source";

export type SearchCuratedModule = {
  key: SearchCuratedModuleKey;
  label: string;
  enabled: boolean;
};

export type BlenderMixMode = "editor_first" | "interleave" | "user_first";

export type CuratedPlaybackPrefs = {
  searchCurated: {
    enabled: boolean;
    perGroup: 2 | 4 | 6;
    modules: SearchCuratedModule[];
  };
  blender: {
    allowUserCurated: boolean;
    allowEditorCurated: boolean;
    mixMode: BlenderMixMode;
  };
  audit: {
    enableCuratedPreview: boolean;
    showCuratedBadgeOverlay: boolean;
  };
};

export const CURATED_PREFS_KEY = "heika-curated-playback-prefs-v1";
const EVENT_NAME = "heika:curated-prefs-changed";

export const DEFAULT_CURATED_PREFS: CuratedPlaybackPrefs = {
  searchCurated: {
    enabled: true,
    perGroup: 4,
    modules: [
      { key: "editor_picks", label: "编辑精选", enabled: true },
      { key: "high_rated", label: "高分推荐", enabled: true },
      { key: "open_source", label: "开源合集", enabled: true },
    ],
  },
  blender: {
    allowUserCurated: true,
    allowEditorCurated: true,
    mixMode: "editor_first",
  },
  audit: {
    enableCuratedPreview: false,
    showCuratedBadgeOverlay: false,
  },
};

export function readCuratedPrefs(): CuratedPlaybackPrefs {
  if (typeof window === "undefined") return DEFAULT_CURATED_PREFS;
  try {
    const raw = JSON.parse(localStorage.getItem(CURATED_PREFS_KEY) || "null");
    if (!raw || typeof raw !== "object") return DEFAULT_CURATED_PREFS;
    const sc = raw.searchCurated || {};
    const bl = raw.blender || {};
    const au = raw.audit || {};
    const defaultKeys = DEFAULT_CURATED_PREFS.searchCurated.modules;
    const savedMods: SearchCuratedModule[] = Array.isArray(sc.modules)
      ? sc.modules.filter((m: unknown): m is SearchCuratedModule => Boolean(m && typeof m === "object" && "key" in m))
      : [];
    const mergedMods = [
      ...savedMods.filter((m) => defaultKeys.some((d) => d.key === m.key)),
      ...defaultKeys.filter((d) => !savedMods.some((m) => m.key === d.key)),
    ];
    return {
      searchCurated: {
        enabled: sc.enabled !== false,
        perGroup: sc.perGroup === 2 || sc.perGroup === 6 ? sc.perGroup : 4,
        modules: mergedMods.length ? mergedMods : defaultKeys,
      },
      blender: {
        allowUserCurated: bl.allowUserCurated !== false,
        allowEditorCurated: bl.allowEditorCurated !== false,
        mixMode: bl.mixMode === "interleave" || bl.mixMode === "user_first" ? bl.mixMode : "editor_first",
      },
      audit: {
        enableCuratedPreview: Boolean(au.enableCuratedPreview),
        showCuratedBadgeOverlay: Boolean(au.showCuratedBadgeOverlay),
      },
    };
  } catch {
    return DEFAULT_CURATED_PREFS;
  }
}

export function writeCuratedPrefs(next: CuratedPlaybackPrefs): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CURATED_PREFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
  } catch {
    /* ignore storage quota errors */
  }
}

export function resetCuratedPrefs(): CuratedPlaybackPrefs {
  writeCuratedPrefs(DEFAULT_CURATED_PREFS);
  return DEFAULT_CURATED_PREFS;
}

export function useCuratedPrefs() {
  // SSR 与首帧统一使用默认值，挂载后再读取本地偏好，避免水合不一致。
  const [prefs, setPrefs] = useState<CuratedPlaybackPrefs>(DEFAULT_CURATED_PREFS);

  useEffect(() => {
    setPrefs(readCuratedPrefs());
    const onCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<CuratedPlaybackPrefs>).detail;
      setPrefs(detail || readCuratedPrefs());
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === CURATED_PREFS_KEY) setPrefs(readCuratedPrefs());
    };
    window.addEventListener(EVENT_NAME, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT_NAME, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const updatePrefs = (updater: (prev: CuratedPlaybackPrefs) => CuratedPlaybackPrefs) => {
    setPrefs((prev) => {
      const next = updater(prev);
      writeCuratedPrefs(next);
      return next;
    });
  };

  const reset = () => {
    const next = resetCuratedPrefs();
    setPrefs(next);
  };

  return { prefs, updatePrefs, reset };
}
