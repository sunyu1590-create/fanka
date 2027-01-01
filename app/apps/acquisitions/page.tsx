import { Suspense } from "react";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import AppsAcquisitionsClient from "@/components/apps/AppsAcquisitionsClient";

export const metadata = {
  title: "获取记录 · HEIKA APPS",
};

export default function AppsAcquisitionsPage() {
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps_acquisitions" delayMs={120} />}>
      <AppsAcquisitionsClient />
    </Suspense>
  );
}
