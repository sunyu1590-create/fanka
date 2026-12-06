import Link from "next/link";
import { getAppCenterConfig } from "@/lib/server/apps/config";

export const dynamic = "force-dynamic";

export default async function HeikaAppsHomePage() {
  const config = await getAppCenterConfig();

  if (!config.appsEnabled) {
    return (
      <main style={{ maxWidth: 680, margin: "64px auto", padding: "0 20px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 12 }}>HEIKA APPS</h1>
        <p style={{ opacity: 0.75, lineHeight: 1.6, marginBottom: 20 }}>
          黑卡应用子平台正在建设与安全验收中，当前默认通过服务端功能开关关闭，暂不对普通用户开放。
        </p>
        <Link href="/" style={{ textDecoration: "underline" }}>
          返回黑卡阅读主平台
        </Link>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 880, margin: "48px auto", padding: "0 20px" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 650 }}>HEIKA APPS</h1>
          <p style={{ opacity: 0.72, fontSize: 14 }}>独立开发者、AI Agent 与开源创新应用子平台</p>
        </div>
        <Link href="/" style={{ fontSize: 14, textDecoration: "underline" }}>
          切换回黑卡主平台
        </Link>
      </header>
      <section style={{ padding: 20, border: "1px solid var(--line, #e5e5e5)", borderRadius: 12 }}>
        <p style={{ fontSize: 14, lineHeight: 1.6 }}>
          第一阶段底层架构与安全基础已就绪，完整业务界面与开发者工作台将在第二、第三阶段接入。
        </p>
      </section>
    </main>
  );
}
