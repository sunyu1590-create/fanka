/**
 * Shared video & Live Photo mute preference helpers.
 * Mirrors Android `AudioNormalizePrefs` 1:1 while reusing the existing
 * `"heika-video-muted"` key and defaulting to muted (`true`) on first entry.
 */

export const VIDEO_MUTED_KEY = "heika-video-muted";
export const VIDEO_MUTE_MODE_KEY = "heika-video-mute-mode";
export const VIDEO_MUTE_CHANGE_EVENT = "heika:video-mute-change";

export type VideoMuteMode = "remember" | "always_muted" | "always_unmuted";

export type MediaMuteChangeDetail = {
  muted: boolean;
  mode: VideoMuteMode;
};

const VALID_MODES = new Set<VideoMuteMode>(["remember", "always_muted", "always_unmuted"]);

function normalizeMode(raw: string | null | undefined): VideoMuteMode {
  if (raw && VALID_MODES.has(raw as VideoMuteMode)) {
    return raw as VideoMuteMode;
  }
  // Default to "remember" while first entry stays muted (`getLastMediaMuted() === true`),
  // matching Android `AudioNormalizePrefs` 1:1.
  return "remember";
}

function dispatchMuteChange(detail: MediaMuteChangeDetail): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<MediaMuteChangeDetail>(VIDEO_MUTE_CHANGE_EVENT, { detail }));
  } catch {
    /* ignore event dispatch errors */
  }
}

export function getVideoMuteMode(): VideoMuteMode {
  if (typeof window === "undefined") return "remember";
  try {
    return normalizeMode(window.localStorage.getItem(VIDEO_MUTE_MODE_KEY));
  } catch {
    return "remember";
  }
}

export function getLastMediaMuted(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(VIDEO_MUTED_KEY);
    // Only an explicit "0" unmutes; unset or "1" defaults to muted.
    return raw !== "0";
  } catch {
    return true;
  }
}

export function resolveInitialMediaMuted(): boolean {
  const mode = getVideoMuteMode();
  if (mode === "always_muted") return true;
  if (mode === "always_unmuted") return false;
  return getLastMediaMuted();
}

export function setVideoMuteMode(mode: VideoMuteMode): void {
  const normalized = normalizeMode(mode);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VIDEO_MUTE_MODE_KEY, normalized);
  } catch {
    /* ignore storage quota / privacy errors */
  }
  const nextMuted = normalized === "always_muted"
    ? true
    : normalized === "always_unmuted"
      ? false
      : getLastMediaMuted();
  dispatchMuteChange({ muted: nextMuted, mode: normalized });
}

export function setLastMediaMuted(muted: boolean): void {
  const next = Boolean(muted);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VIDEO_MUTED_KEY, next ? "1" : "0");
  } catch {
    /* ignore storage quota / privacy errors */
  }
  dispatchMuteChange({ muted: next, mode: getVideoMuteMode() });
}

export function subscribeMediaMuteChange(
  cb: (detail: MediaMuteChangeDetail) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<MediaMuteChangeDetail>).detail;
    if (detail && typeof detail.muted === "boolean") {
      cb({ muted: detail.muted, mode: normalizeMode(detail.mode) });
      return;
    }
    cb({ muted: resolveInitialMediaMuted(), mode: getVideoMuteMode() });
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === VIDEO_MUTED_KEY) {
      const nextMuted = event.newValue !== "0";
      cb({ muted: nextMuted, mode: getVideoMuteMode() });
    } else if (event.key === VIDEO_MUTE_MODE_KEY) {
      const mode = normalizeMode(event.newValue);
      const nextMuted = mode === "always_muted" ? true : mode === "always_unmuted" ? false : getLastMediaMuted();
      cb({ muted: nextMuted, mode });
    }
  };
  window.addEventListener(VIDEO_MUTE_CHANGE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(VIDEO_MUTE_CHANGE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}
