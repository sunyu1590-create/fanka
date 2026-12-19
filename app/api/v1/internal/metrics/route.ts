import { NextRequest } from "next/server";
import { requestMetricsSnapshot } from "@/lib/server/request-metrics";
import { verifyInternalBearer } from "@/lib/server/internal-auth";

export const runtime = "nodejs";

/** 供监控采集器抓取的进程内请求指标（支持独立 METRICS_AGENT_TOKEN，平滑兼容 AI_TASK_WORKER_TOKEN）。 */
export async function GET(req: NextRequest) {
  if (!verifyInternalBearer(req, ["METRICS_AGENT_TOKEN", "AI_TASK_WORKER_TOKEN"])) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ data: requestMetricsSnapshot() });
}

export async function HEAD(req: NextRequest) {
  return GET(req).then((response) => new Response(null, { status: response.status }));
}

export async function POST(req: NextRequest) {
  return GET(req);
}
