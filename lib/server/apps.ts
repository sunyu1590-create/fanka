import crypto from "node:crypto";
import { ApiError } from "./api";
import { adminClient } from "./admin-client";
import { assertSafeHttpUrl, SafeFetchError } from "./safe-fetch";
import { getCachedOrFetch } from "./ttl-cache";

export const DEFAULT_MAX_APP_FILE_BYTES = 600 * 1024 * 1024; // 629,145,600 bytes (600 MB)

export const ALLOWED_APP_EXTENSIONS = new Set([
  "apk", "apks", "xapk", "apkm", "aab",
  "exe", "msi", "msix", "msixbundle", "appx",
  "dmg", "pkg",
  "appimage", "deb", "rpm", "flatpak", "snap",
  "zip", "gz", "xz", "bz2",
  "crx", "xpi",
  "ipa", "hap",
  "pdf", "json",
]);

export const SUPPORTED_APP_EXTENSIONS_SUMMARY =
  "APK / APKS / XAPK / AAB / EXE / MSI / MSIX / DMG / PKG / DEB / RPM / AppImage / Flatpak / Snap / IPA / HAP / ZIP 等";

export type AppPlatformSettings = {
  appsEnabled: boolean;
  maxFileBytes: number;
  allowedExtensions: string[];
  maxDeveloperStorageBytes: number;
};

export async function getAppPlatformSettings(): Promise<AppPlatformSettings> {
  return getCachedOrFetch(
    "apps:platform-settings",
    async () => {
      const db = adminClient();
      const { data } = await db.from("app_platform_settings").select("key,value");
      const map = new Map((data || []).map((r: { key: string; value: unknown }) => [r.key, r.value]));
      const rawMax = Number(map.get("max_file_bytes"));
      const rawStorage = Number(map.get("max_developer_storage_bytes"));
      const rawExts = map.get("allowed_extensions");
      return {
        appsEnabled: map.get("apps_enabled") !== false,
        maxFileBytes: Number.isFinite(rawMax) && rawMax > 0 ? rawMax : DEFAULT_MAX_APP_FILE_BYTES,
        allowedExtensions: Array.isArray(rawExts) ? rawExts.map(String) : [...ALLOWED_APP_EXTENSIONS],
        maxDeveloperStorageBytes: Number.isFinite(rawStorage) && rawStorage > 0 ? rawStorage : 2 * 1024 * 1024 * 1024,
      };
    },
    { ttlMs: 30_000, staleMs: 60_000 },
  );
}

/**
 * SSRF 防护：严格校验外链协议并拦截内网、回环、链路本地及云元数据地址。
 */
export function validateSafeExternalUrl(raw: string, fieldName = "外部链接"): string {
  try {
    return assertSafeHttpUrl(String(raw || "")).toString();
  } catch (err) {
    if (err instanceof SafeFetchError) {
      if (err.code === "invalid_protocol") throw new ApiError(400, `${fieldName}仅支持 HTTP/HTTPS 协议`);
      if (err.code === "credentials_forbidden") throw new ApiError(400, `${fieldName}不得包含账号凭证`);
      if (err.code === "blocked_host" || err.code === "blocked_ip") {
        throw new ApiError(400, `${fieldName}不允许指向内网、本地或保留地址`);
      }
    }
    throw new ApiError(400, `${fieldName}格式无效`);
  }
}

const SAFE_INTERNAL_MEDIA_PATH =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-(?:480|960))?\.(?:jpg|png|webp|gif|mp4|webm)$/i;

/**
 * 媒体图片/视频地址校验：允许站内 /api/v1/media 签名路由（含携带本站域名的绝对地址，统一归一化为相对路径），
 * 或经 SSRF 校验的外部 HTTP/HTTPS 链接。
 */
export function validateSafeMediaUrl(raw: string, fieldName = "媒体地址"): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) throw new ApiError(400, `${fieldName}不能为空`);
  const isInternalCandidate =
    trimmed.startsWith("/api/v1/media?") ||
    /^https?:\/\/[^/]+\/api\/v1\/media\?/i.test(trimmed);
  if (isInternalCandidate) {
    try {
      const parsed = new URL(trimmed, "https://heika.local");
      const mediaPath = parsed.searchParams.get("path") || "";
      if (parsed.pathname === "/api/v1/media" && SAFE_INTERNAL_MEDIA_PATH.test(mediaPath)) {
        const variant = parsed.searchParams.get("variant");
        const safeVariant = variant === "card" || variant === "feed" ? `&variant=${variant}` : "";
        return `/api/v1/media?path=${encodeURIComponent(mediaPath)}&redirect=1${safeVariant}`;
      }
    } catch {
      /* fall through to error */
    }
    throw new ApiError(400, `${fieldName}路径无效`);
  }
  return validateSafeExternalUrl(trimmed, fieldName);
}

export function sanitizeAppFileName(rawName: string): string {
  const base = String(rawName || "").split(/[/\\]/).pop() || "package";
  const cleaned = base.replace(/[\u0000-\u001f<>:"|?*]/g, "_").replace(/\.\.+/g, ".").trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new ApiError(400, "文件名无效");
  }
  return cleaned.slice(0, 140);
}

export function extractAppExtension(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".tar.gz")) return "gz";
  if (lower.endsWith(".tar.xz")) return "xz";
  if (lower.endsWith(".tar.bz2")) return "bz2";
  const parts = lower.split(".");
  return parts.length > 1 ? parts.pop() || "" : "";
}

const ZIP_MAGIC_EXTENSIONS = new Set([
  "zip", "apk", "apks", "xapk", "apkm", "aab", "msix", "msixbundle", "appx", "ipa", "hap", "xpi",
]);

export function verifyAppFileSignature(ext: string, bytes: Uint8Array): boolean {
  if (!bytes.length) return false;
  if (ZIP_MAGIC_EXTENSIONS.has(ext) || ext === "crx") {
    const isPk = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isCrx = ext === "crx" && bytes.length >= 4 && bytes[0] === 0x43 && bytes[1] === 0x72 && bytes[2] === 0x32 && bytes[3] === 0x34;
    return isPk || isCrx;
  }
  if (ext === "gz") return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (ext === "xz") {
    return (
      bytes.length >= 6 &&
      bytes[0] === 0xfd &&
      bytes[1] === 0x37 &&
      bytes[2] === 0x7a &&
      bytes[3] === 0x58 &&
      bytes[4] === 0x5a &&
      bytes[5] === 0x00
    );
  }
  if (ext === "bz2") return bytes.length >= 3 && bytes[0] === 0x42 && bytes[1] === 0x5a && bytes[2] === 0x68;
  if (ext === "pdf") return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (ext === "exe") return bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a;
  if (ext === "msi") return bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (ext === "pkg") return bytes.length >= 4 && bytes[0] === 0x78 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21;
  if (ext === "rpm") return bytes.length >= 4 && bytes[0] === 0xed && bytes[1] === 0xab && bytes[2] === 0xee && bytes[3] === 0xdb;
  if (ext === "deb") return bytes.length >= 7 && String.fromCharCode(...bytes.slice(0, 7)) === "!<arch>";
  if (ext === "appimage") return bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46;
  if (ext === "dmg" || ext === "flatpak" || ext === "snap") return true;
  if (ext === "json") {
    try {
      JSON.parse(new TextDecoder().decode(bytes.slice(0, Math.min(bytes.length, 262144))));
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

export function sha256Hex(bytes: Uint8Array): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

/**
 * 从已完成且受保护的商城表 `store_entitlements` 实时核验用户是否拥有该应用的付费权益。
 * 不复制余额、不信任客户端参数；退款或撤销后 `status` 变为 `revoked`，此处立即拒绝。
 */
export async function resolveUserStoreEntitlementsForApp(userId: string | null, appId: string) {
  const db = adminClient();
  const { data: links } = await db
    .from("app_product_links")
    .select("product_id,entitlement_key,store_products(id,title,price_points,status)")
    .eq("app_id", appId)
    .eq("active", true);

  const activeLinks = (links || []).filter((l: Record<string, unknown>) => {
    const prod = l.store_products as Record<string, unknown> | null;
    return Boolean(prod);
  });

  const productIds = activeLinks.map((l: Record<string, unknown>) => String(l.product_id));
  const ownedSet = new Set<string>();
  if (userId && productIds.length) {
    const { data: ents } = await db
      .from("store_entitlements")
      .select("product_id,status")
      .eq("user_id", userId)
      .in("product_id", productIds)
      .eq("status", "active");
    for (const e of ents || []) ownedSet.add(String(e.product_id));
  }

  return activeLinks.map((l: Record<string, unknown>) => {
    const prod = l.store_products as Record<string, unknown>;
    const pid = String(l.product_id);
    return {
      productId: pid,
      entitlementKey: String(l.entitlement_key || "pro_access"),
      title: String(prod.title || "应用权益"),
      priceCoins: Number(prod.price_points || 0),
      productStatus: String(prod.status || "off_sale"),
      owned: ownedSet.has(pid),
    };
  });
}

/** 仅向公众暴露已批准快照字段，不泄漏审核备注、邮箱或内部扫描细节。 */
export function publicAppDTO(
  app: Record<string, unknown>,
  revision: Record<string, unknown> | null,
  extras?: {
    developer?: Record<string, unknown> | null;
    category?: Record<string, unknown> | null;
    channels?: Record<string, unknown>[];
    versions?: Record<string, unknown>[];
    priceCoins?: number;
  },
) {
  const ratingCount = Number(app.rating_count || 0);
  const ratingSum = Number(app.rating_sum || 0);
  return {
    id: app.id,
    slug: app.slug,
    status: app.status,
    sourceType: (app.source_type as string) || "original",
    originalAuthor: (app.original_author as string | null) ?? null,
    originalUrl: (app.original_url as string | null) ?? null,
    repostCommitmentAcceptedAt: (app.repost_commitment_accepted_at as string | null) ?? null,
    createdAt: (app.created_at as string | null) ?? null,
    isOpenSource: Boolean(app.is_open_source),
    license: app.license ?? null,
    pricingType: app.pricing_type || "free",
    priceCoins: extras?.priceCoins ?? 0,
    featured: Boolean(app.featured),
    viewCount: Number(app.view_count || 0),
    acquisitionCount: Number(app.acquisition_count || 0),
    favoriteCount: Number(app.favorite_count || 0),
    ratingAverage: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : 0,
    ratingCount,
    name: revision?.name || app.slug,
    tagline: revision?.tagline || "",
    description: revision?.description || "",
    iconUrl: revision?.icon_url ?? null,
    coverUrl: revision?.cover_url ?? null,
    screenshots: Array.isArray(revision?.screenshots) ? revision.screenshots : [],
    videoUrl: revision?.video_url ?? null,
    features: Array.isArray(revision?.features) ? revision.features : [],
    privacySummary: revision?.privacy_summary || "",
    permissionsSummary: Array.isArray(revision?.permissions_summary) ? revision.permissions_summary : [],
    developer: extras?.developer
      ? {
          id: extras.developer.id,
          slug: extras.developer.slug,
          displayName: extras.developer.display_name,
          bio: extras.developer.bio || "",
          avatarUrl: extras.developer.avatar_url ?? null,
          websiteUrl: extras.developer.website_url ?? null,
          verified: Boolean(extras.developer.verified),
        }
      : null,
    category: extras?.category
      ? {
          id: extras.category.id,
          slug: extras.category.slug,
          name: extras.category.name,
        }
      : null,
    channels: (extras?.channels || []).map((ch) => ({
      id: ch.id,
      channelType: ch.channel_type,
      label: ch.label,
      url: ch.url ?? null,
      fileId: ch.file_id ?? null,
      targetPlatforms: Array.isArray(ch.target_platforms) ? ch.target_platforms : [],
      priority: Number(ch.priority || 100),
      requiresEntitlementKey: ch.requires_entitlement_key ?? null,
      isAvailable: Boolean(ch.is_available),
    })),
    versions: (extras?.versions || []).map((v) => ({
      id: v.id,
      versionName: v.version_name,
      versionCode: Number(v.version_code || 1),
      changelog: v.changelog || "",
      minOs: v.min_os ?? null,
      architectures: Array.isArray(v.architectures) ? v.architectures : [],
      status: v.status,
      isLatest: Boolean(v.is_latest),
      createdAt: v.created_at,
    })),
    updatedAt: app.updated_at,
  };
}
