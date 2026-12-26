import type { Metadata } from "next";
import BlindBoxRoomClient from "@/components/growth/BlindBoxRoomClient";

export const metadata: Metadata = {
  title: "我的盲盒小屋 · 黑卡探索乐园",
  description: "用 12 件立体家具和已收盲盒自由布置你的专属小窝，支持好友串门贴抱抱。",
};

export default function BlindBoxRoomPage() {
  return <BlindBoxRoomClient />;
}
