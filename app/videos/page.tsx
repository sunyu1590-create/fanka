import { Suspense } from "react";
import VideoFeedClient from "@/components/video/VideoFeedClient";
import { loadVideoFeed, type VideoFeedItem } from "@/lib/server/video-feed-loader";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "视频 · 黑卡 HEIKA",
  description: "沉浸式黑卡视频流，无弹幕，支持关联应用与链接。",
};

export default async function VideosPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  const resolved = await searchParams;
  const start = typeof resolved?.start === "string" ? resolved.start : "";
  let initialItems: VideoFeedItem[] = [];
  try {
    const res = await loadVideoFeed({
      viewerId: null,
      limit: 5,
      startId: start || undefined,
      mode: "video",
      videoRatio: 100,
    });
    initialItems = Array.isArray(res?.items) ? res.items : [];
  } catch {
    initialItems = [];
  }

  return (
    <Suspense fallback={<div style={{ height: "100dvh", background: "#06080b" }} />}>
      <VideoFeedClient initialItems={initialItems} initialStartId={start} />
    </Suspense>
  );
}
