import type { Metadata } from "next";
import BenefitsCenterClient from "@/components/BenefitsCenterClient";

export const metadata: Metadata = {
  title: "福利中心 · 黑卡 HEIKA",
  description: "每周应用中心签到领黑卡币、新人 Pro 礼遇、学生认证 90 天 Pro 与会员翻倍权益中心。",
};

export default function BenefitsPage() {
  return <BenefitsCenterClient />;
}
