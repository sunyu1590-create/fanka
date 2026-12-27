/**
 * Shared client-side audio preference helpers.
 */

export const VOLUME_NORMALIZE_KEY = "heika-volume-normalize";
export const AUDIO_PREF_EVENT = "heika:audio-pref";

export type AudioPrefEventDetail = {
  key: typeof VOLUME_NORMALIZE_KEY;
  value: boolean;
};

export function getVolumeNormalizeEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(VOLUME_NORMALIZE_KEY);
    if (raw === null) return true;
    return raw !== "0" && raw !== "false";
  } catch {
    return true;
  }
}

export function setVolumeNormalizeEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  const next = Boolean(enabled);
  try {
    window.localStorage.setItem(VOLUME_NORMALIZE_KEY, next ? "1" : "0");
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
  try {
    window.dispatchEvent(
      new CustomEvent<AudioPrefEventDetail>(AUDIO_PREF_EVENT, {
        detail: { key: VOLUME_NORMALIZE_KEY, value: next },
      }),
    );
  } catch {
    /* ignore event dispatch errors */
  }
}
