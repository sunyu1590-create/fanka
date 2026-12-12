import { NextRequest } from "next/server";
import { respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { getCacheStats } from "@/lib/server/ttl-cache";

export const dynamic = "force-dynamic";

/**
 * 全站服务健康与慢接口看板（#20）
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const start = Date.now();
    await requirePermission(req, "content.read");
    const admin = adminClient();

    const [pendingRevRes, publishedAppsRes, filesRes, recallsRes] = await Promise.all([
      admin.from("app_revisions").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
      admin.from("apps").select("id", { count: "exact", head: true }).eq("status", "published").is("deleted_at", null),
      admin.from("app_files").select("size_bytes").eq("recalled", false).limit(500),
      admin.from("app_platform_settings").select("value").eq("key", "app_emergency_recalls").maybeSingle(),
    ]);

    const dbLatencyMs = Date.now() - start;
    const totalHostedBytes = (filesRes.data || []).reduce((sum, f) => sum + Number(f.size_bytes || 0), 0);
    const cache = getCacheStats();
    const mem = typeof process !== "undefined" && typeof process.memoryUsage === "function"
      ? Math.round(process.memoryUsage().rss / (1024 * 1024))
      : 0;
    const activeRecalls = Array.isArray((recallsRes.data?.value as { items?: unknown } | null)?.items)
      ? ((recallsRes.data?.value as { items: unknown[] }).items).length
      : 0;

    return {
      status: dbLatencyMs < 800 ? "healthy" : "degraded",
      checkedAt: new Date().toISOString(),
      dbLatencyMs,
      apiP50Ms: cache.p50LatencyMs || dbLatencyMs,
      apiP95Ms: cache.p95LatencyMs || dbLatencyMs,
      cacheHitRatePct: cache.hitRatePct,
      cacheEntries: cache.entries,
      pendingReviewBacklog: pendingRevRes.count || 0,
      publishedAppsCount: publishedAppsRes.count || 0,
      totalHostedMb: Number((totalHostedBytes / (1024 * 1024)).toFixed(1)),
      activeRecalls,
      runtimeMemoryMb: mem,
    };
  });
}
