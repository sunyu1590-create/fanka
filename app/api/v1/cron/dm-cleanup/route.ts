import { NextRequest, NextResponse } from "next/server";
import { cleanupExpiredDmMedia } from "@/lib/server/dm-retention";
import { verifyHeaderSecret } from "@/lib/server/internal-auth";

export const runtime = "nodejs";

/**
 * 定时清理入口（Fail-Closed）：
 * - 必须配置长度 >= 32 的 CRON_SECRET 或 HEIKA_CRON_SECRET，缺失时返回 503，绝不放行。
 * - 使用恒定时间比对校验 x-cron-secret，且仅允许 POST 方法。
 */
export async function POST(req: NextRequest) {
  const auth = verifyHeaderSecret(req, "x-cron-secret", ["CRON_SECRET", "HEIKA_CRON_SECRET"]);
  if (!auth.configured) {
    return NextResponse.json({ error: "cron secret not configured" }, { status: 503 });
  }
  if (!auth.valid) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const result = await cleanupExpiredDmMedia({ limit: 500 });
  return NextResponse.json({ data: result });
}
