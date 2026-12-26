import type { Metadata } from "next";
import GoalsRoomClient from "@/components/growth/GoalsRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "贴纸闯关板 · 黑卡探索中心",
  description: "完成本周 3 个轻量探索小目标，点亮你的 3D 糖果完成贴纸。",
};

export default function GoalsPage() {
  return <GoalsRoomClient />;
}
