import { Suspense } from "react";
import AppsHomeClient from "@/components/apps/AppsHomeClient";
import PageSkeleton from "@/components/PageSkeleton";

export const metadata = {
  title: "HEIKA APPS · 独立应用与 AI Agent 分发平台",
};

export default function AppsHomePage() {
  return (
    <Suspense fallback={<PageSkeleton variant="apps" />}>
      <AppsHomeClient />
    </Suspense>
  );
}
