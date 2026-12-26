import type { Metadata } from "next";
import FootprintRoomClient from "@/components/growth/FootprintRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "贴纸日历本 · 黑卡探索中心",
  description: "用 28 天贴纸日历回顾你的每一次翻卡灵感记录。",
};

export default function FootprintPage() {
  return <FootprintRoomClient />;
}
