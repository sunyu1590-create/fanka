import type { Metadata } from "next";
import StudentProgram from "@/components/StudentProgram";

export const metadata: Metadata = {
  title: "AI 见面活动 · 学生专享 · 黑卡",
  description: "在读大学生专属：答 21 道 AI 与黑卡相关题目，通过即赠 3 个月 Pro 会员。",
};

export default function StudentProgramPage() {
  return <StudentProgram />;
}
