import type { Metadata } from "next";
import { Suspense } from "react";
import AppsPublishClient from "@/components/apps/AppsPublishClient";

export const metadata: Metadata = {
  title: "发布应用 · HEIKA APPS",
  description: "在独立全屏创作流中完成应用定位、视觉封面、分发配置与提交审核。",
};

export default function AppsPublishPage() {
  return (
    <Suspense fallback={<div className="apps-publish-shell" />}>
      <AppsPublishClient />
    </Suspense>
  );
}
