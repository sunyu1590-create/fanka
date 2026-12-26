import type { Metadata } from "next";
import AtlasClient from "@/components/growth/AtlasClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "翻卡成就与图鉴 · HEIKA",
  description: "查看你的翻卡收集进度、连续探索印章，并一键生成黑卡回顾海报。",
};

export default function AtlasPage() {
  return <AtlasClient />;
}
