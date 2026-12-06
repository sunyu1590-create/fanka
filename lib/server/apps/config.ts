import { ApiError } from "@/lib/server/api";
import { getFlags } from "@/lib/server/feature-flags";
import { appsAdminDb } from "./db";

export const DEFAULT_MAX_FILE_BYTES = 100 * 1024 * 1024; // 104,857,600 bytes (100 MB)

export type AppCenterConfig = {
  appsEnabled: boolean;
  appsPaidEnabled: boolean;
  appsDeveloperEnabled: boolean;
  appsSubdomainEnabled: boolean;
  appsScannerRequired: boolean;
  maxFileBytes: number;
  allowedFileExtensions: string[];
  allowedFileMimes: string[];
  perDeveloperStorageBytes: number;
  dailyUploadBytes: number;
  dailyDownloadBytes: number;
  uploadConcurrency: number;
  downloadUrlTtlSeconds: number;
};

export const DEFAULT_APP_CENTER_CONFIG: AppCenterConfig = {
  appsEnabled: false,
  appsPaidEnabled: false,
  appsDeveloperEnabled: false,
  appsSubdomainEnabled: false,
  appsScannerRequired: true,
  maxFileBytes: DEFAULT_MAX_FILE_BYTES,
  allowedFileExtensions: [
    ".apk", ".zip", ".tar.gz", ".tgz", ".dmg", ".exe", ".msi",
    ".appimage", ".deb", ".rpm", ".crx", ".xpi", ".json", ".wasm",
  ],
  allowedFileMimes: [
    "application/vnd.android.package-archive",
    "application/zip",
    "application/x-zip-compressed",
    "application/gzip",
    "application/x-gzip",
    "application/x-tar",
    "application/octet-stream",
    "application/x-msdownload",
    "application/x-apple-diskimage",
    "application/x-debian-package",
    "application/json",
    "application/wasm",
  ],
  perDeveloperStorageBytes: 2 * 1024 * 1024 * 1024,
  dailyUploadBytes: 1024 * 1024 * 1024,
  dailyDownloadBytes: 10 * 1024 * 1024 * 1024,
  uploadConcurrency: 3,
  downloadUrlTtlSeconds: 300,
};

type ConfigCache = { at: number; value: AppCenterConfig };
const holder = globalThis as unknown as { __heikaAppsConfigCache?: ConfigCache };
if (!holder.__heikaAppsConfigCache) {
  holder.__heikaAppsConfigCache = { at: 0, value: DEFAULT_APP_CENTER_CONFIG };
}

export function invalidateAppConfigCache() {
  holder.__heikaAppsConfigCache = { at: 0, value: DEFAULT_APP_CENTER_CONFIG };
}

function asBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (v === "true") return true;
  if (v === "false") return false;
  return fallback;
}

function asPositiveInt(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  if (i < min || i > max) return fallback;
  return i;
}

function asStringList(v: unknown, fallback: string[]): string[] {
  if (!Array.isArray(v)) return fallback;
  const list = v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().toLowerCase());
  return list.length ? list : fallback;
}

export async function getAppCenterConfig(): Promise<AppCenterConfig> {
  const cache = holder.__heikaAppsConfigCache!;
  if (Date.now() - cache.at < 5000) return cache.value;

  try {
    const db = appsAdminDb();
    const { data, error } = await db.from("app_center_settings").select("key,value");
    if (error || !data) return cache.value;
    const map = new Map((data as Array<{ key: string; value: unknown }>).map((r) => [r.key, r.value]));
    const config: AppCenterConfig = {
      appsEnabled: asBool(map.get("apps_enabled"), DEFAULT_APP_CENTER_CONFIG.appsEnabled),
      appsPaidEnabled: asBool(map.get("apps_paid_enabled"), DEFAULT_APP_CENTER_CONFIG.appsPaidEnabled),
      appsDeveloperEnabled: asBool(map.get("apps_developer_enabled"), DEFAULT_APP_CENTER_CONFIG.appsDeveloperEnabled),
      appsSubdomainEnabled: asBool(map.get("apps_subdomain_enabled"), DEFAULT_APP_CENTER_CONFIG.appsSubdomainEnabled),
      appsScannerRequired: asBool(map.get("apps_scanner_required"), DEFAULT_APP_CENTER_CONFIG.appsScannerRequired),
      maxFileBytes: asPositiveInt(map.get("max_file_bytes"), DEFAULT_MAX_FILE_BYTES, 1024 * 1024, 2 * 1024 * 1024 * 1024),
      allowedFileExtensions: asStringList(map.get("allowed_file_extensions"), DEFAULT_APP_CENTER_CONFIG.allowedFileExtensions),
      allowedFileMimes: asStringList(map.get("allowed_file_mimes"), DEFAULT_APP_CENTER_CONFIG.allowedFileMimes),
      perDeveloperStorageBytes: asPositiveInt(map.get("per_developer_storage_bytes"), DEFAULT_APP_CENTER_CONFIG.perDeveloperStorageBytes, 10 * 1024 * 1024, 100 * 1024 * 1024 * 1024),
      dailyUploadBytes: asPositiveInt(map.get("daily_upload_bytes"), DEFAULT_APP_CENTER_CONFIG.dailyUploadBytes, 10 * 1024 * 1024, 100 * 1024 * 1024 * 1024),
      dailyDownloadBytes: asPositiveInt(map.get("daily_download_bytes"), DEFAULT_APP_CENTER_CONFIG.dailyDownloadBytes, 100 * 1024 * 1024, 1024 * 1024 * 1024 * 1024),
      uploadConcurrency: asPositiveInt(map.get("upload_concurrency"), DEFAULT_APP_CENTER_CONFIG.uploadConcurrency, 1, 20),
      downloadUrlTtlSeconds: asPositiveInt(map.get("download_url_ttl_seconds"), DEFAULT_APP_CENTER_CONFIG.downloadUrlTtlSeconds, 30, 3600),
    };
    holder.__heikaAppsConfigCache = { at: Date.now(), value: config };
    return config;
  } catch {
    return cache.value;
  }
}

export async function requireAppsFeature(
  scope: "browse" | "developer" | "paid" = "browse",
  options?: { allowAdminBypass?: boolean; userRole?: string | null },
): Promise<AppCenterConfig> {
  const [siteFlags, config] = await Promise.all([getFlags(), getAppCenterConfig()]);
  if (siteFlags.mode === "maintenance") {
    throw new ApiError(503, "全站维护中，应用中心暂不可用");
  }
  const isAdmin = options?.allowAdminBypass && options?.userRole === "admin";
  if (!isAdmin) {
    if (!config.appsEnabled) {
      throw new ApiError(503, "HEIKA APPS 应用子平台尚未对普通用户开放", { code: "apps_disabled" });
    }
    if (scope === "developer" && !config.appsDeveloperEnabled) {
      throw new ApiError(503, "开发者工作台暂未开放", { code: "apps_developer_disabled" });
    }
    if (scope === "paid" && !config.appsPaidEnabled) {
      throw new ApiError(503, "应用付费分发功能暂未开放", { code: "apps_paid_disabled" });
    }
  }
  return config;
}
