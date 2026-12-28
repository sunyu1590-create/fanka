import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import TopicsHubClient from "@/components/topics/TopicsHubClient";
import { loadTopicsList } from "@/lib/server/topics";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import type { TopicSummary } from "@/lib/topics";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "话题 · HEIKA",
  description: "浏览、订阅与创建黑卡 HEIKA 社区话题。",
};

function publicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export default async function TopicsPage() {
  let initialTopics: TopicSummary[] = [];
  try {
    const db = publicClient();
    if (db) {
      initialTopics = await getCachedOrFetch(
        "ssr:topics:hot",
        () => loadTopicsList(db, { sort: "hot" }),
        { ttlMs: 30_000, staleMs: 60_000 },
      );
    }
  } catch {
    initialTopics = [];
  }
  return <TopicsHubClient initialTopics={initialTopics} />;
}
