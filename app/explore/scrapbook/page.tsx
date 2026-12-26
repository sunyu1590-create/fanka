import type { Metadata } from "next";
import ScrapbookRoomClient from "@/components/growth/ScrapbookRoomClient";

export const metadata: Metadata = {
  title: "桌面手账墙 · 黑卡",
};

export default function ScrapbookPage() {
  return <ScrapbookRoomClient />;
}
