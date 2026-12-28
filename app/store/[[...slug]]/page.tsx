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
import { parseStoreRoute } from "@/lib/store-route";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function pathFrom(slug: string[] | undefined): string {
  return slug?.length ? `/store/${slug.map((part) => encodeURIComponent(part)).join("/")}` : "/store";
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const route = parseStoreRoute(pathFrom(slug));
  if (route?.view === "product" && route.id) {
    return { title: "商品 · HEIKA STORE", description: "HEIKA STORE 精选 AI 与数字资源。" };
  }
  if (route?.view === "creator") {
    return { title: "创作者中心 · HEIKA STORE", description: "管理商品、收益与提现。" };
  }
  if (route && route.view !== "home") {
    return { title: "我的商城 · HEIKA STORE", description: "黑卡币、已购资源与订单。" };
  }
  return { title: "HEIKA STORE · 黑卡商城", description: "精选 AI 与数字资源，使用黑卡币获取。" };
}

export default async function StoreRoutePage({ params, searchParams }: PageProps) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") search.set(key, value);
  }
  const route = parseStoreRoute(pathFrom(slug), search.toString()) ?? { view: "home" };
  return <Community initialStoreRoute={route} />;
}
