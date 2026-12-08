import { Suspense } from "react";
import AppsDiscoverClient from "@/components/apps/AppsDiscoverClient";

export const metadata = {
  title: "发现应用 · HEIKA APPS",
};

export default function AppsDiscoverPage() {
  return (
    <Suspense fallback={<div className="moderation-empty">正在加载发现页…</div>}>
      <AppsDiscoverClient />
    </Suspense>
  );
}
