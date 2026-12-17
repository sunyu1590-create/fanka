import type { Metadata } from "next";
import SupportCenter from "@/components/SupportCenter";

export const metadata: Metadata = {
  title: "客服中心 · 黑卡 HEIKA",
  description: "黑卡客服中心：自助答疑、AI 客服、人工工单、账号申诉与作品申诉。人工客服 24 小时内回复。",
};

export default function SupportPage() {
  return <SupportCenter />;
}
