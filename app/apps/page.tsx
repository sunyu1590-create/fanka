import Link from "next/link";
import { getAppCenterConfig } from "@/lib/server/apps/config";
import AppCenterHome from "@/components/apps/AppCenterHome";

export const dynamic = "force-dynamic";

export default async function HeikaAppsHomePage() {
  const config = await getAppCenterConfig();

  if (!config.appsEnabled) {
    return (
      <main style={{ maxWidth: 680, margin: "64px auto", padding: "0 20px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 12 }}>HEIKA APPS</h1>
        <p style={{ opacity: 0.75, lineHeight: 1.6, marginBottom: 20 }}>
          黑卡应用子平台当前默认通过服务端功能开关关闭，暂不对普通用户开放。
        </p>
        <Link href="/" style={{ textDecoration: "underline" }}>
          返回黑卡阅读主平台
        </Link>
      </main>
    );
  }

  return <AppCenterHome />;
}
