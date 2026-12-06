import Link from "next/link";
import { getAppCenterConfig } from "@/lib/server/apps/config";
import AppSearchClient from "@/components/apps/AppSearchClient";

export const dynamic = "force-dynamic";

export default async function HeikaAppsSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [sp, config] = await Promise.all([searchParams, getAppCenterConfig()]);

  if (!config.appsEnabled) {
    return (
      <main style={{ maxWidth: 680, margin: "64px auto", padding: "0 20px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 12 }}>HEIKA APPS 搜索</h1>
        <p style={{ opacity: 0.75, lineHeight: 1.6, marginBottom: 20 }}>应用子平台暂未开放。</p>
        <Link href="/" style={{ textDecoration: "underline" }}>返回黑卡主平台</Link>
      </main>
    );
  }

  return <AppSearchClient initialQuery={sp.q || ""} />;
}
