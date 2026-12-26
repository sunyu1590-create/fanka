import type { Metadata } from "next";
import CreatorRoomClient from "@/components/growth/CreatorRoomClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "胶片战报馆 · 黑卡探索中心",
  description: "查看作品被翻开、点赞、收藏与被催更数据，一键生成战报海报。",
};

export default function CreatorPage() {
  return <CreatorRoomClient />;
}
