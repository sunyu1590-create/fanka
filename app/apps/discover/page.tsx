import { Suspense } from "react";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import AppsDiscoverClient from "@/components/apps/AppsDiscoverClient";

export const metadata = {
  title: "发现应用 · HEIKA APPS",
};

export default function AppsDiscoverPage() {
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps_discover" delayMs={120} />}>
      <AppsDiscoverClient />
    </Suspense>
  );
}
