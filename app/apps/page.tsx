import { Suspense } from "react";
import AppsHomeClient from "@/components/apps/AppsHomeClient";

export const metadata = {
  title: "HEIKA APPS · 独立应用与 AI Agent 分发平台",
};

export default function AppsHomePage() {
  return (
    <Suspense fallback={<div className="moderation-empty">正在加载 HEIKA APPS…</div>}>
      <AppsHomeClient />
    </Suspense>
  );
}
