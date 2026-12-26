import type { Metadata } from "next";
import PetRoomClient from "@/components/growth/PetRoomClient";

export const metadata: Metadata = {
  title: "萌宠小屋 · 黑卡探索乐园",
  description: "领养 5 只软萌探索宠物，喂养进化、出门旅行寄明信片。",
};

export default function PetRoomPage() {
  return <PetRoomClient />;
}
