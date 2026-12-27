import type { Metadata } from "next";
import LicensesClient from "@/components/LicensesClient";
import "../licenses.css";

export const metadata: Metadata = {
  title: "开源致谢与许可 · HEIKA 黑卡",
  description: "黑卡 HEIKA Web、Android 原生与 Windows 桌面端所使用的开源组件、版本信息、许可协议与设计致谢清单。",
};

export default function LicensesPage() {
  return <LicensesClient />;
}
