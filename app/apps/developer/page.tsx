import { Suspense } from "react";
import AppsDeveloperClient from "@/components/apps/AppsDeveloperClient";

export const metadata = {
  title: "开发者工作台 · HEIKA APPS",
};

export default function AppsDeveloperPage() {
  return (
    <Suspense fallback={<div className="moderation-empty">正在加载开发者工作台…</div>}>
      <AppsDeveloperClient />
    </Suspense>
  );
}
