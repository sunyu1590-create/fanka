"use client";

import SceneLoadingShell from "@/components/SceneLoadingShell";
import type { LoadingSceneId } from "@/lib/loading-scenes";

export type LegacySkeletonVariant =
  | "feed"
  | "apps"
  | "video"
  | "detail"
  | "profile"
  | "messages"
  | "search"
  | "explore";

const VARIANT_TO_SCENE: Record<LegacySkeletonVariant, LoadingSceneId> = {
  feed: "feed",
  apps: "apps",
  video: "video",
  detail: "detail",
  profile: "profile",
  messages: "detail",
  search: "topics",
  explore: "explore",
};

/**
 * Lightweight route loading wrapper backed by `SceneLoadingShell`.
 * Keeps `data-heika-loading="1"` so the Shell-First transition coordinator knows
 * when the destination page finishes committing.
 */
export default function DelayedSkeleton({
  variant = "feed",
  scene,
  delayMs = 120,
  showHeader = true,
}: {
  variant?: LegacySkeletonVariant;
  scene?: LoadingSceneId;
  delayMs?: number;
  showHeader?: boolean;
}) {
  return (
    <SceneLoadingShell
      scene={scene || VARIANT_TO_SCENE[variant] || "detail"}
      delayMs={delayMs}
      showHeader={showHeader}
    />
  );
}
