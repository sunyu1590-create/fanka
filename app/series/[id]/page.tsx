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

const parseId = (raw: string) => decodeURIComponent(raw || "").replace(/^series:/, "").trim().slice(0, 64);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const seriesId = parseId(id);
  return {
    title: seriesId ? "合集 · HEIKA" : "合集 · HEIKA",
    description: "黑卡 HEIKA 合集：连载、教程与资源整理。",
  };
}

export default async function SeriesDetailPage({ params }: PageProps) {
  const { id } = await params;
  return <Community initialSeriesId={parseId(id)} />;
}
