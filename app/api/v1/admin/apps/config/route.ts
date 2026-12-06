import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { appsAdminDb } from "@/lib/server/apps/db";
import { getAppCenterConfig, invalidateAppConfigCache } from "@/lib/server/apps/config";
import { recordAppAudit } from "@/lib/server/apps/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SETTING_KEYS = new Map<string, "bool" | "int" | "stringArray">([
  ["apps_enabled", "bool"],
  ["apps_paid_enabled", "bool"],
  ["apps_developer_enabled", "bool"],
  ["apps_subdomain_enabled", "bool"],
  ["apps_scanner_required", "bool"],
  ["max_file_bytes", "int"],
  ["per_developer_storage_bytes", "int"],
  ["daily_upload_bytes", "int"],
  ["daily_download_bytes", "int"],
  ["upload_concurrency", "int"],
  ["download_url_ttl_seconds", "int"],
  ["allowed_file_extensions", "stringArray"],
  ["allowed_file_mimes", "stringArray"],
]);

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "apps.config");
    const config = await getAppCenterConfig();
    return { config };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "apps.config");
    const body = await jsonBody(req);
    const before = await getAppCenterConfig();

    const rows: Array<{ key: string; value: unknown; updated_at: string; updated_by: string }> = [];
    const now = new Date().toISOString();

    for (const [key, value] of Object.entries(body)) {
      const kind = SETTING_KEYS.get(key);
      if (!kind) throw new ApiError(400, `不支持的配置项：${key}`);
      if (kind === "bool" && typeof value !== "boolean") {
        throw new ApiError(400, `${key} 须为布尔值`);
      }
      if (kind === "int" && (typeof value !== "number" || !Number.isInteger(value) || value <= 0)) {
        throw new ApiError(400, `${key} 须为正整数`);
      }
      if (kind === "stringArray" && (!Array.isArray(value) || !value.every((v) => typeof v === "string"))) {
        throw new ApiError(400, `${key} 须为字符串数组`);
      }
      rows.push({ key, value, updated_at: now, updated_by: user.id });
    }

    if (!rows.length) throw new ApiError(400, "未提供任何配置变更");

    const db = appsAdminDb();
    const { error } = await db.from("app_center_settings").upsert(rows, { onConflict: "key" });
    dbError(error);

    invalidateAppConfigCache();
    const after = await getAppCenterConfig();

    await recordAppAudit({
      actorId: user.id,
      action: "apps.config.update",
      targetType: "app_center_settings",
      beforeState: before as unknown as Record<string, unknown>,
      afterState: after as unknown as Record<string, unknown>,
    });

    return { config: after };
  });
}
