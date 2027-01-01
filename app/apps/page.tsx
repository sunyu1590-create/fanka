import { Suspense } from "react";
import AppsHomeClient from "@/components/apps/AppsHomeClient";
import SceneLoadingShell from "@/components/SceneLoadingShell";

export const metadata = {
  title: "HEIKA APPS · 独立应用与 AI Agent 分发平台",
};

export default function AppsHomePage() {
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps" delayMs={120} />}>
      <AppsHomeClient />
    </Suspense>
  );
}
