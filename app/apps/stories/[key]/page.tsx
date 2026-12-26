import { Suspense } from "react";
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
    <Suspense fallback={<div className="moderation-empty">正在加载专题…</div>}>
      <AppStoryDetailClient storyKey={decodeURIComponent(key)} />
    </Suspense>
  );
}
