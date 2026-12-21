import { NextRequest } from "next/server";
import { ApiError, respond } from "@/lib/server/api";
import { processNextAiTask } from "@/lib/server/process-ai-task";
import { processNextRevisionReview } from "@/lib/server/revision-review";
import { processNextHlsJob } from "@/lib/server/hls-worker";
import { processNextVideoCompressJob } from "@/lib/server/video-compress-worker";
import { adminClient } from "@/lib/server/admin-client";
import { verifyInternalBearer } from "@/lib/server/internal-auth";

let lastHelpLifecycleAt = 0;
let lastHlsCheckAt = 0;
let lastCompressCheckAt = 0;

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return respond(async () => {
    if (!verifyInternalBearer(req, ["AI_TASK_WORKER_TOKEN"])) {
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
    const aiResult = await processNextAiTask();
    if (aiResult.processed) return aiResult;
    // 空闲时优先推进一条直传视频的后台压制（每 3 秒检查一次），随后接力切 HLS。
    if (Date.now() - lastCompressCheckAt >= 3_000) {
      lastCompressCheckAt = Date.now();
      try {
        const compressed = await processNextVideoCompressJob();
        if (compressed.processed) return compressed;
      } catch (error) {
        console.warn("[video-compress] worker tick failed", error instanceof Error ? error.message : error);
      }
    }
    // 空闲时推进一条视频 HLS 切片转码（每 5 秒最多检查一次）。
    if (Date.now() - lastHlsCheckAt >= 5_000) {
      lastHlsCheckAt = Date.now();
      try {
        const hls = await processNextHlsJob();
        if (hls.processed) return hls;
      } catch (error) {
        console.warn("[hls] worker tick failed", error instanceof Error ? error.message : error);
      }
    }
    return aiResult;
  });
}
