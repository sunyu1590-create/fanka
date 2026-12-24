import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { ApiError, dbError, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { mediaBucketForPath } from "@/lib/media-path";
import { upsertMediaAsset, sha256Hex } from "@/lib/server/media-assets";
import { validateSafeExternalUrl, validateSafeMediaUrl } from "@/lib/server/apps";
import { parseGithubRepoUrl } from "@/lib/server/apps-repost-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifyBatchToken(req: NextRequest) {
  const configured = (process.env.HEIKA_BATCH_PUBLISH_TOKEN || "").trim();
  if (!configured || configured.length < 24) {
    throw new ApiError(404, "Not found");
  }
  const auth = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!m) throw new ApiError(401, "Missing bearer token");
  const presented = m[1].trim();
  const a = Buffer.from(configured, "utf8");
  const b = Buffer.from(presented, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new ApiError(401, "Invalid bearer token");
  }
}

async function resolveTargetDeveloper(admin: ReturnType<typeof adminClient>, devSlugOrName?: string) {
  const envUserId = (process.env.HEIKA_BATCH_PUBLISH_USER_ID || "").trim();
  if (envUserId) {
    const { data: dev } = await admin
      .from("developers")
      .select("*")
      .eq("owner_user_id", envUserId)
      .maybeSingle();
    if (dev) return { dev, userId: envUserId };
  }
  const queryName = (devSlugOrName || "黑卡搬运团").trim();
  const { data: byName } = await admin
    .from("developers")
    .select("*")
    .eq("display_name", queryName)
    .limit(1)
    .maybeSingle();
  if (byName && byName.owner_user_id) {
    return { dev: byName, userId: String(byName.owner_user_id) };
  }
  throw new ApiError(404, `未找到目标开发者账号：${queryName}`);
}

function slugify(input: string) {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const clean = base.replace(/[\u4e00-\u9fa5]/g, "") || "app";
  return `${clean.replace(/^-+|-+$/g, "") || "app"}-${Math.random().toString(36).slice(2, 7)}`;
}

async function validateMediaMagic(file: File): Promise<{ ext: "jpg" | "png" | "webp" | "gif" | "mp4" | "webm"; mime: string }> {
  const isImage = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type);
  const isVideo = ["video/mp4", "video/webm"].includes(file.type);
  if ((!isImage && !isVideo) || !file.size) {
    throw new ApiError(400, "仅支持 JPG、PNG、WebP、GIF 图片（≤ 4 MB）或 MP4、WebM 动图视频（≤ 12 MB）");
  }
  if (isImage && file.size > 4 * 1024 * 1024) {
    throw new ApiError(400, "仅支持不超过 4 MB 的 JPG、PNG、WebP、GIF 图片");
  }
  if (isVideo && file.size > 12 * 1024 * 1024) {
    throw new ApiError(400, "动图 MP4/WebM 视频不能超过 12 MB");
  }
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  const gif = String.fromCharCode(...bytes.slice(0, 3)) === "GIF";
  const mp4 = bytes.length >= 8 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp";
  const webm = bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (file.type === "image/jpeg" && jpg) return { ext: "jpg", mime: "image/jpeg" };
  if (file.type === "image/png" && png) return { ext: "png", mime: "image/png" };
  if (file.type === "image/webp" && webp) return { ext: "webp", mime: "image/webp" };
  if (file.type === "image/gif" && gif) return { ext: "gif", mime: "image/gif" };
  if (file.type === "video/mp4" && mp4) return { ext: "mp4", mime: "video/mp4" };
  if (file.type === "video/webm" && webm) return { ext: "webm", mime: "video/webm" };
  throw new ApiError(400, "媒体文件内容与格式不符");
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    verifyBatchToken(req);
    const admin = adminClient();
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new ApiError(400, "缺少 file 文件字段");
      const devName = typeof form.get("developer") === "string" ? String(form.get("developer")) : undefined;
      const { userId } = await resolveTargetDeveloper(admin, devName);
      const { ext, mime } = await validateMediaMagic(file);

      const uploadId = crypto.randomUUID();
      const storagePath = `${userId}/${uploadId}.${ext}`;
      const bucket = mediaBucketForPath(storagePath);
      const buffer = Buffer.from(await file.arrayBuffer());
      const checksum = sha256Hex(buffer);

      const { error: upErr } = await admin.storage.from(bucket).upload(storagePath, buffer, {
        contentType: mime,
        upsert: true,
        cacheControl: "31536000",
      });
      if (upErr) dbError(upErr);

      const { error: assetErr } = await upsertMediaAsset(admin, {
        userId,
        uploadId,
        storagePath,
        thumbnailPath: storagePath,
        retinaPath: storagePath,
        width: null,
        height: null,
        byteSize: buffer.byteLength,
        mimeType: mime,
        checksum,
        clientType: "batch_publish",
        clientVersion: "1.0",
      });
      dbError(assetErr);

      return {
        path: storagePath,
        url: `/api/v1/media?path=${encodeURIComponent(storagePath)}&redirect=1`,
        byteSize: buffer.byteLength,
        mimeType: mime,
        checksumSha256: checksum,
      };
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action || "");
    const { dev, userId } = await resolveTargetDeveloper(
      admin,
      typeof body.developer === "string" ? body.developer : undefined,
    );

    if (action === "status") {
      const [catsRes, appsRes] = await Promise.all([
        admin.from("app_categories").select("id,slug,name").order("sort_order", { ascending: true }),
        admin
          .from("apps")
          .select("id,slug,status,category_id,public_revision_id,updated_at")
          .eq("developer_id", dev.id)
          .order("updated_at", { ascending: false })
          .limit(50),
      ]);
      dbError(catsRes.error);
      dbError(appsRes.error);
      const appIds = (appsRes.data || []).map((a) => String(a.id));
      const { data: revs } = appIds.length
        ? await admin
            .from("app_revisions")
            .select("app_id,revision_number,status,name,tagline,icon_url,cover_url")
            .in("app_id", appIds)
            .order("revision_number", { ascending: false })
        : { data: [] };
      const latestMap = new Map<string, Record<string, unknown>>();
      for (const r of revs || []) {
        const key = String(r.app_id);
        if (!latestMap.has(key)) latestMap.set(key, r as Record<string, unknown>);
      }
      return {
        developer: { id: dev.id, slug: dev.slug, displayName: dev.display_name, ownerUserId: userId },
        categories: catsRes.data || [],
        apps: (appsRes.data || []).map((a) => ({
          ...a,
          latestRevision: latestMap.get(String(a.id)) || null,
        })),
      };
    }

    if (action === "upsert_app") {
      const name = textField(body.name, "应用名称", 1, 80);
      const tagline = typeof body.tagline === "string" ? body.tagline.trim().slice(0, 140) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 20000) : "";
      let categoryId: number | null = Number(body.categoryId) || null;
      if (!categoryId && typeof body.categorySlug === "string" && body.categorySlug.trim()) {
        const { data: cat } = await admin
          .from("app_categories")
          .select("id")
          .eq("slug", body.categorySlug.trim())
          .maybeSingle();
        if (cat?.id) categoryId = Number(cat.id);
      }
      const isOpenSource = Boolean(body.isOpenSource);
      const license = typeof body.license === "string" ? body.license.trim().slice(0, 60) || null : null;
      const pricingType = ["free", "paid", "freemium"].includes(String(body.pricingType)) ? String(body.pricingType) : "free";
      const submitForReview = Boolean(body.submitForReview);
      const iconUrl = body.iconUrl ? validateSafeMediaUrl(String(body.iconUrl), "图标地址") : null;
      const coverUrl = body.coverUrl ? validateSafeMediaUrl(String(body.coverUrl), "封面地址") : null;
      const videoUrl = body.videoUrl ? validateSafeMediaUrl(String(body.videoUrl), "演示视频地址") : null;
      const screenshots = Array.isArray(body.screenshots)
        ? body.screenshots.filter((s): s is string => typeof s === "string").slice(0, 8).map((u) => validateSafeMediaUrl(u, "截图地址"))
        : [];
      const features = Array.isArray(body.features)
        ? body.features.filter((f): f is string => typeof f === "string").map((f) => f.trim()).filter(Boolean).slice(0, 12)
        : [];
      const tags = Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean).slice(0, 6)
        : [];
      const privacySummary = typeof body.privacySummary === "string" ? body.privacySummary.trim().slice(0, 1000) : "";

      // 自动识别 GitHub 来源并绑定 original_url / source_type，确保上游 Release 自动巡检生效
      let detectedGithubUrl: string | null = null;
      let detectedGithubOwner: string | null = null;
      const rawOriginalUrl = typeof body.originalUrl === "string" ? body.originalUrl.trim() : "";
      const origParsed = parseGithubRepoUrl(rawOriginalUrl);
      if (origParsed) {
        detectedGithubUrl = `https://github.com/${origParsed.owner}/${origParsed.repo}`;
        detectedGithubOwner = origParsed.owner;
      } else if (Array.isArray(body.channels)) {
        for (const ch of body.channels as Record<string, unknown>[]) {
          const p = parseGithubRepoUrl(String(ch?.url || ""));
          if (p) {
            detectedGithubUrl = `https://github.com/${p.owner}/${p.repo}`;
            detectedGithubOwner = p.owner;
            break;
          }
        }
      }
      const explicitSourceType = typeof body.sourceType === "string" ? body.sourceType.trim() : "";
      const sourceType = ["original", "repost", "fork"].includes(explicitSourceType)
        ? explicitSourceType
        : detectedGithubUrl
          ? "repost"
          : "original";
      const originalUrl = detectedGithubUrl || (rawOriginalUrl ? validateSafeExternalUrl(rawOriginalUrl, "来源链接") : null);
      const originalAuthor =
        typeof body.originalAuthor === "string" && body.originalAuthor.trim()
          ? body.originalAuthor.trim().slice(0, 80)
          : detectedGithubOwner;

      let appId: string | null = body.appId ? uuid(body.appId, "应用 ID") : null;
      if (!appId && body.matchByName !== false) {
        const { data: revMatch } = await admin
          .from("app_revisions")
          .select("app_id,apps!app_revisions_app_id_fkey!inner(id,developer_id,status)")
          .eq("name", name)
          .eq("apps.developer_id", dev.id)
          .order("revision_number", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (revMatch?.app_id) appId = String(revMatch.app_id);
      }

      let existingApp: Record<string, unknown> | null = null;
      if (appId) {
        const { data } = await admin.from("apps").select("*").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
        if (!data) throw new ApiError(404, "应用不存在或无权编辑");
        existingApp = data as Record<string, unknown>;
        await admin
          .from("apps")
          .update({
            category_id: categoryId,
            is_open_source: isOpenSource,
            license,
            pricing_type: pricingType,
            source_type: sourceType,
            ...(originalUrl ? { original_url: originalUrl } : {}),
            ...(originalAuthor ? { original_author: originalAuthor } : {}),
            ...(submitForReview && existingApp.status === "draft" ? { status: "pending_review" } : {}),
            deleted_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", appId);
      } else {
        const { data: createdApp, error: createErr } = await admin
          .from("apps")
          .insert({
            slug: slugify(name),
            owner_user_id: userId,
            developer_id: dev.id,
            category_id: categoryId,
            status: submitForReview ? "pending_review" : "draft",
            is_open_source: isOpenSource,
            license,
            pricing_type: pricingType,
            price_coins: 0,
            source_type: sourceType,
            original_url: originalUrl,
            original_author: originalAuthor,
          })
          .select("*")
          .single();
        dbError(createErr);
        existingApp = createdApp as Record<string, unknown>;
        appId = String(createdApp.id);
      }

      const { data: latestRev } = await admin
        .from("app_revisions")
        .select("id,revision_number,status,version_lock")
        .eq("app_id", appId)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      const revStatus = submitForReview ? "pending_review" : "draft";
      const nowIso = new Date().toISOString();
      let revision: Record<string, unknown>;
      if (latestRev && (latestRev.status === "draft" || latestRev.status === "rejected" || latestRev.status === "changes_requested" || latestRev.status === "pending_review")) {
        const { data, error } = await admin
          .from("app_revisions")
          .update({
            status: revStatus,
            version_lock: Number(latestRev.version_lock || 1) + 1,
            name,
            tagline,
            description,
            icon_url: iconUrl,
            cover_url: coverUrl,
            video_url: videoUrl,
            screenshots,
            features,
            privacy_summary: privacySummary,
            submitted_by: userId,
            submitted_at: submitForReview ? nowIso : null,
            updated_at: nowIso,
          })
          .eq("id", latestRev.id)
          .select("*")
          .single();
        dbError(error);
        revision = data as Record<string, unknown>;
      } else {
        const nextNum = Number(latestRev?.revision_number || 0) + 1;
        const { data, error } = await admin
          .from("app_revisions")
          .insert({
            app_id: appId,
            revision_number: nextNum,
            status: revStatus,
            name,
            tagline,
            description,
            icon_url: iconUrl,
            cover_url: coverUrl,
            video_url: videoUrl,
            screenshots,
            features,
            privacy_summary: privacySummary,
            submitted_by: userId,
            submitted_at: submitForReview ? nowIso : null,
          })
          .select("*")
          .single();
        dbError(error);
        revision = data as Record<string, unknown>;
      }

      if (tags.length) {
        await admin.from("app_tags").delete().eq("app_id", appId);
        await admin.from("app_tags").insert(tags.map((tag) => ({ app_id: appId, tag })));
      }

      if (Array.isArray(body.channels) && body.channels.length) {
        const ALLOWED_TYPES = new Set([
          "heika_hosted",
          "web_app",
          "wechat_miniprogram",
          "github",
          "third_party_store",
          "agent_platform",
          "external_download",
        ]);
        const rows = [];
        for (let i = 0; i < body.channels.length; i += 1) {
          const ch = body.channels[i] as Record<string, unknown>;
          const rawType = String(ch.channelType || ch.type || "web_app");
          const mappedType = rawType === "official_site" ? "external_download" : rawType;
          if (!ALLOWED_TYPES.has(mappedType)) continue;
          const url = validateSafeExternalUrl(String(ch.url || ""), "渠道链接");
          rows.push({
            app_id: appId,
            channel_type: mappedType,
            label: String(ch.label || mappedType).trim().slice(0, 60),
            url,
            priority: (i + 1) * 10,
            is_available: true,
            safety_status: "verified",
          });
        }
        if (rows.length) {
          await admin.from("app_channels").delete().eq("app_id", appId).is("file_id", null);
          const { error: chErr } = await admin.from("app_channels").insert(rows);
          dbError(chErr);
        }
      }

      if (typeof body.versionName === "string" && body.versionName.trim()) {
        const vName = body.versionName.trim().slice(0, 40);
        const changelogText = typeof body.changelog === "string" ? body.changelog.trim().slice(0, 3500) : "";
        const { data: exVer } = await admin
          .from("app_versions")
          .select("id")
          .eq("app_id", appId)
          .eq("version_name", vName)
          .maybeSingle();
        if (exVer) {
          if (changelogText) {
            await admin.from("app_versions").update({ changelog: changelogText, is_latest: true }).eq("id", exVer.id);
          }
        } else {
          await admin.from("app_versions").update({ is_latest: false }).eq("app_id", appId).eq("is_latest", true);
          await admin.from("app_versions").insert({
            app_id: appId,
            version_name: vName,
            changelog: changelogText,
            is_latest: true,
          });
        }
      }

      return {
        appId,
        slug: existingApp?.slug || null,
        revisionId: revision.id,
        revisionStatus: revision.status,
        iconUrl,
        coverUrl,
        screenshotCount: screenshots.length,
      };
    }

    throw new ApiError(400, `未知操作：${action}`);
  });
}
