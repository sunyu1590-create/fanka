import type { Metadata } from "next";
import OracleRoomClient from "@/components/growth/OracleRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "灵感签抽签厅 · 黑卡探索中心",
  description: "拆开今日灵感签盲盒，收下你的每日关键词与灵感海报。",
};

export default function OraclePage() {
  return <OracleRoomClient />;
}
