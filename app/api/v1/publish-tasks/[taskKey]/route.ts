import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";

export const runtime = "nodejs";

const TASK_FIELDS = [
  "id", "task_key", "post_id", "client_id", "title", "channel", "status", "stage", "stage_status",
  "media_paths", "cover_path", "uploaded_bytes", "total_bytes", "progress_percent",
  "error_message", "error_code", "retryable", "visibility", "version", "background_allowed",
  "client_type", "idempotency_key", "content_hash", "created_at", "updated_at", "finished_at",
].join(",");

/** 查询单个发布任务的权威服务端快照（需本人鉴权）。 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ taskKey: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req);
    const taskKey = decodeURIComponent((await params).taskKey || "").slice(0, 120);
    if (!taskKey) throw new ApiError(400, "任务编号无效");
    const { data, error } = await db
      .from("publish_tasks")
      .select(TASK_FIELDS)
      .eq("user_id", user!.id)
      .eq("task_key", taskKey)
      .maybeSingle();
    dbError(error);
    if (!data) throw new ApiError(404, "发布任务不存在");
    // Legacy records may still carry background_allowed=true. The field stays
    // available for old schemas, but no active client should be told that a
    // publish can continue after leaving the foreground screen.
    return {
      task: Object.assign({}, data as unknown as Record<string, unknown>, { background_allowed: false }),
    };
  });
}
