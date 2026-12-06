import type { PlatformId } from "./types.ts";

export type SwipeTracker = {
  startX: number;
  startY: number;
  startTime: number;
  locked: "none" | "horizontal" | "vertical";
};

export const SWIPE_DISTANCE_PX = 48;
export const SWIPE_VELOCITY_PX_MS = 0.45;
export const SWIPE_VELOCITY_MIN_DX = 24;

export function createSwipeTracker(x: number, y: number, now = Date.now()): SwipeTracker {
  return { startX: x, startY: y, startTime: now, locked: "none" };
}

export function updateSwipeLock(tracker: SwipeTracker, x: number, y: number): SwipeTracker["locked"] {
  if (tracker.locked !== "none") return tracker.locked;
  const dx = Math.abs(x - tracker.startX);
  const dy = Math.abs(y - tracker.startY);
  if (dx < 10 && dy < 10) return "none";
  tracker.locked = dx > dy * 1.35 ? "horizontal" : "vertical";
  return tracker.locked;
}

export function resolveBottomCapsuleSwipe(
  tracker: SwipeTracker,
  endX: number,
  endY: number,
  now = Date.now(),
): PlatformId | null {
  const lock = updateSwipeLock(tracker, endX, endY);
  if (lock !== "horizontal") return null;

  const dx = endX - tracker.startX;
  const dt = Math.max(1, now - tracker.startTime);
  const velocity = Math.abs(dx) / dt;
  const triggered =
    Math.abs(dx) >= SWIPE_DISTANCE_PX ||
    (velocity >= SWIPE_VELOCITY_PX_MS && Math.abs(dx) >= SWIPE_VELOCITY_MIN_DX);

  if (!triggered) return null;
  return dx < 0 ? "heika-apps" : "heika-read";
}
