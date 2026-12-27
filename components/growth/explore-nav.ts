"use client";

/**
 * Lightweight LIFO back-handler stack shared by Explore subpages, modals,
 * fullscreen 3D viewer, and landscape game modes.
 * Works identically for in-page ← buttons and Android `system.back`.
 */
type BackHandler = () => boolean;

const stack: BackHandler[] = [];

export function registerExploreBackHandler(handler: BackHandler): () => void {
  stack.push(handler);
  return () => {
    const idx = stack.lastIndexOf(handler);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

export function runTopExploreBackHandler(): boolean {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    try {
      if (stack[i]()) return true;
    } catch {
      /* ignore faulty handler */
    }
  }
  return false;
}

/**
 * Convert pointer delta in viewport pixels into local percentages for a stage
 * that may be visually rotated 90deg clockwise inside portrait CSS landscape mode.
 */
export function mapRotatedDelta(
  dxPx: number,
  dyPx: number,
  rect: DOMRect,
  cssRotated90: boolean,
): { dxPct: number; dyPct: number } {
  if (!cssRotated90) {
    return {
      dxPct: (dxPx / Math.max(1, rect.width)) * 100,
      dyPct: (dyPx / Math.max(1, rect.height)) * 100,
    };
  }
  // Container rotated +90deg clockwise: viewport +Y -> local +X, viewport -X -> local +Y
  return {
    dxPct: (dyPx / Math.max(1, rect.height)) * 100,
    dyPct: (-dxPx / Math.max(1, rect.width)) * 100,
  };
}
