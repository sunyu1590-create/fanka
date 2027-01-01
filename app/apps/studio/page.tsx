import { Suspense } from "react";
import type { Metadata } from "next";
import AppsCreatorStudioClient from "@/components/apps/AppsCreatorStudioClient";

export const metadata: Metadata = {
  title: "应用创作者中心 · HEIKA APPS",
  description: "查看应用流量趋势、转化漏斗、表现排行与分发资产。",
};

export default function AppsCreatorStudioPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
      <AppsCreatorStudioClient />
    </Suspense>
  );
}
