import { NextRequest } from "next/server";
import { context, respond, ApiError, dbError, jsonBody } from "@/lib/server/api";

export const runtime = "nodejs";

const VALID_STATUSES = new Set([
  "draft_snapshot_saved", "task_created", "waiting_for_media", "uploading_media", "verifying_media",
  "submitting_content", "ai_classifying", "ai_reviewing", "waiting_for_human_review", "publishing",
  "published", "failed", "rejected", "cancelled",
]);

const TASK_FIELDS = [
  "id", "task_key", "post_id", "client_id", "title", "channel", "status", "stage", "stage_status",
  "media_paths", "cover_path", "uploaded_bytes", "total_bytes", "progress_percent",
  "error_message", "error_code", "retryable", "visibility", "version", "background_allowed",
  "client_type", "idempotency_key", "content_hash", "created_at", "updated_at", "finished_at",
].join(",");

function foregroundOnly<T extends Record<string, unknown>>(task: T): T & { background_allowed: false } {
  // Keep the legacy DB column readable while making it impossible for current
  // or older clients to opt into publishing after leaving the active screen.
  return { ...task, background_allowed: false };
}

/** Current-user foreground publishing records for result and recovery views. */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const taskKey = req.nextUrl.searchParams.get("task_key");
    if (taskKey) {
      const { data, error } = await db
        .from("publish_tasks")
        .select(TASK_FIELDS)
        .eq("user_id", user!.id)
        .eq("task_key", taskKey)
        .maybeSingle();
      dbError(error);
      if (!data) throw new ApiError(404, "发布任务不存在");
      return { task: foregroundOnly(data as unknown as Record<string, unknown>) };
    }
    const { data, error } = await db
      .from("publish_tasks")
      .select(TASK_FIELDS)
      .eq("user_id", user!.id)
      .order("updated_at", { ascending: false })
      .limit(100);
    dbError(error);
    return { tasks: (data || []).map((task) => foregroundOnly(task as unknown as Record<string, unknown>)) };
  });
}

/** 创建发布任务（点击发布即登记；服务端状态与幂等键为最终事实）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const taskKey = String(body.task_key || "").slice(0, 120);
    if (!taskKey) throw new ApiError(400, "任务编号无效");
    const title = String(body.title || "").slice(0, 80);
    const channel = body.channel === "ai" ? "ai" : "community";
    const status = String(body.status || "task_created");
    if (!VALID_STATUSES.has(status)) throw new ApiError(400, "任务状态无效");
    const mediaPaths = Array.isArray(body.media_paths) ? body.media_paths.filter((path: unknown): path is string => typeof path === "string").slice(0, 9) : [];
    const coverPath = typeof body.cover_path === "string" ? body.cover_path.slice(0, 300) : null;
    const clientType = typeof body.client_type === "string" ? body.client_type.slice(0, 32) : null;
    const idempotencyKey = typeof body.idempotency_key === "string" ? body.idempotency_key.slice(0, 120) : null;
    const contentHash = typeof body.content_hash === "string" ? body.content_hash.slice(0, 64) : null;
    const uploadedBytes = Number.isFinite(Number(body.uploaded_bytes)) ? Math.max(0, Math.floor(Number(body.uploaded_bytes))) : 0;
    const totalBytes = Number.isFinite(Number(body.total_bytes)) ? Math.max(0, Math.floor(Number(body.total_bytes))) : 0;
    const progressPercent = body.progress_percent === null || body.progress_percent === undefined ? null : Math.max(0, Math.min(100, Math.round(Number(body.progress_percent))));
    const stage = typeof body.stage === "string" ? body.stage.slice(0, 64) : status;
    const stageStatus = typeof body.stage_status === "string" ? body.stage_status.slice(0, 32) : "running";

    if (idempotencyKey) {
      const { data: existing } = await db
        .from("publish_tasks")
        .select(TASK_FIELDS)
        .eq("user_id", user!.id)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (existing) {
        const existingHash = (existing as unknown as { content_hash?: string | null }).content_hash;
        if (contentHash && existingHash && existingHash !== contentHash) {
          throw new ApiError(409, "该发布请求的内容已发生变化，请使用新的发布请求");
        }
        return { task: foregroundOnly(existing as unknown as Record<string, unknown>), replay: true };
      }
    }

    const { data, error } = await db
      .from("publish_tasks")
      .upsert({
        user_id: user!.id,
        task_key: taskKey,
        title,
        channel,
        status,
        stage,
        stage_status: stageStatus,
        media_paths: mediaPaths,
        cover_path: coverPath,
        uploaded_bytes: uploadedBytes,
        total_bytes: totalBytes,
        progress_percent: progressPercent,
        client_type: clientType,
        idempotency_key: idempotencyKey,
        content_hash: contentHash,
        background_allowed: false,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,task_key" })
      .select(TASK_FIELDS)
      .single();
    dbError(error);
    return { task: foregroundOnly(data as unknown as Record<string, unknown>) };
  });
}

/** 更新发布任务状态（幂等 + 单调版本号；只允许本人任务）。 */
export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const taskKey = req.nextUrl.searchParams.get("task_key") || "";
    if (!taskKey) throw new ApiError(400, "任务编号无效");
    const body = await jsonBody(req);

    const { data: current, error: currentError } = await db
      .from("publish_tasks")
      .select("version,status")
      .eq("user_id", user!.id)
      .eq("task_key", taskKey)
      .maybeSingle();
    dbError(currentError);
    if (!current) throw new ApiError(404, "发布任务不存在");

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
      version: Number(current.version || 1) + 1,
    };
    if (typeof body.status === "string") {
      if (!VALID_STATUSES.has(body.status)) throw new ApiError(400, "任务状态无效");
      patch.status = body.status;
      if (["published", "failed", "rejected", "cancelled"].includes(body.status)) {
        patch.finished_at = new Date().toISOString();
      }
    }
    if (typeof body.stage === "string") patch.stage = body.stage.slice(0, 64);
    if (typeof body.stage_status === "string") patch.stage_status = body.stage_status.slice(0, 32);
    if (typeof body.title === "string") patch.title = body.title.slice(0, 80);
    if (typeof body.post_id === "string") patch.post_id = body.post_id || null;
    if (body.client_id !== undefined) patch.client_id = Number.isFinite(Number(body.client_id)) ? Number(body.client_id) : null;
    if (typeof body.error_message === "string") patch.error_message = body.error_message.slice(0, 500) || null;
    if (typeof body.error_code === "string") patch.error_code = body.error_code.slice(0, 64) || null;
    if (typeof body.retryable === "boolean") patch.retryable = body.retryable;
    if (typeof body.visibility === "string") patch.visibility = body.visibility.slice(0, 32);
    // Deliberately ignore the legacy background_allowed field.
    if (body.uploaded_bytes !== undefined) patch.uploaded_bytes = Math.max(0, Math.floor(Number(body.uploaded_bytes) || 0));
    if (body.total_bytes !== undefined) patch.total_bytes = Math.max(0, Math.floor(Number(body.total_bytes) || 0));
    if (body.progress_percent !== undefined) {
      patch.progress_percent = body.progress_percent === null ? null : Math.max(0, Math.min(100, Math.round(Number(body.progress_percent))));
    }

    const { data, error } = await db
      .from("publish_tasks")
      .update(patch)
      .eq("user_id", user!.id)
      .eq("task_key", taskKey)
      .select(TASK_FIELDS)
      .maybeSingle();
    dbError(error);
    if (!data) throw new ApiError(404, "发布任务不存在");
    return { task: foregroundOnly(data as unknown as Record<string, unknown>) };
  });
}

/** 清理已结束任务记录。 */
export async function DELETE(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const taskKey = req.nextUrl.searchParams.get("task_key");
    const { error } = taskKey
      ? await db.from("publish_tasks").delete().eq("user_id", user!.id).eq("task_key", taskKey)
      : await db.from("publish_tasks").delete().eq("user_id", user!.id).in("status", ["published", "cancelled"]);
    dbError(error);
    return { removed: true };
  });
}
