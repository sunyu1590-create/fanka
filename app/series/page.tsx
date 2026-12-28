"use client";
import { useRouter } from "next/navigation";
import "@/app/series.css";
import SeriesChannel from "@/components/SeriesChannel";

// 合集广场（/series 根页面）：复用发现页合集频道的成熟实现，
// 避免与 SeriesChannel 渲染同一 /api/v1/series/discover 接口造成双份重复 UI。
export default function SeriesPlazaPage() {
  const router = useRouter();
  return (
    <div className="series-plaza-shell">
      <SeriesChannel
        accountId={null}
        onOpenSeries={(id) => router.push(`/?series=${encodeURIComponent(id.replace(/^series:/, ""))}`)}
        onLogin={() => router.push("/")}
      />
    </div>
  );
}
