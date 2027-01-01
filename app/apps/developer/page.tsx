import { Suspense } from "react";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import AppsDeveloperClient from "@/components/apps/AppsDeveloperClient";

export const metadata = {
  title: "开发者工作台 · HEIKA APPS",
};

export default function AppsDeveloperPage() {
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps_developer" delayMs={120} />}>
      <AppsDeveloperClient />
    </Suspense>
  );
}
