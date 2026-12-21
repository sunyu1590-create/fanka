import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const userId = uuid((await params).id, "用户 ID");
    const { user } = await context(req, false);
    const admin = adminClient();

    const [showcaseRes, contribRes, appsRes] = await Promise.all([
      admin
        .from("creator_showcases")
        .select("user_id,tagline,pinned_post_ids,pinned_collection_ids,pinned_topics,developer_slug,updated_at")
        .eq("user_id", userId)
        .maybeSingle(),
      admin
        .from("post_errata")
        .select("id", { count: "exact", head: true })
        .eq("reporter_id", userId)
        .eq("status", "accepted"),
      admin
        .from("apps")
        .select("slug,name,icon_url,tagline")
        .eq("owner_user_id", userId)
        .eq("status", "published")
        .order("updated_at", { ascending: false })
        .limit(4),
    ]);

    return {
      isOwner: Boolean(user && user.id === userId),
      showcase: showcaseRes.data || null,
      acceptedContributions: contribRes.count || 0,
      apps: Array.isArray(appsRes.data) ? appsRes.data : [],
    };
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const userId = uuid((await params).id, "用户 ID");
    const { user } = await context(req);
    if (user!.id !== userId) throw new ApiError(403, "仅本人可编辑数字名片展柜");

    const body = await jsonBody(req);
    const tagline = typeof body.tagline === "string" ? body.tagline.trim().slice(0, 80) || null : null;
    const pinnedTopics = Array.isArray(body.pinnedTopics)
      ? body.pinnedTopics.map((t: unknown) => String(t).replace(/^#+/, "").trim()).filter(Boolean).slice(0, 6)
      : [];
    const developerSlug = typeof body.developerSlug === "string" ? body.developerSlug.trim().slice(0, 64) || null : null;

    const admin = adminClient();
    const { data, error } = await admin
      .from("creator_showcases")
      .upsert(
        {
          user_id: userId,
          tagline,
          pinned_topics: pinnedTopics,
          developer_slug: developerSlug,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      )
      .select("user_id,tagline,pinned_post_ids,pinned_collection_ids,pinned_topics,developer_slug,updated_at")
      .single();
    dbError(error);
    return { showcase: data };
  });
}
