export type MediaViewerItem = {
  url: string;
  type: "image" | "video";
  kind?: "image" | "live_photo" | "video";
  poster?: string;
  motionUrl?: string;
  motionDurationMs?: number | null;
  motionHasAudio?: boolean;
  title?: string;
  alt?: string;
  width?: number;
  height?: number;
  byteSize?: number;
  originalByteSize?: number;
  compressed?: boolean;
  authorName?: string;
  publishedAt?: string;
  sourceUrl?: string;
  mimeType?: string;
  codec?: string;
  fps?: number;
  bitrateKbps?: number;
  durationSec?: number;
};

export type OpenMediaViewerPayload = {
  items: MediaViewerItem[];
  index?: number;
  group?: string;
};

export const OPEN_MEDIA_VIEWER_EVENT = "heika:open-media-viewer";

/**
 * 打开全站统一的自研图文/视频查看器（严禁调用浏览器原生全屏或系统播放器）。
 */
export function openMediaViewer(payload: OpenMediaViewerPayload): void {
  if (typeof window === "undefined" || !payload.items.length) return;
  const safeItems = payload.items.filter((item) => Boolean(item?.url));
  if (!safeItems.length) return;
  const safeIndex = Math.max(0, Math.min(payload.index ?? 0, safeItems.length - 1));
  window.dispatchEvent(
    new CustomEvent<OpenMediaViewerPayload>(OPEN_MEDIA_VIEWER_EVENT, {
      detail: { items: safeItems, index: safeIndex, group: payload.group || "custom" },
    }),
  );
}
