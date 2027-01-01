import { NextRequest } from "next/server";
import { execFile } from "node:child_process";
import { writeFile, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  extractAppExtension,
  getAppPlatformSettings,
  sanitizeAppFileName,
  sha256Hex,
  verifyAppFileSignature,
} from "@/lib/server/apps";

export const runtime = "nodejs";
const execFileAsync = promisify(execFile);

async function runRealScanner(bytes: Uint8Array, ext: string): Promise<{ status: "clean" | "infected" | "quarantined"; summary: string }> {
  const tmpFile = path.join(os.tmpdir(), `heika-scan-${crypto.randomUUID()}.${ext || "bin"}`);
  try {
    await writeFile(tmpFile, bytes);
    await execFileAsync("clamscan", ["--no-summary", tmpFile], { timeout: 25_000 });
    return { status: "clean", summary: "已通过 ClamAV 恶意代码扫描、魔数签名与 SHA-256 校验" };
  } catch (err) {
    const code = (err as { code?: number | string })?.code;
    if (code === 1) {
      return { status: "infected", summary: "ClamAV 检测到潜在恶意特征，已隔离禁止分发" };
    }
    // 未部署 clamscan 或扫描服务不可用时，严禁伪造扫描通过：保持隔离态并记录真实原因
    return {
      status: "quarantined",
      summary: "已通过魔数签名与 SHA-256 校验；当前环境未部署病毒扫描引擎，已隔离等待扫描或管理员复核放行",
    };
  } finally {
    await unlink(tmpFile).catch(() => undefined);
  }
}

const LEGACY_MULTIPART_MAX_BYTES = 100 * 1024 * 1024;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const settings = await getAppPlatformSettings();
    if (!settings.appsEnabled) throw new ApiError(503, "HEIKA APPS 上传服务暂未开启");

    const contentLen = Number(req.headers.get("content-length") || 0);
    if (contentLen > LEGACY_MULTIPART_MAX_BYTES + 2 * 1024 * 1024) {
      const limitMb = Math.round(settings.maxFileBytes / (1024 * 1024));
      throw new ApiError(413, `单文件超过 100 MB 请刷新网页或使用新版客户端直传上传（上限 ${limitMb} MB）`);
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new ApiError(400, "请选择要上传的应用包文件");

    const appId = uuid(form.get("appId"), "应用 ID");
    const versionIdRaw = form.get("versionId");
    const versionId = versionIdRaw ? uuid(versionIdRaw, "版本 ID") : null;
    const expectedSha = typeof form.get("sha256") === "string" ? String(form.get("sha256")).trim().toLowerCase() : null;

    if (file.size > settings.maxFileBytes) {
      const limitMb = Math.round(settings.maxFileBytes / (1024 * 1024));
      throw new ApiError(413, `单文件大小超出限制（上限 ${limitMb} MB）`);
    }
    if (file.size > LEGACY_MULTIPART_MAX_BYTES) {
      const limitMb = Math.round(settings.maxFileBytes / (1024 * 1024));
      throw new ApiError(413, `单文件超过 100 MB 请刷新网页或使用新版客户端直传上传（上限 ${limitMb} MB）`);
    }

    const safeName = sanitizeAppFileName(file.name);
    const ext = extractAppExtension(safeName);
    if (!ext || !settings.allowedExtensions.map((e) => e.toLowerCase()).includes(ext)) {
      throw new ApiError(400, `不支持 .${ext || "unknown"} 文件格式`);
    }

    const admin = adminClient();
    const { data: app } = await admin.from("apps").select("id,owner_user_id,developer_id").eq("id", appId).maybeSingle();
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

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > settings.maxFileBytes) {
      throw new ApiError(413, "文件实际大小超出服务端上限");
    }
    if (!verifyAppFileSignature(ext, bytes)) {
      throw new ApiError(400, "文件头签名与扩展名不一致，疑似损坏或格式伪造");
    }

    const actualSha = sha256Hex(bytes);
    if (expectedSha && expectedSha !== actualSha) {
      throw new ApiError(400, "文件 SHA-256 校验不一致，请重新上传");
    }

    const scan = await runRealScanner(bytes, ext);
    if (scan.status === "infected") {
      throw new ApiError(422, scan.summary);
    }

    // 校验开发者累计存储配额（默认 2GB）
    const { data: existingFiles } = await admin
      .from("app_files")
      .select("size_bytes")
      .eq("uploader_id", user!.id)
      .eq("recalled", false);
    const usedBytes = (existingFiles || []).reduce((s, r) => s + Number(r.size_bytes || 0), 0);
    if (usedBytes + bytes.byteLength > settings.maxDeveloperStorageBytes) {
      throw new ApiError(413, "开发者存储空间配额已满，请先撤回旧版本安装包或联系管理员");
    }

    // 使用纯 ASCII 路径避免中文/空格文件名触发 Storage Invalid key
    const storagePath = `${appId}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await admin.storage.from("app-packages").upload(storagePath, bytes, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });
    if (upErr) throw new ApiError(503, "文件存储失败，请稍后重试");

    const { data: fileRow, error: insErr } = await admin
      .from("app_files")
      .insert({
        app_id: appId,
        version_id: versionId,
        uploader_id: user!.id,
        storage_bucket: "app-packages",
        storage_path: storagePath,
        file_name: safeName,
        size_bytes: bytes.byteLength,
        mime_type: file.type || "application/octet-stream",
        sha256: actualSha,
        scan_status: scan.status,
        scan_summary: scan.summary,
      })
      .select("*")
      .single();
    if (insErr) {
      await admin.storage.from("app-packages").remove([storagePath]).catch(() => undefined);
      dbError(insErr);
    }

    // 自动挂载为黑卡托管下载渠道；未通过自动扫描的文件保持不可用，待管理员人工核验放行后自动激活
    await admin.from("app_channels").insert({
      app_id: appId,
      version_id: versionId,
      file_id: fileRow.id,
      channel_type: "heika_hosted",
      label: `官方托管安装包 (${safeName})`,
      priority: 10,
      is_available: scan.status === "clean",
      safety_status: scan.status === "clean" ? "verified" : "pending",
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
