import { NextRequest } from "next/server";
import { context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export type AppCollection = {
  id: string;
  title: string;
  description: string;
  isPublic: boolean;
  appSlugs: string[];
  updatedAt: string;
};

function keyFor(userId: string) {
  return `app_collections:${userId}`;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const admin = adminClient();
    const { data, error } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", keyFor(user!.id))
      .maybeSingle();
    dbError(error);
    const items = Array.isArray((data?.value as { items?: unknown } | null)?.items)
      ? ((data?.value as { items: AppCollection[] }).items)
      : [];
    return { items };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const admin = adminClient();
    const key = keyFor(user!.id);

    const { data, error: readErr } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    dbError(readErr);

    const existing: AppCollection[] = Array.isArray((data?.value as { items?: unknown } | null)?.items)
      ? [...((data?.value as { items: AppCollection[] }).items)]
      : [];

    const action = String(body.action || "create");
    const now = new Date().toISOString();

    if (action === "create") {
      const title = String(body.title || "").trim().slice(0, 40);
      if (!title) throw new Error("清单名称不能为空");
      const col: AppCollection = {
        id: `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        description: String(body.description || "").trim().slice(0, 120),
        isPublic: body.isPublic !== false,
        appSlugs: Array.isArray(body.appSlugs) ? body.appSlugs.map(String).slice(0, 40) : [],
        updatedAt: now,
      };
      existing.unshift(col);
    } else if (action === "toggle_app") {
      const collectionId = String(body.collectionId || "");
      const slug = String(body.appSlug || "").trim();
      const target = existing.find((c) => c.id === collectionId);
      if (!target || !slug) throw new Error("清单或应用不存在");
      if (target.appSlugs.includes(slug)) {
        target.appSlugs = target.appSlugs.filter((s) => s !== slug);
      } else {
        target.appSlugs = [slug, ...target.appSlugs].slice(0, 40);
      }
      target.updatedAt = now;
    } else if (action === "delete") {
      const collectionId = String(body.collectionId || "");
      const idx = existing.findIndex((c) => c.id === collectionId);
      if (idx >= 0) existing.splice(idx, 1);
    }

    const bounded = existing.slice(0, 20);
    const { error: writeErr } = await admin.from("app_platform_settings").upsert({
      key,
      value: { items: bounded },
      updated_by: user!.id,
      updated_at: now,
    });
    dbError(writeErr);
    return { items: bounded };
  });
}
