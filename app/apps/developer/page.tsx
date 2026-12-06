import Link from "next/link";
import { getAppCenterConfig } from "@/lib/server/apps/config";
import DeveloperWorkbench from "@/components/apps/DeveloperWorkbench";

export const dynamic = "force-dynamic";

export default async function HeikaAppsDeveloperPage() {
  const config = await getAppCenterConfig();

  if (!config.appsEnabled || !config.appsDeveloperEnabled) {
    return (
      <main style={{ maxWidth: 680, margin: "64px auto", padding: "0 20px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 12 }}>HEIKA APPS 开发者中心</h1>
        <p style={{ opacity: 0.75, lineHeight: 1.6, marginBottom: 20 }}>
          开发者工作台当前通过服务端功能开关关闭，暂未开放。
        </p>
        <Link href="/apps" style={{ textDecoration: "underline" }}>返回应用中心</Link>
      </main>
    );
  }

  return <DeveloperWorkbench />;
}
