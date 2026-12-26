import type { Metadata } from "next";
import GachaRoomClient from "@/components/growth/GachaRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "每日盲盒扭蛋机 · 黑卡探索中心",
  description: "摇出你的 Q 弹 3D 盲盒小物与每日灵感金句，集齐 10 款限定陈列。",
};

export default function GachaPage() {
  return <GachaRoomClient />;
}
