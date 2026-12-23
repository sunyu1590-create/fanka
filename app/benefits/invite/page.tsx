import type { Metadata } from "next";
import { Suspense } from "react";
import BenefitsInviteClient from "@/components/BenefitsInviteClient";

export const metadata: Metadata = {
  title: "邀请中心 · 福利中心 · HEIKA",
  description: "邀请好友加入黑卡，双方各得应用黑卡币与 Pro 会员体验天数，查看完整邀请进度与到账记录。",
};

export const dynamic = "force-dynamic";

export default function BenefitsInvitePage() {
  return (
    <Suspense fallback={<div className="wf-page" />}>
      <BenefitsInviteClient />
    </Suspense>
  );
}
