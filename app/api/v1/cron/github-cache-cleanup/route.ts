import { NextRequest, NextResponse } from "next/server";
import { cleanupExpiredGithubRepoCache } from "@/lib/server/github-live";
import { verifyHeaderSecret } from "@/lib/server/internal-auth";

export const runtime = "nodejs";

/**
 * 定时清理超过 30 天未搜索/未访问的 GitHub 临时缓存（Fail-Closed）：
 * - 仅清理 status = 'cached' 的冷缓存，绝不删除已入待办或已转正的应用。
 */
export async function POST(req: NextRequest) {
  const auth = verifyHeaderSecret(req, "x-cron-secret", ["CRON_SECRET", "HEIKA_CRON_SECRET"]);
  if (!auth.configured) {
    return NextResponse.json({ error: "cron secret not configured" }, { status: 503 });
  }
  if (!auth.valid) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const result = await cleanupExpiredGithubRepoCache();
  return NextResponse.json({ data: result });
}
