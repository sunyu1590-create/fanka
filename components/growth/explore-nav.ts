"use client";

import { registerBackLayer, runTopBackLayer } from "@/lib/nav-token";

/**
 * Explore back-layer helpers backed by the unified global LIFO back-layer stack
 * in `@/lib/nav-token` so Explore modals, fullscreen 3D viewers, landscape modes,
 * and site-wide sheets/dialogs always unwind in strict top-to-bottom order.
 */
export const registerExploreBackHandler = registerBackLayer;
export const runTopExploreBackHandler = runTopBackLayer;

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
