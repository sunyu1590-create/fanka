import { NextRequest } from "next/server";
import { respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { getCacheStats } from "@/lib/server/ttl-cache";
import { isMailConfigured } from "@/lib/server/aliyun-mail";
import { maskEmailAddress } from "@/lib/server/email-stats";

export const dynamic = "force-dynamic";

/**
 * 全站服务健康与慢接口看板（#20）
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const start = Date.now();
    await requirePermission(req, "content.read");
    const admin = adminClient();

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [
      pendingRevRes,
      publishedAppsRes,
      filesRes,
      recallsRes,
      mailHourSentRes,
      mailDaySentRes,
      mailDayFailedRes,
      mailHourFailedRes,
      mailLastSentRes,
      mailLastFailedRes,
    ] = await Promise.all([
      admin.from("app_revisions").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
      admin.from("apps").select("id", { count: "exact", head: true }).eq("status", "published").is("deleted_at", null),
      admin.from("app_files").select("size_bytes").eq("recalled", false).limit(500),
      admin.from("app_platform_settings").select("value").eq("key", "app_emergency_recalls").maybeSingle(),
      admin.from("email_send_logs").select("id", { count: "exact", head: true }).eq("status", "sent").gte("created_at", hourAgo),
      admin.from("email_send_logs").select("id", { count: "exact", head: true }).eq("status", "sent").gte("created_at", dayAgo),
      admin.from("email_send_logs").select("id", { count: "exact", head: true }).eq("status", "failed").gte("created_at", dayAgo),
      admin.from("email_send_logs").select("id", { count: "exact", head: true }).eq("status", "failed").gte("created_at", hourAgo),
      admin.from("email_send_logs").select("created_at").eq("status", "sent").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      admin.from("email_send_logs").select("error,created_at").eq("status", "failed").order("created_at", { ascending: false }).limit(1).maybeSingle(),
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

    const mailConfigured = isMailConfigured();
    const mailHourFailed = mailHourFailedRes.count || 0;
    const mailAccount = process.env.ALIYUN_DM_ACCOUNT || "";
    const mailProbeError =
      mailHourSentRes.error?.message ||
      mailDaySentRes.error?.message ||
      mailDayFailedRes.error?.message ||
      mailLastSentRes.error?.message ||
      null;
    const emailStatus = !mailConfigured
      ? "unconfigured"
      : mailProbeError || mailHourFailed > 0
        ? "degraded"
        : "healthy";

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
      email: {
        provider: "aliyun-directmail",
        configured: mailConfigured,
        status: emailStatus,
        account: mailAccount ? maskEmailAddress(mailAccount) : null,
        sent1h: mailHourSentRes.count || 0,
        sent24h: mailDaySentRes.count || 0,
        failed1h: mailHourFailed,
        failed24h: mailDayFailedRes.count || 0,
        lastSentAt: (mailLastSentRes.data as { created_at?: string } | null)?.created_at || null,
        lastFailure: mailLastFailedRes.data
          ? {
              error: (mailLastFailedRes.data as { error?: string | null }).error || "邮件发送失败",
              at: (mailLastFailedRes.data as { created_at?: string }).created_at || null,
            }
          : null,
        error: mailProbeError,
      },
    };
  });
}
