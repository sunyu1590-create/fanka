import { cloudFetch } from "./cloud";

export type CreatorTelemetryPayload = {
  postId: string | number;
  source?: string;
  imageDepth?: number;
  watchSeconds?: number;
  videoDuration?: number;
  completed?: boolean;
};

const DEDUPE_WINDOW_MS = 5000;
const MAX_CACHE_SIZE = 200;
const recentEvents = new Map<string, number>();

function isValidPostId(postId: string | number | undefined | null): postId is string | number {
  if (typeof postId === "number") return Number.isFinite(postId) && postId > 0;
  if (typeof postId === "string") return postId.trim().length > 0;
  return false;
}

function buildDedupeKey(payload: CreatorTelemetryPayload): string {
  return [
    String(payload.postId).trim(),
    payload.source ?? "",
    payload.imageDepth ?? "",
    payload.watchSeconds ?? "",
    payload.videoDuration ?? "",
    payload.completed ? "1" : "0",
  ].join("|");
}

function pruneCache(now: number): void {
  if (recentEvents.size < MAX_CACHE_SIZE) return;
  for (const [key, ts] of recentEvents.entries()) {
    if (now - ts >= DEDUPE_WINDOW_MS) {
      recentEvents.delete(key);
    }
  }
  if (recentEvents.size >= MAX_CACHE_SIZE) {
    const oldest = recentEvents.keys().next().value;
    if (oldest !== undefined) recentEvents.delete(oldest);
  }
}

/**
 * Pure client-side, fire-and-forget creator telemetry helper.
 * Deduplicates identical postId + metrics within a 5s window.
 */
export function trackCreatorTelemetry(payload: CreatorTelemetryPayload): void {
  if (typeof window === "undefined") return;
  if (!payload || !isValidPostId(payload.postId)) return;

  try {
    const now = Date.now();
    const key = buildDedupeKey(payload);
    const lastSent = recentEvents.get(key);
    if (lastSent !== undefined && now - lastSent < DEDUPE_WINDOW_MS) {
      return;
    }
    pruneCache(now);
    recentEvents.set(key, now);

    void cloudFetch("/api/v1/me/telemetry", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {
    // Fire-and-forget: never throw or block UI.
  }
}
