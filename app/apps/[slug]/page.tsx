import { Suspense } from "react";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import type { Metadata } from "next";
import { adminClient } from "@/lib/server/admin-client";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import AppDetailClient from "@/components/apps/AppDetailClient";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug || "").trim();
  if (!slug) return { title: "应用详情 · HEIKA APPS" };
  try {
    const rev = await getCachedOrFetch(
      `ssr:app-meta:${slug}`,
      async () => {
        const admin = adminClient();
        const { data: app } = await admin.from("apps").select("slug,public_revision_id,status").eq("slug", slug).eq("status", "published").maybeSingle();
        if (!app?.public_revision_id) return null;
        const { data } = await admin.from("app_revisions").select("name,tagline,cover_url,icon_url").eq("id", app.public_revision_id).maybeSingle();
        return data || null;
      },
      { ttlMs: 30_000, staleMs: 60_000 },
    );
    if (rev) {
      const img = rev.cover_url || rev.icon_url || undefined;
      return {
        title: `${rev.name} · HEIKA APPS`,
        description: rev.tagline || `${rev.name} — HEIKA APPS 独立应用分发`,
        openGraph: {
          title: `${rev.name} · HEIKA APPS`,
          description: rev.tagline || "HEIKA APPS 独立应用与 AI Agent 分发平台",
          ...(img ? { images: [img] } : {}),
        },
      };
    }
  } catch { /* fallback when DB env is absent at build time */ }
  return { title: "应用详情 · HEIKA APPS" };
}

export default async function AppDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps" delayMs={120} />}>
      <AppDetailClient slug={decodeURIComponent(slug)} />
    </Suspense>
  );
}
