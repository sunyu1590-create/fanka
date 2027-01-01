import { Suspense } from "react";
import SceneLoadingShell from "@/components/SceneLoadingShell";
import type { Metadata } from "next";
import { adminClient } from "@/lib/server/admin-client";
import AppsDeveloperProfileClient from "@/components/apps/AppsDeveloperProfileClient";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug || "").trim();
  try {
    const admin = adminClient();
    const { data: dev } = await admin.from("developers").select("display_name,bio,avatar_url").eq("slug", slug).eq("status", "active").maybeSingle();
    if (dev) {
      return {
        title: `${dev.display_name} · HEIKA APPS 开发者`,
        description: dev.bio || `${dev.display_name} 的 HEIKA APPS 应用主页`,
        openGraph: {
          title: `${dev.display_name} · HEIKA APPS`,
          description: dev.bio || "HEIKA APPS 独立开发者",
          ...(dev.avatar_url ? { images: [dev.avatar_url] } : {}),
        },
      };
    }
  } catch { /* fallback */ }
  return { title: "开发者主页 · HEIKA APPS" };
}

export default async function AppsDeveloperProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<SceneLoadingShell scene="apps_developer" delayMs={120} />}>
      <AppsDeveloperProfileClient slug={decodeURIComponent(slug)} />
    </Suspense>
  );
}
