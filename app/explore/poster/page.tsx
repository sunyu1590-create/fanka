import { Suspense } from "react";
import type { Metadata } from "next";
import PosterStudioPage from "@/components/growth/PosterStudioPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "黑卡海报工坊 · 3:4 文艺海报",
  description: "使用霞鹜文楷、书刊宋体与 8 套文艺底纸，定制你的 3:4 探索海报。",
};

export default function PosterPage() {
  return (
    <Suspense fallback={<div className="ex-sub-loading">正在打开海报工坊…</div>}>
      <PosterStudioPage />
    </Suspense>
  );
}
