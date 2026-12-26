import type { Metadata } from "next";
import FlipBookRoomClient from "@/components/growth/FlipBookRoomClient";

export const metadata: Metadata = {
  title: "翻页手账历书 · 黑卡",
};

export default function BookPage() {
  return <FlipBookRoomClient />;
}
