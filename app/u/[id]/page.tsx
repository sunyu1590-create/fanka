import type { Metadata } from "next";
import "@/app/chat2.css";
import "@/app/settings.css";
import "@/app/composer.css";
import "@/app/public-profile.css";
import "@/app/community-access.css";
import "@/app/profile.css";
import "@/app/decor.css";
import "@/app/drafts.css";
import "@/app/series.css";
import "@/app/home-banners.css";
import "@/app/phase2.css";
import "@/app/ads.css";
import "@/app/auth-v2.css";
import "@/app/apps-v3.css";
import "@/app/profile-v2.css";
import "@/app/captcha.css";
import "@/app/guest.css";
import "@/app/membership-support.css";
import "@/app/benefits.css";
import "@/app/growth.css";
import Community from "@/components/Community";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: UUID.test(id) ? "用户主页 · HEIKA" : "用户主页 · HEIKA",
    description: "黑卡 HEIKA 用户主页：公开作品与合集。",
  };
}

export default async function UserProfilePage({ params }: PageProps) {
  const { id } = await params;
  const userId = decodeURIComponent(id || "").trim();
  return <Community initialProfileId={UUID.test(userId) ? userId : undefined} />;
}
