import { Suspense } from "react";
import AppsAcquisitionsClient from "@/components/apps/AppsAcquisitionsClient";

export const metadata = {
  title: "获取记录 · HEIKA APPS",
};

export default function AppsAcquisitionsPage() {
  return (
    <Suspense fallback={<div className="moderation-empty">正在加载获取记录…</div>}>
      <AppsAcquisitionsClient />
    </Suspense>
  );
}
