import type { Metadata } from "next";
import YearReviewClient from "@/components/growth/YearReviewClient";

export const metadata: Metadata = {
  title: "年度足迹 · 黑卡探索乐园",
  description: "回顾这一年点亮的盲盒、段位与温暖时刻，一键生成带二维码的年度海报。",
};

export default function YearReviewPage() {
  return <YearReviewClient />;
}
