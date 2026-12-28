import { NextRequest } from "next/server";
import sharp from "sharp";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, jsonBody, publicStorageUrl, respond, uuid } from "@/lib/server/api";
import { canEditTopicCover, resolveTopicRecord } from "@/lib/server/topics";
import { TOPIC_COVER_PRESETS } from "@/lib/topics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const SHARP_PIXEL_LIMIT = 40_000_000;

function matchesImageMagic(buf: Buffer, mime: string): boolean {
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    );
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

async function extractAccentHex(buffer: Buffer): Promise<string | null> {
  try {
    const stats = await sharp(buffer, { limitInputPixels: SHARP_PIXEL_LIMIT }).resize(24, 24, { fit: "cover" }).stats();
    const [r, g, b] = stats.channels.map((c) => Math.max(0, Math.min(255, Math.round(c.mean))));
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const rawKey = (await params).id;
    const record = await resolveTopicRecord(db, rawKey);
    if (!record) throw new ApiError(404, "话题不存在");

    const topicId = Number(record.id);
    const [coverRes, editable, linksRes] = await Promise.all([
      db
        .from("topic_covers")
        .select("topic_id,cover_url,storage_path,accent,template_id,description,updated_at")
        .eq("topic_id", topicId)
        .maybeSingle(),
      canEditTopicCover(db, record, user?.id),
      db
        .from("post_topics")
        .select("post_id,posts!inner(id,title,image_url,status,post_media(storage_path,sort_order))")
        .eq("topic_id", topicId)
        .eq("posts.status", "published")
        .limit(30),
    ]);

    const cover = !coverRes.error && coverRes.data ? coverRes.data : null;
    const candidates: { postId: string; title: string; coverUrl: string }[] = [];
    if (!linksRes.error && Array.isArray(linksRes.data)) {
      for (const row of linksRes.data as unknown as {
        posts:
          | { id: string; title: string; image_url: string | null; post_media?: { storage_path: string; sort_order: number }[] }
          | { id: string; title: string; image_url: string | null; post_media?: { storage_path: string; sort_order: number }[] }[];
      }[]) {
        const post = Array.isArray(row.posts) ? row.posts[0] : row.posts;
        if (!post) continue;
        const firstImage = (post.post_media || [])
          .filter((m) => !/\.(?:mp4|webm)$/i.test(m.storage_path))
          .sort((a, b) => a.sort_order - b.sort_order)[0];
        const coverUrl =
          post.image_url ||
          (firstImage
            ? `/api/v1/media?path=${encodeURIComponent(firstImage.storage_path)}&redirect=1`
            : null);
        if (coverUrl) {
          candidates.push({ postId: post.id, title: post.title, coverUrl });
        }
        if (candidates.length >= 12) break;
      }
    }

    return {
      topicId,
      coverUrl: cover?.cover_url || null,
      accent: cover?.accent || null,
      templateId: cover?.template_id || null,
      description: cover?.description || null,
      canEdit: editable,
      presets: TOPIC_COVER_PRESETS,
      candidates,
    };
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const rawKey = (await params).id;
    const record = await resolveTopicRecord(db, rawKey);
    if (!record) throw new ApiError(404, "话题不存在");

    const editable = await canEditTopicCover(db, record, user?.id);
    if (!editable) throw new ApiError(403, "仅管理员或该自建话题创建者可自定义封面");

    const topicId = Number(record.id);
    const admin = adminClient();
    const contentType = (req.headers.get("content-type") || "").toLowerCase();

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new ApiError(400, "请选择图片文件");
      if (!ALLOWED_TYPES.has(file.type)) throw new ApiError(400, "仅支持 JPG / PNG / WebP 图片");
      if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) throw new ApiError(400, "图片大小需在 8MB 以内");

      const inputBuf = Buffer.from(await file.arrayBuffer());
      if (!matchesImageMagic(inputBuf, file.type)) {
        throw new ApiError(400, "图片内容与格式不符，请重新选择 JPG / PNG / WebP 图片");
      }
      const webpBuf = await sharp(inputBuf, { limitInputPixels: SHARP_PIXEL_LIMIT })
        .rotate()
        .resize(1280, 720, { fit: "cover", position: "attention" })
        .webp({ quality: 82 })
        .toBuffer();
      const accent = await extractAccentHex(inputBuf);

      const storagePath = `topics/${topicId}-${Date.now()}.webp`;
      const upload = await admin.storage
        .from("series-covers")
        .upload(storagePath, webpBuf, { contentType: "image/webp", upsert: false, cacheControl: "3600" });
      if (upload.error) {
        console.error("[topics/cover] upload failed:", upload.error.message);
        throw new ApiError(500, "封面上传失败，请稍后重试");
      }

      const { data: pub } = admin.storage.from("series-covers").getPublicUrl(storagePath);
      const descriptionRaw = form.get("description");
      const updatePayload: Record<string, unknown> = {
        topic_id: topicId,
        cover_url: publicStorageUrl(pub.publicUrl),
        storage_path: storagePath,
        accent: accent || "#8E96A4",
        template_id: null,
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      };
      if (typeof descriptionRaw === "string") {
        updatePayload.description = descriptionRaw.trim().slice(0, 120) || null;
      }

      const { data: saved, error: saveError } = await admin
        .from("topic_covers")
        .upsert(updatePayload, { onConflict: "topic_id" })
        .select("topic_id,cover_url,accent,template_id,description")
        .single();
      if (saveError) {
        console.error("[topics/cover] save failed:", saveError.message);
        throw new ApiError(500, "封面保存失败，请稍后重试");
      }
      return {
        coverUrl: saved.cover_url,
        accent: saved.accent,
        templateId: saved.template_id,
        description: saved.description,
      };
    }

    const body = await jsonBody(req);
    const mode = typeof body.mode === "string" ? body.mode : "preset";
    const description =
      typeof body.description === "string" ? body.description.trim().slice(0, 120) || null : undefined;

    if (mode === "post") {
      const postId = uuid(body.postId, "作品编号");
      const { data: post } = await db
        .from("posts")
        .select("image_url,post_media(storage_path,sort_order)")
        .eq("id", postId)
        .eq("status", "published")
        .eq("visibility", "public")
        .maybeSingle();
      if (!post) throw new ApiError(404, "所选作品不存在或未公开发布");
      const media = ((post as { post_media?: { storage_path: string; sort_order: number }[] }).post_media || [])
        .filter((m) => !/\.(?:mp4|webm)$/i.test(m.storage_path))
        .sort((a, b) => a.sort_order - b.sort_order)[0];
      const resolvedUrl =
        (post as { image_url?: string | null }).image_url ||
        (media ? `/api/v1/media?path=${encodeURIComponent(media.storage_path)}&redirect=1` : "");
      if (!resolvedUrl || resolvedUrl.startsWith("//") || (!resolvedUrl.startsWith("/") && !/^https?:\/\//i.test(resolvedUrl))) {
        throw new ApiError(400, "所选作品没有可用封面图");
      }
      const accent =
        typeof body.accent === "string" && /^#[0-9a-f]{6}$/i.test(body.accent.trim())
          ? body.accent.trim()
          : "#8E96A4";
      const upsertRow: Record<string, unknown> = {
        topic_id: topicId,
        cover_url: resolvedUrl,
        storage_path: null,
        accent,
        template_id: null,
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      };
      if (description !== undefined) upsertRow.description = description;
      const { data: saved, error } = await admin
        .from("topic_covers")
        .upsert(upsertRow, { onConflict: "topic_id" })
        .select("cover_url,accent,template_id,description")
        .single();
      if (error) {
        console.error("[topics/cover] post cover save failed:", error.message);
        throw new ApiError(500, "封面保存失败，请稍后重试");
      }
      return {
        coverUrl: saved.cover_url,
        accent: saved.accent,
        templateId: saved.template_id,
        description: saved.description,
      };
    }

    if (mode === "meta") {
      const upsertRow: Record<string, unknown> = {
        topic_id: topicId,
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      };
      if (description !== undefined) upsertRow.description = description;
      const { data: saved, error } = await admin
        .from("topic_covers")
        .upsert(upsertRow, { onConflict: "topic_id" })
        .select("cover_url,accent,template_id,description")
        .single();
      if (error) {
        console.error("[topics/cover] meta save failed:", error.message);
        throw new ApiError(500, "话题信息保存失败，请稍后重试");
      }
      return {
        coverUrl: saved.cover_url,
        accent: saved.accent,
        templateId: saved.template_id,
        description: saved.description,
      };
    }

    // Preset cool-metal gradient template
    const templateId = typeof body.templateId === "string" ? body.templateId : "obsidian";
    const preset = TOPIC_COVER_PRESETS.find((item) => item.id === templateId) || TOPIC_COVER_PRESETS[0];
    const customAccent =
      typeof body.accent === "string" && /^#[0-9a-f]{6}$/i.test(body.accent.trim())
        ? body.accent.trim()
        : preset.accent;

    const upsertRow: Record<string, unknown> = {
      topic_id: topicId,
      cover_url: null,
      storage_path: null,
      accent: customAccent,
      template_id: preset.id,
      updated_by: user!.id,
      updated_at: new Date().toISOString(),
    };
    if (description !== undefined) upsertRow.description = description;

    const { data: saved, error } = await admin
      .from("topic_covers")
      .upsert(upsertRow, { onConflict: "topic_id" })
      .select("cover_url,accent,template_id,description")
      .single();
    if (error) {
      console.error("[topics/cover] preset save failed:", error.message);
      throw new ApiError(500, "封面保存失败，请稍后重试");
    }
    return {
      coverUrl: saved.cover_url,
      accent: saved.accent,
      templateId: saved.template_id,
      description: saved.description,
    };
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const rawKey = (await params).id;
    const record = await resolveTopicRecord(db, rawKey);
    if (!record) throw new ApiError(404, "话题不存在");

    const editable = await canEditTopicCover(db, record, user?.id);
    if (!editable) throw new ApiError(403, "仅管理员或该自建话题创建者可重置封面");

    const admin = adminClient();
    const { data: prev } = await admin
      .from("topic_covers")
      .select("storage_path")
      .eq("topic_id", Number(record.id))
      .maybeSingle();
    if (prev?.storage_path) {
      await admin.storage.from("series-covers").remove([prev.storage_path]).catch(() => null);
    }
    await admin.from("topic_covers").delete().eq("topic_id", Number(record.id));
    return { reset: true };
  });
}
