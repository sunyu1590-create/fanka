import { Suspense } from "react";
import type { Metadata } from "next";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import GithubAppDetailClient from "@/components/apps/GithubAppDetailClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}): Promise<Metadata> {
  const { owner, repo } = await params;
  const cleanOwner = decodeURIComponent(owner || "").trim();
  const cleanRepo = decodeURIComponent(repo || "").trim();
  const label = cleanOwner && cleanRepo ? `${cleanRepo} · GitHub 实时探索` : "GitHub 实时探索";
  return {
    title: `${label} · HEIKA APPS`,
    description: `在 HEIKA APPS 查看 ${cleanOwner}/${cleanRepo} 的 AI 中文解析、实景截图与最新发行包。`,
  };
}

export default async function GithubAppDetailPage({
  params,
}: {
  params: Promise<{ owner: string; repo: string }>;
}) {
  const { owner, repo } = await params;
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps" delayMs={120} />}>
      <GithubAppDetailClient
        owner={decodeURIComponent(owner || "").trim()}
        repo={decodeURIComponent(repo || "").trim()}
      />
    </Suspense>
  );
}
