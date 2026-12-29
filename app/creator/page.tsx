import { Suspense } from "react";
import type { Metadata } from "next";
import "../creator.css";
import CreatorCenterClient from "@/components/creator/CreatorCenterClient";

export const metadata: Metadata = {
  title: "创作者中心 · HEIKA",
  description: "查看作品数据、粉丝趋势、创作灵感与账号健康检测。",
};

function CreatorCenterFallback() {
  return (
    <div className="cc-shell">
      <div className="cc-layout" style={{ paddingTop: 28 }}>
        <div className="cc-main">
          <div className="cc-skeleton-stack">
            <div className="cc-skeleton-card" style={{ height: 96 }} />
            <div className="cc-skeleton-card" style={{ height: 180 }} />
            <div className="cc-skeleton-card" style={{ height: 160 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CreatorCenterPage() {
  return (
    <Suspense fallback={<CreatorCenterFallback />}>
      <CreatorCenterClient />
    </Suspense>
  );
}
