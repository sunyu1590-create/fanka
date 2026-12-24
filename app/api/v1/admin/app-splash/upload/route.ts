import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { publicUrlFor } from "@/lib/server/home-banners";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 12 * 1024 * 1024;

function isImageMagic(b: Uint8Array): boolean {
  const isJpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const isWebp =
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP";
  return isJpg || isPng || isWebp;
}

function isMp4Magic(b: Uint8Array): boolean {
  return String.fromCharCode(b[4], b[5], b[6], b[7]) === "ftyp";
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const form = (await req.formData()) as unknown as { get: (name: string) => unknown };
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "请选择要上传的文件");
    const kind = String(form.get("kind") || "image");
    if (!["image", "video", "poster"].includes(kind)) {
      throw new ApiError(400, "不支持的素材类型");
    }

    const admin = adminClient();
    let buffer: Buffer;
    let ext: string;
    let contentType: string;
    let width: number | null = null;
    let height: number | null = null;

    if (kind === "image" || kind === "poster") {
      if (file.size < 1 || file.size > IMAGE_LIMIT) throw new ApiError(413, "图片大小不能超过 10 MB");
      const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (!isImageMagic(head)) throw new ApiError(400, "图片仅支持 JPG、PNG、WebP");
      const rawBuf = Buffer.from(await file.arrayBuffer());
      const outBuf = await sharp(rawBuf)
        .rotate()
        .resize(1080, 2340, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
      const meta = await sharp(outBuf).metadata();
      width = meta.width || null;
      height = meta.height || null;
      buffer = outBuf;
      ext = "webp";
      contentType = "image/webp";
    } else {
      if (file.size < 1 || file.size > VIDEO_LIMIT) throw new ApiError(413, "开屏视频请控制在 12 MB 以内以保证秒开体验");
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (!isMp4Magic(head)) throw new ApiError(400, "视频仅支持 MP4 格式（推荐 H.264 编码）");
      buffer = Buffer.from(await file.arrayBuffer());
      ext = "mp4";
      contentType = "video/mp4";
    }

    const path = `app-splash/media/${randomUUID()}-${kind}.${ext}`;
    const { error } = await admin.storage.from("home-banners").upload(path, buffer, {
      contentType,
      upsert: false,
      cacheControl: "31536000",
    });
    if (error) throw new ApiError(502, `上传失败：${error.message}`);

    return NextResponse.json({
      data: {
        kind,
        path,
        url: publicUrlFor(admin, path),
        width,
        height,
        size: buffer.byteLength,
      },
    });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: e instanceof Error ? e.message : "上传失败" }, { status: 500 });
  }
}
