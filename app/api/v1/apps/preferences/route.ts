import { NextRequest } from "next/server";
import { context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

function prefKey(userId: string) {
  return `user_prefs:${userId}`;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const admin = adminClient();
    const { data, error } = await admin
      .from("app_platform_settings")
      .select("value,updated_at")
      .eq("key", prefKey(user!.id))
      .maybeSingle();
    dbError(error);
    if (!data || !data.value || typeof data.value !== "object") {
      return { motion: null, curated: null, updatedAt: null };
    }
    const val = data.value as Record<string, unknown>;
    return {
      motion: val.motion ?? null,
      curated: val.curated ?? null,
      installLater: Array.isArray(val.installLater) ? val.installLater : null,
      updatedAt: (typeof val.updatedAt === "string" ? val.updatedAt : data.updated_at) || null,
    };
  });
}

export async function PUT(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const admin = adminClient();
    const now = new Date().toISOString();
    const payload = {
      motion: body.motion && typeof body.motion === "object" ? body.motion : null,
      curated: body.curated && typeof body.curated === "object" ? body.curated : null,
      installLater: Array.isArray(body.installLater) ? body.installLater.slice(0, 40) : null,
      updatedAt: now,
    };
    const { error } = await admin.from("app_platform_settings").upsert({
      key: prefKey(user!.id),
      value: payload,
      updated_by: user!.id,
      updated_at: now,
    });
    dbError(error);
    return payload;
  });
}
