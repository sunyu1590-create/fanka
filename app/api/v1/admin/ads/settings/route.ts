import { NextRequest } from "next/server";
import { dbError, respond } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";

// GET  /api/v1/admin/ads/settings —— 全局广告配置 + 会员广告策略
// PATCH /api/v1/admin/ads/settings —— 更新开关、频率与上限（config_version 自增）

const BOOL_FIELDS = [
  "master_enabled", "desktop_enabled", "mobile_enabled", "home_enabled",
  "feed_enabled", "comment_enabled", "sidebar_enabled", "inline_enabled",
  "video_enabled", "sponsored_content_enabled", "personalized_enabled",
] as const;

const INT_FIELDS: { key: string; min: number; max: number }[] = [
  { key: "feed_interval", min: 0, max: 50 },
  { key: "comment_interval", min: 1, max: 50 },
  { key: "comment_max_per_thread", min: 0, max: 5 },
  { key: "daily_user_impression_cap", min: 0, max: 100 },
  { key: "page_ad_cap", min: 0, max: 20 },
];

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const [settingsRes, policiesRes] = await Promise.all([
      db.from("ad_settings").select("*").eq("id", 1).maybeSingle(),
      db.from("ad_member_policies").select("ad_category,tier,mode,reduce_percent").order("ad_category").order("tier"),
    ]);
    dbError(settingsRes.error);
    dbError(policiesRes.error);
    return { settings: settingsRes.data || null, policies: policiesRes.data || [] };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return { updated: false };

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: user?.id || null };

    for (const key of BOOL_FIELDS) {
      if (typeof body[key] === "boolean") patch[key] = body[key];
    }
    for (const field of INT_FIELDS) {
      const raw = body[field.key];
      if (typeof raw === "number" && Number.isFinite(raw)) {
        patch[field.key] = Math.max(field.min, Math.min(field.max, Math.round(raw)));
      }
    }
    if (typeof body.autoplay_policy === "string" && ["off", "muted-inview"].includes(body.autoplay_policy)) {
      patch.autoplay_policy = body.autoplay_policy;
    }

    const current = await db.from("ad_settings").select("config_version").eq("id", 1).maybeSingle();
    patch.config_version = ((current.data?.config_version as number) || 0) + 1;

    const { data, error } = await db.from("ad_settings").update(patch).eq("id", 1).select("*").maybeSingle();
    dbError(error);
    return { updated: true, settings: data };
  });
}
