"use client";

import { useCallback, useEffect, useState } from "react";
import { cloudRequest } from "./cloud";
import { CURATED_PREFS_KEY, readCuratedPrefs, writeCuratedPrefs, type CuratedPlaybackPrefs } from "./apps-curated-prefs";
import { applyStoredMotionSettings } from "./motion";

const MOTION_KEY = "heika-motion-v2";
const SYNC_META_KEY = "heika-prefs-sync-meta-v1";
export const INSTALL_LATER_KEY = "heika-install-later-v1";

export type PrefsSyncStatus = {
  state: "local" | "syncing" | "synced";
  updatedAt: string | null;
};

type SyncedBundle = {
  motion?: Record<string, unknown> | null;
  curated?: CuratedPlaybackPrefs | null;
  installLater?: { slug: string; name: string; platform?: string; addedAt: string }[] | null;
  updatedAt?: string;
};

function readMeta(): PrefsSyncStatus {
  if (typeof window === "undefined") return { state: "local", updatedAt: null };
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_META_KEY) || "null");
    if (raw && typeof raw === "object" && typeof raw.updatedAt === "string") {
      return { state: "synced", updatedAt: raw.updatedAt };
    }
  } catch {
    /* ignore */
  }
  return { state: "local", updatedAt: null };
}

function saveMeta(updatedAt: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SYNC_META_KEY, JSON.stringify({ updatedAt }));
  } catch {
    /* ignore */
  }
}

export async function pushPrefsToCloud(): Promise<PrefsSyncStatus> {
  if (typeof window === "undefined") return { state: "local", updatedAt: null };
  let motion: Record<string, unknown> | null = null;
  try {
    motion = JSON.parse(localStorage.getItem(MOTION_KEY) || "null");
  } catch {
    motion = null;
  }
  const curated = readCuratedPrefs();
  let installLater: { slug: string; name: string; platform?: string; addedAt: string }[] = [];
  try {
    const rawQueue = JSON.parse(localStorage.getItem(INSTALL_LATER_KEY) || "[]");
    if (Array.isArray(rawQueue)) installLater = rawQueue.slice(0, 40);
  } catch {
    installLater = [];
  }
  const updatedAt = new Date().toISOString();
  try {
    await cloudRequest("/api/v1/apps/preferences", { motion, curated, installLater, updatedAt }, "PUT");
    saveMeta(updatedAt);
    return { state: "synced", updatedAt };
  } catch {
    return readMeta();
  }
}

export async function pullPrefsFromCloud(): Promise<PrefsSyncStatus> {
  if (typeof window === "undefined") return { state: "local", updatedAt: null };
  try {
    const res = (await cloudRequest("/api/v1/apps/preferences")) as SyncedBundle | null;
    if (!res) return readMeta();
    if (res.motion && typeof res.motion === "object") {
      localStorage.setItem(MOTION_KEY, JSON.stringify(res.motion));
      applyStoredMotionSettings();
    }
    if (res.curated && typeof res.curated === "object") {
      writeCuratedPrefs(res.curated);
    }
    if (Array.isArray(res.installLater)) {
      localStorage.setItem(INSTALL_LATER_KEY, JSON.stringify(res.installLater.slice(0, 40)));
      window.dispatchEvent(new CustomEvent("heika:install-later-changed"));
    }
    if (res.updatedAt) {
      saveMeta(res.updatedAt);
      return { state: "synced", updatedAt: res.updatedAt };
    }
  } catch {
    /* offline or guest mode: keep local prefs */
  }
  return readMeta();
}

export function usePrefsSyncStatus() {
  const [status, setStatus] = useState<PrefsSyncStatus>({ state: "local", updatedAt: null });

  useEffect(() => {
    setStatus(readMeta());
  }, []);

  const syncNow = useCallback(async () => {
    setStatus((prev) => ({ ...prev, state: "syncing" }));
    const next = await pushPrefsToCloud();
    setStatus(next);
  }, []);

  const pullNow = useCallback(async () => {
    setStatus((prev) => ({ ...prev, state: "syncing" }));
    const next = await pullPrefsFromCloud();
    setStatus(next);
  }, []);

  return { status, syncNow, pullNow };
}
