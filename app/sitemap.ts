import type { MetadataRoute } from "next";
import { adminClient } from "@/lib/server/admin-client";
import { officialOrigin } from "@/lib/server/trust/links";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = officialOrigin();
  const entries: MetadataRoute.Sitemap = [
    { url: `${origin}/`, changeFrequency: "daily", priority: 1.0 },
    { url: `${origin}/apps`, changeFrequency: "daily", priority: 0.9 },
    { url: `${origin}/apps/discover`, changeFrequency: "daily", priority: 0.8 },
    { url: `${origin}/help/register`, changeFrequency: "weekly", priority: 0.6 },
  ];
  try {
    const admin = adminClient();
    const [{ data: apps }, { data: devs }] = await Promise.all([
      admin.from("apps").select("slug,updated_at").eq("status", "published").not("public_revision_id", "is", null).is("deleted_at", null).limit(500),
      admin.from("developers").select("slug,updated_at").eq("status", "active").limit(200),
    ]);
    for (const a of apps || []) {
      entries.push({ url: `${origin}/apps/${encodeURIComponent(a.slug)}`, lastModified: a.updated_at || undefined, changeFrequency: "weekly", priority: 0.8 });
    }
    for (const d of devs || []) {
      entries.push({ url: `${origin}/apps/developers/${encodeURIComponent(d.slug)}`, lastModified: d.updated_at || undefined, changeFrequency: "weekly", priority: 0.6 });
    }
  } catch { /* build-time fallback */ }
  return entries;
}
