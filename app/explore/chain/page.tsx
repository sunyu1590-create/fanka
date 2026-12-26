import type { Metadata } from "next";
import ChainRoomClient from "@/components/growth/ChainRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "撕纸故事墙 · 黑卡探索中心",
  description: "以便利贴手账形式发起或续写卡片接龙故事。",
};

export default function ChainPage() {
  return <ChainRoomClient />;
}
