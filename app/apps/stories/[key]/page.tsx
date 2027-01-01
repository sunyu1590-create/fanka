import { Suspense } from "react";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import AppStoryDetailClient from "@/components/apps/AppStoryDetailClient";

export const metadata = {
  title: "精选专题 · HEIKA APPS",
};

export default async function AppStoryPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps" delayMs={120} />}>
      <AppStoryDetailClient storyKey={decodeURIComponent(key)} />
    </Suspense>
  );
}
