import Link from "next/link";
import { getAppCenterConfig } from "@/lib/server/apps/config";

export const dynamic = "force-dynamic";

export default async function HeikaAppDetailRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const config = await getAppCenterConfig();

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

  return (
    <main style={{ maxWidth: 880, margin: "48px auto", padding: "0 20px" }}>
      <header style={{ marginBottom: 24 }}>
        <Link href="/apps" style={{ fontSize: 14, textDecoration: "underline" }}>
          返回 HEIKA APPS
        </Link>
      </header>
      <h1 style={{ fontSize: 22, fontWeight: 650, marginBottom: 8 }}>应用详情：{slug}</h1>
      <p style={{ opacity: 0.72, fontSize: 14 }}>
        独立路由与深链接解析已就绪，完整详情展示将在第二阶段接入真实业务接口。
      </p>
    </main>
  );
}
