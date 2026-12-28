import { cache } from "react";
import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import TopicDetailClient from "@/components/topics/TopicDetailClient";
import { loadTopicDetail } from "@/lib/server/topics";
import { normalizeTopicParam, type TopicDetailPayload } from "@/lib/topics";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ name: string }> };

const publicClient = cache(() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
});

const getTopicDetailCached = cache(async (decoded: string): Promise<TopicDetailPayload | null> => {
  try {
    const db = publicClient();
    if (!db || !decoded) return null;
    return await loadTopicDetail(db, decoded, { page: 1, limit: 12, sort: "latest" });
  } catch {
    return null;
  }
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { name } = await params;
  const decoded = normalizeTopicParam(name);
  const detail = await getTopicDetailCached(decoded);
  if (detail) {
    const title = `#${detail.topic.name} · HEIKA`;
    const description = `${detail.topic.postCount} 篇内容 · ${detail.topic.participantCount} 位创作者 · ${detail.topic.followerCount} 人订阅`;
    return {
      title,
      description,
      openGraph: { title, description },
    };
  }
  return {
    title: decoded ? `#${decoded} · HEIKA` : "话题 · HEIKA",
    description: "黑卡 HEIKA 话题页：内容、订阅与共创。",
  };
}

export default async function TopicDetailPage({ params }: PageProps) {
  const { name } = await params;
  const decoded = normalizeTopicParam(name);
  const initialDetail = await getTopicDetailCached(decoded);
  return <TopicDetailClient topicName={decoded} initialDetail={initialDetail} />;
}
