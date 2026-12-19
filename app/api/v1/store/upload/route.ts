import { NextRequest } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { ATTACHMENT_MIME } from "@/lib/attachments";

const ALLOWED_PRODUCT_MIME = new Set(Object.values(ATTACHMENT_MIME));

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_FILE = 30 * 1024 * 1024;
const MAX_IMAGE = 6 * 1024 * 1024;
const MAX_MEDIA_VIDEO = 100 * 1024 * 1024;
const MAX_PROOF = 8 * 1024 * 1024;
const MAX_REPORT_EVIDENCE = 4 * 1024 * 1024;
const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_MIME = new Set(["video/mp4", "video/webm"]);
const DANGEROUS_INLINE_EXTENSIONS = new Set(["html", "htm", "xhtml", "svg", "svgz", "xml", "js", "mjs", "cjs", "css", "php", "jsp", "asp", "aspx"]);

function fileExt(name: string) {
  const clean = name.trim().toLowerCase();
  const idx = clean.lastIndexOf(".");
  return idx >= 0 ? clean.slice(idx + 1) : "";
}

function looksLikePdf(bytes: Uint8Array) {
  return bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
}

function looksLikeZip(bytes: Uint8Array) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function safeName(name: string) {
  return name.replace(/[^\w.\-\u4e00-\u9fa5]+/g, "_").slice(0, 80) || "file";
}

function looksLikeImage(bytes: Uint8Array) {
  if (bytes.length < 12) return false;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  return bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
}

function looksLikeVideo(bytes: Uint8Array, mime: string) {
  if (bytes.length < 12) return false;
  if (mime === "video/mp4") return String.fromCharCode(...bytes.slice(4, 8)) === "ftyp";
  return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}

/**
 * 商城文件上传：商品资源、封面与充值凭证全部进入私有桶。
 * 客户端只拿到路径，下载必须经服务端权益校验后签发短期地址。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const me = user!.id;
    const form = await req.formData().catch(() => null);
    if (!form) throw new ApiError(400, "上传内容无效");
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "请选择要上传的文件");
    const purpose = String(form.get("purpose") || "product");
    if (!["product", "cover", "media", "proof", "report"].includes(purpose)) throw new ApiError(400, "上传用途无效");

    const db = adminClient();
    const { data: profile } = await db.from("profiles").select("role").eq("id", me).maybeSingle();
    if (purpose !== "proof" && purpose !== "report" && profile?.role !== "admin") {
      const { data: creator } = await db.from("store_creators").select("status").eq("user_id", me).maybeSingle();
      if (creator?.status !== "approved") throw new ApiError(403, "通过创作者审核后才能上传商品文件");
    }

    const ext = fileExt(file.name);
    const rawMime = (file.type || "application/octet-stream").toLowerCase();
    const mime = DANGEROUS_INLINE_EXTENSIONS.has(ext) ? "application/octet-stream" : rawMime;
    const mediaVideo = purpose === "media" && VIDEO_MIME.has(mime);
    const limit = purpose === "proof" ? MAX_PROOF : purpose === "report" ? MAX_REPORT_EVIDENCE : purpose === "media" && mediaVideo ? MAX_MEDIA_VIDEO : purpose === "cover" || purpose === "media" ? MAX_IMAGE : MAX_FILE;
    if (file.size <= 0 || file.size > limit) throw new ApiError(400, `文件大小须在 1 B - ${Math.round(limit / 1024 / 1024)} MB`);
    if (purpose === "cover" && !IMAGE_MIME.has(mime)) throw new ApiError(400, "封面只支持 JPG、PNG、WebP");
    if (purpose === "media" && !IMAGE_MIME.has(mime) && !VIDEO_MIME.has(mime)) throw new ApiError(400, "商品展示媒体只支持 JPG、PNG、WebP、MP4 或 WebM");
    if (purpose === "proof" && !IMAGE_MIME.has(mime) && mime !== "application/pdf") throw new ApiError(400, "凭证只支持图片或 PDF");
    if (purpose === "report" && !IMAGE_MIME.has(mime)) throw new ApiError(400, "举报凭证只支持 JPG、PNG 或 WebP 图片");
    if (purpose === "product" && !ALLOWED_PRODUCT_MIME.has(mime)) throw new ApiError(400, "该文件类型不允许上传");

    const buffer = new Uint8Array(await file.arrayBuffer());
    if (IMAGE_MIME.has(mime) && !looksLikeImage(buffer)) throw new ApiError(400, "图片文件内容校验失败");
    if ((ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp") && !looksLikeImage(buffer)) throw new ApiError(400, "图片文件内容校验失败");
    if (purpose === "media" && VIDEO_MIME.has(mime) && !looksLikeVideo(buffer, mime)) throw new ApiError(400, "视频文件内容校验失败");
    if ((mime === "application/pdf" || ext === "pdf") && !looksLikePdf(buffer)) throw new ApiError(400, "PDF 文件内容校验失败");
    if ((ext === "zip" || ext === "docx" || ext === "xlsx" || ext === "pptx") && !looksLikeZip(buffer)) throw new ApiError(400, "压缩包或文档文件内容校验失败");

    const bucket = purpose === "proof" || purpose === "report" ? "store-proofs" : "store-products";
    const path = `${me}/${purpose === "cover" ? "cover-" : purpose === "media" ? "media-" : purpose === "proof" ? "proof-" : purpose === "report" ? "report-" : ""}${crypto.randomUUID()}-${safeName(file.name)}`;
    const { error } = await db.storage.from(bucket).upload(path, buffer, { contentType: mime, upsert: false });
    if (error) throw new ApiError(503, "文件上传失败，请稍后重试");
    return {
      bucket, path, name: file.name.slice(0, 120), size: file.size, mime,
      // 充值凭证与商品文件都不返回公开 URL；封面由详情接口按需签发。
      url: purpose === "cover" || purpose === "media" ? (await db.storage.from(bucket).createSignedUrl(path, 604800)).data?.signedUrl ?? null : null,
    };
  });
}
