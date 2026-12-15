import { timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { ApiError, respond } from "@/lib/server/api";
import { processNextAiTask } from "@/lib/server/process-ai-task";
import { processNextRevisionReview } from "@/lib/server/revision-review";
import { adminClient } from "@/lib/server/admin-client";

let lastHelpLifecycleAt = 0;

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const expected = process.env.AI_TASK_WORKER_TOKEN || "";
    const provided = /^Bearer (.+)$/i.exec(req.headers.get("authorization") || "")?.[1] || "";
    const expectedBuffer = Buffer.from(expected);
    const providedBuffer = Buffer.from(provided);
    if (expectedBuffer.length < 32 || expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
      throw new ApiError(401, "工作进程身份验证失败");
    }
    // 求助帖生命周期：到期提醒、自动归档与 30 天清理；每 60 秒最多执行一次。
    if (Date.now() - lastHelpLifecycleAt >= 60_000) {
      lastHelpLifecycleAt = Date.now();
      try {
        const tick = await adminClient().rpc("process_help_post_lifecycle");
        if (tick.error) console.warn("[help] lifecycle tick failed", tick.error.message);
      } catch (error) {
        console.warn("[help] lifecycle tick unavailable", error instanceof Error ? error.message : error);
      }
    }
    // 版本更新审核优先处理：任务量小，且用户在前台等待结果。
    const revision = await processNextRevisionReview(`ai-worker-${process.pid}`);
    if (revision.processed) return revision;
    return processNextAiTask();
  });
}
