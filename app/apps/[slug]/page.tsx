import Link from "next/link";
import { getAppCenterConfig } from "@/lib/server/apps/config";
import AppDetailClient from "@/components/apps/AppDetailClient";

export const dynamic = "force-dynamic";

export default async function HeikaAppDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const [{ slug }, sp, config] = await Promise.all([params, searchParams, getAppCenterConfig()]);

  if (!config.appsEnabled) {
    return (
      <main style={{ maxWidth: 680, margin: "64px auto", padding: "0 20px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 12 }}>HEIKA APPS</h1>
        <p style={{ opacity: 0.75, lineHeight: 1.6, marginBottom: 20 }}>
          应用子平台暂未开放，无法访问应用详情（{slug}）。
        </p>
        <Link href="/" style={{ textDecoration: "underline" }}>
          返回黑卡主平台
        </Link>
      </main>
    );
  }

  return <AppDetailClient slug={slug} returnTo={sp.returnTo} />;
}
