import { Suspense } from "react";
import type { Metadata } from "next";
import { adminClient } from "@/lib/server/admin-client";
import AppDetailClient from "@/components/apps/AppDetailClient";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug || "").trim();
  try {
    const admin = adminClient();
    const { data: app } = await admin.from("apps").select("slug,public_revision_id,status").eq("slug", slug).eq("status", "published").maybeSingle();
    if (app?.public_revision_id) {
      const { data: rev } = await admin.from("app_revisions").select("name,tagline,cover_url,icon_url").eq("id", app.public_revision_id).maybeSingle();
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
    }
  } catch { /* fallback when DB env is absent at build time */ }
  return { title: "应用详情 · HEIKA APPS" };
}

export default async function AppDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<div className="moderation-empty">正在加载应用详情…</div>}>
      <AppDetailClient slug={decodeURIComponent(slug)} />
    </Suspense>
  );
}
