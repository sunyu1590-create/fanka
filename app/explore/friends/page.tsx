import type { Metadata } from "next";
import FriendsRoomClient from "@/components/growth/FriendsRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "默契翻牌屋 · 黑卡探索中心",
  description: "邀请好友一起盲选灵感卡片，双方锁定后同时揭晓。",
};

export default function FriendsPage() {
  return <FriendsRoomClient />;
}
