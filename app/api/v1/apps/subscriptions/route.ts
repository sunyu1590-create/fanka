import { NextRequest } from "next/server";
import { context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

function keyFor(userId: string) {
  return `app_update_subs:${userId}`;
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
    const val = (data?.value || {}) as { slugs?: string[]; scheduledReminders?: string[] };
    return {
      slugs: Array.isArray(val.slugs) ? val.slugs : [],
      scheduledReminders: Array.isArray(val.scheduledReminders) ? val.scheduledReminders : [],
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const slug = String(body.slug || "").trim();
    const kind = body.kind === "scheduled" ? "scheduledReminders" : "slugs";
    if (!slug) throw new Error("缺少应用标识");

    const admin = adminClient();
    const key = keyFor(user!.id);
    const { data, error: readErr } = await admin
      .from("app_platform_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    dbError(readErr);

    const prev = (data?.value || {}) as { slugs?: string[]; scheduledReminders?: string[] };
    const list = new Set<string>(Array.isArray(prev[kind]) ? prev[kind] : []);
    let subscribed = false;
    if (list.has(slug)) {
      list.delete(slug);
      subscribed = false;
    } else {
      list.add(slug);
      subscribed = true;
    }

    const nextValue = {
      slugs: kind === "slugs" ? Array.from(list).slice(0, 100) : Array.isArray(prev.slugs) ? prev.slugs : [],
      scheduledReminders:
        kind === "scheduledReminders"
          ? Array.from(list).slice(0, 100)
          : Array.isArray(prev.scheduledReminders)
            ? prev.scheduledReminders
            : [],
    };

    const { error: writeErr } = await admin.from("app_platform_settings").upsert({
      key,
      value: nextValue,
      updated_by: user!.id,
      updated_at: new Date().toISOString(),
    });
    dbError(writeErr);
    return { subscribed, ...nextValue };
  });
}
