import { Suspense } from "react";
import VideoFeedClient from "@/components/video/VideoFeedClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "视频 · 黑卡 HEIKA",
  description: "沉浸式黑卡视频流，无弹幕，支持关联应用与链接。",
};

export default function VideosPage() {
  return (
    <Suspense fallback={<div style={{ height: "100dvh", background: "#06080b" }} />}>
      <VideoFeedClient initialItems={[]} />
    </Suspense>
  );
}
