import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  extractAppExtension,
  getAppPlatformSettings,
  sanitizeAppFileName,
  verifyAppFileSignature,
} from "@/lib/server/apps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADER_SAMPLE_BYTES = 262_144; // 256 KB, matches JSON/magic-byte verification in verifyAppFileSignature

function toInternalStorageUrl(signedUrl: string): string | null {
  const idx = signedUrl.indexOf("/storage/v1/object/sign/");
  if (idx === -1) return null;
  const suffix = signedUrl.slice(idx + "/storage/v1".length);
  return `http://storage:5000${suffix}`;
}

async function fetchSignedObjectStream(signedUrl: string): Promise<Response> {
  const internalUrl = toInternalStorageUrl(signedUrl);
  if (internalUrl) {
    try {
      const res = await fetch(internalUrl, {
        redirect: "manual",
        signal: AbortSignal.timeout(120_000),
      });
      if (res.ok && res.body) return res;
      await res.body?.cancel().catch(() => undefined);
    } catch {
      /* fall back to public URL outside docker network */
    }
  }
  const fallback = await fetch(signedUrl, {
    redirect: "manual",
    signal: AbortSignal.timeout(120_000),
  });
  if (!fallback.ok || !fallback.body) {
    await fallback.body?.cancel().catch(() => undefined);
    throw new ApiError(400, "无法读取已上传的安装包，请重新上传");
  }
  return fallback;
}

/**
 * 流式计算整包 SHA-256 并截取头部 256KB 校验文件魔数，峰值内存 < 2MB。
 */
async function streamVerifyUploadedPackage(
  signedUrl: string,
  maxAllowedBytes: number,
): Promise<{ actualSize: number; sha256: string; headBytes: Uint8Array }> {
  const res = await fetchSignedObjectStream(signedUrl);
  const reader = res.body!.getReader();
  const hash = crypto.createHash("sha256");
  const headChunks: Uint8Array[] = [];
  let headTotal = 0;
  let actualSize = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      actualSize += value.byteLength;
      if (actualSize > maxAllowedBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiError(413, "文件实际大小超出服务端上限");
      }
      hash.update(value);
      if (headTotal < HEADER_SAMPLE_BYTES) {
        const take = Math.min(value.byteLength, HEADER_SAMPLE_BYTES - headTotal);
        headChunks.push(value.subarray(0, take));
        headTotal += take;
      }
    }
  } finally {
    reader.releaseLock();
  }

  const headBytes = new Uint8Array(headTotal);
  let offset = 0;
  for (const chunk of headChunks) {
    headBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { actualSize, sha256: hash.digest("hex"), headBytes };
}

/**
 * 确认应用安装包直传落盘、流式校验签名与 SHA-256，并挂载为隔离待审的黑卡托管下载渠道。
 * 注：当前环境未部署 clamscan，保持诚实隔离态 quarantined，严禁伪造 clean。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const settings = await getAppPlatformSettings();
    if (!settings.appsEnabled) throw new ApiError(503, "HEIKA APPS 上传服务暂未开启");

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const appId = uuid(body.appId, "应用 ID");
    const versionId = body.versionId ? uuid(body.versionId, "版本 ID") : null;
    const storagePath = String(body.storagePath || "").trim();
    const expectedSha = typeof body.sha256 === "string" && body.sha256.trim()
      ? body.sha256.trim().toLowerCase()
      : null;

    const pathRe = new RegExp(`^${appId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[a-z0-9]{1,10}$`, "i");
    if (!pathRe.test(storagePath)) {
      throw new ApiError(400, "上传路径无效，请重新上传");
    }

    const safeName = sanitizeAppFileName(String(body.fileName || "package"));
    const ext = extractAppExtension(safeName);
    const pathExt = storagePath.split(".").pop()?.toLowerCase() || "";
    if (!ext || ext !== pathExt || !settings.allowedExtensions.map((e) => e.toLowerCase()).includes(ext)) {
      throw new ApiError(400, `不支持 .${ext || "unknown"} 文件格式`);
    }
    const mimeType =
      typeof body.mimeType === "string" && body.mimeType.trim()
        ? body.mimeType.trim().slice(0, 120)
        : "application/octet-stream";

    const admin = adminClient();
    const { data: app } = await admin
      .from("apps")
      .select("id,owner_user_id,developer_id")
      .eq("id", appId)
      .maybeSingle();
    if (!app) throw new ApiError(404, "应用不存在");

    let canUpload = app.owner_user_id === user!.id;
    if (!canUpload && app.developer_id) {
      const { data: mem } = await admin
        .from("developer_members")
        .select("role")
        .eq("developer_id", app.developer_id)
        .eq("user_id", user!.id)
        .is("revoked_at", null)
        .maybeSingle();
      canUpload = mem?.role === "owner" || mem?.role === "maintainer";
    }
    if (!canUpload) throw new ApiError(403, "无权为该应用上传安装包");

    const { data: dupRow } = await admin
      .from("app_files")
      .select("id")
      .eq("storage_path", storagePath)
      .maybeSingle();
    if (dupRow) {
      throw new ApiError(409, "该安装包已完成登记，请勿重复提交");
    }

    const fileKey = storagePath.split("/").pop() || "";
    const { data: objects, error: listErr } = await admin.storage
      .from("app-packages")
      .list(appId, { limit: 100, search: fileKey });
    dbError(listErr);
    const storedObj = (objects || []).find((o) => o.name === fileKey);
    if (!storedObj) {
      throw new ApiError(404, "未找到已上传的安装包文件，请重新上传");
    }

    const reportedSize = Number((storedObj.metadata as { size?: number } | undefined)?.size ?? 0);
    const removeObject = () => admin.storage.from("app-packages").remove([storagePath]).catch(() => undefined);
    if (reportedSize <= 0) {
      await removeObject();
      throw new ApiError(400, "安装包文件内容为空，请重新上传");
    }
    if (reportedSize > settings.maxFileBytes) {
      await removeObject();
      const limitMb = Math.round(settings.maxFileBytes / (1024 * 1024));
      throw new ApiError(413, `单文件大小超出限制（上限 ${limitMb} MB）`);
    }

    // 落库前按真实文件大小复核开发者累计存储配额
    const { data: existingFiles } = await admin
      .from("app_files")
      .select("size_bytes")
      .eq("uploader_id", user!.id)
      .eq("recalled", false);
    const usedBytes = (existingFiles || []).reduce((s, r) => s + Number(r.size_bytes || 0), 0);
    if (usedBytes + reportedSize > settings.maxDeveloperStorageBytes) {
      await removeObject();
      throw new ApiError(413, "开发者存储空间配额已满，请先撤回旧版本安装包或联系管理员");
    }

    const { data: signed, error: signErr } = await admin.storage
      .from("app-packages")
      .createSignedUrl(storagePath, 180);
    dbError(signErr);
    if (!signed?.signedUrl) {
      throw new ApiError(503, "签发校验读取地址失败，请稍后重试");
    }

    let verified: { actualSize: number; sha256: string; headBytes: Uint8Array };
    try {
      verified = await streamVerifyUploadedPackage(signed.signedUrl, settings.maxFileBytes);
    } catch (err) {
      await removeObject();
      throw err;
    }

    if (verified.actualSize <= 0) {
      await removeObject();
      throw new ApiError(400, "安装包文件内容为空，请重新上传");
    }
    if (!verifyAppFileSignature(ext, verified.headBytes)) {
      await removeObject();
      throw new ApiError(400, "文件头签名与扩展名不一致，疑似损坏或格式伪造");
    }
    if (expectedSha && expectedSha !== verified.sha256) {
      await removeObject();
      throw new ApiError(400, "文件 SHA-256 校验不一致，请重新上传");
    }

    const scanStatus = "quarantined" as const;
    const scanSummary = "已通过魔数签名与 SHA-256 校验；当前环境未部署病毒扫描引擎，已隔离等待扫描或管理员复核放行";

    const { data: fileRow, error: insErr } = await admin
      .from("app_files")
      .insert({
        app_id: appId,
        version_id: versionId,
        uploader_id: user!.id,
        storage_bucket: "app-packages",
        storage_path: storagePath,
        file_name: safeName,
        size_bytes: verified.actualSize,
        mime_type: mimeType,
        sha256: verified.sha256,
        scan_status: scanStatus,
        scan_summary: scanSummary,
      })
      .select("*")
      .single();
    if (insErr) {
      await removeObject();
      dbError(insErr);
    }

    await admin.from("app_channels").insert({
      app_id: appId,
      version_id: versionId,
      file_id: fileRow.id,
      channel_type: "heika_hosted",
      label: `官方托管安装包 (${safeName})`,
      priority: 10,
      is_available: false,
      safety_status: "pending",
    });

    return {
      file: {
        id: fileRow.id,
        fileName: fileRow.file_name,
        sizeBytes: fileRow.size_bytes,
        sha256: fileRow.sha256,
        scanStatus: fileRow.scan_status,
        scanSummary: fileRow.scan_summary,
      },
    };
  });
}
