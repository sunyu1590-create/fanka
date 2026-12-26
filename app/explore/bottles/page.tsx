import type { Metadata } from "next";
import BottlesRoomClient from "@/components/growth/BottlesRoomClient";

export const metadata: Metadata = {
  title: "灵感漂流瓶 · 黑卡",
};

export default function BottlesPage() {
  return <BottlesRoomClient />;
}
