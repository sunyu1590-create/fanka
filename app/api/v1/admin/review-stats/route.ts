import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { roleHasPermission } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

export const dynamic = "force-dynamic";

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function shanghaiDayKey(date: Date | string): string {
  return dayFmt.format(typeof date === "string" ? new Date(date) : date);
}

function shanghaiMidnightIso(): string {
  const today = shanghaiDayKey(new Date());
  return new Date(`${today}T00:00:00+08:00`).toISOString();
}

function rangeMs(raw: string | null): number {
  if (raw === "1d") return 86_400_000;
  if (raw === "30d") return 30 * 86_400_000;
  return 7 * 86_400_000;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data: profile, error: profErr } = await db.from("profiles").select("role").eq("id", user!.id).single();
    dbError(profErr);
    if (!roleHasPermission(profile?.role, "audit.read") && !roleHasPermission(profile?.role, "ai.read")) {
      throw new ApiError(403, "没有查看审核统计的权限");
    }
    const admin = adminClient();
    const now = Date.now();
    const sinceIso = new Date(now - rangeMs(req.nextUrl.searchParams.get("range"))).toISOString();
    const sevenDaysAgoIso = new Date(now - 7 * 86_400_000).toISOString();
    const todayStartIso = shanghaiMidnightIso();

    const [rpcRes, recentRes, logsRes, appealsRes, rulesRes] = await Promise.all([
      admin.rpc("admin_moderation_stats", { p_since: sinceIso }),
      admin
        .from("ai_moderation_decisions")
        .select("id,decision,risk_level,risk_types,reason,policy_version,model,elapsed_ms,human_decision,created_at")
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: false })
        .limit(40),
      admin
        .from("moderation_audit_logs")
        .select("actor_id,action,target_type,created_at")
        .gte("created_at", sevenDaysAgoIso)
        .order("created_at", { ascending: false })
        .limit(5000),
      admin.from("moderation_appeals").select("status").limit(5000),
      admin
        .from("moderation_keyword_rules")
        .select("id,keyword,scopes,enabled,hit_count,false_positive_count,last_hit_at")
        .order("hit_count", { ascending: false })
        .limit(10),
    ]);

    // Preserve AdminReviewInsights.tsx contract
    const rawStats = (rpcRes.error || !rpcRes.data ? {} : rpcRes.data) as {
      totals?: Record<string, unknown>;
      risk_types?: Array<{ risk: string; count: number }>;
      policies?: Array<{ version: string; count: number; pass: number }>;
    };
    const rawTotals = rawStats.totals || {};
    const total = Number(rawTotals.total) || 0;
    const pass = Number(rawTotals.pass) || 0;
    const review = Number(rawTotals.review) || 0;
    const reject = Number(rawTotals.reject) || 0;
    const humanReviewed = Number(rawTotals.human_reviewed) || 0;
    const humanOverridden = Number(rawTotals.human_overridden) || 0;
    const inputTokens = Number(rawTotals.input_tokens) || 0;
    const outputTokens = Number(rawTotals.output_tokens) || 0;
    const totals = {
      total,
      pass,
      review,
      reject,
      pass_rate: total > 0 ? pass / total : null,
      review_rate: total > 0 ? review / total : null,
      reject_rate: total > 0 ? reject / total : null,
      human_reviewed: humanReviewed,
      human_overridden: humanOverridden,
      override_rate: humanReviewed > 0 ? humanOverridden / humanReviewed : null,
      avg_ms: Number(rawTotals.avg_ms) || 0,
      tokens: inputTokens + outputTokens,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
    };

    const logs = logsRes.error ? [] : (logsRes.data || []);
    const appeals = appealsRes.error ? [] : (appealsRes.data || []);

    let topRules: Array<{
      id: string;
      keyword: string;
      scopes: string[];
      enabled: boolean;
      hit_count: number;
      false_positive_count: number;
      last_hit_at: string | null;
    }> = [];
    if (rulesRes.error) {
      if (isMissingColumnError(rulesRes.error)) {
        const fb = await admin
          .from("moderation_keyword_rules")
          .select("id,keyword,scopes,enabled")
          .order("updated_at", { ascending: false })
          .limit(10);
        topRules = (fb.data || []).map((r) => ({
          id: r.id,
          keyword: r.keyword,
          scopes: r.scopes || [],
          enabled: Boolean(r.enabled),
          hit_count: 0,
          false_positive_count: 0,
          last_hit_at: null,
        }));
      }
    } else {
      topRules = (rulesRes.data || []).map((r) => ({
        id: r.id,
        keyword: r.keyword,
        scopes: r.scopes || [],
        enabled: Boolean(r.enabled),
        hit_count: Number(r.hit_count) || 0,
        false_positive_count: Number(r.false_positive_count) || 0,
        last_hit_at: r.last_hit_at || null,
      }));
    }

    const dayKeys: string[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      dayKeys.push(shanghaiDayKey(new Date(now - i * 86_400_000)));
    }
    const trendMap = new Map(
      dayKeys.map((date) => [
        date,
        { date, total: 0, ai_auto_deleted: 0, reports_resolved: 0, comments_action: 0 },
      ]),
    );

    const byAction: Record<string, number> = {};
    const actorCounts = new Map<string, number>();
    let todayTotal = 0;
    let todayAiAutoDeleted = 0;
    let todayReportsResolved = 0;
    let todayCommentsDeleted = 0;

    for (const row of logs) {
      const action = String(row.action || "");
      const dk = shanghaiDayKey(String(row.created_at));
      const bucket = trendMap.get(dk);
      if (bucket) {
        bucket.total += 1;
        if (action === "comment_ai_auto_deleted") bucket.ai_auto_deleted += 1;
        if (action === "report_resolved" || action === "dm_report_resolved") bucket.reports_resolved += 1;
        if (row.target_type === "comment" || action.startsWith("comment")) bucket.comments_action += 1;
      }
      if (String(row.created_at) >= todayStartIso) {
        todayTotal += 1;
        byAction[action] = (byAction[action] || 0) + 1;
        if (action === "comment_ai_auto_deleted") todayAiAutoDeleted += 1;
        if (action === "report_resolved" || action === "dm_report_resolved") todayReportsResolved += 1;
        if (action.includes("comment") && action.includes("delet")) todayCommentsDeleted += 1;
        const actorKey = row.actor_id ? String(row.actor_id) : "system_ai";
        actorCounts.set(actorKey, (actorCounts.get(actorKey) || 0) + 1);
      }
    }

    const realActorIds = [...actorCounts.keys()].filter((id) => id !== "system_ai");
    const actorProfiles = realActorIds.length
      ? await admin.from("profiles").select("id,nickname").in("id", realActorIds)
      : { data: [] };
    const nameById = new Map((actorProfiles.data || []).map((p) => [p.id, p.nickname || "管理员"]));

    const byActor = [...actorCounts.entries()]
      .map(([id, count]) => ({
        actor_id: id === "system_ai" ? null : id,
        name: id === "system_ai" ? "AI 自动治理" : (nameById.get(id) || "管理员"),
        count,
      }))
      .sort((a, b) => b.count - a.count);

    const accepted = appeals.filter((a) => a.status === "accepted").length;
    const rejected = appeals.filter((a) => a.status === "rejected").length;
    const open = appeals.filter((a) => a.status === "open").length;
    const decided = accepted + rejected;
    const flipRate = decided > 0 ? Number((accepted / decided).toFixed(4)) : 0;

    return {
      // Legacy AdminReviewInsights.tsx shape
      totals,
      risk_types: rawStats.risk_types || [],
      policies: rawStats.policies || [],
      recent: recentRes.error ? [] : (recentRes.data || []),
      note: "统计只反映已发生的审核，不按目标通过率倒推。",
      // New governance shift report & trend
      today: {
        date: shanghaiDayKey(new Date()),
        total_actions: todayTotal,
        ai_auto_deleted: todayAiAutoDeleted,
        reports_resolved: todayReportsResolved,
        comments_deleted: todayCommentsDeleted,
        by_action: byAction,
        by_actor: byActor,
      },
      appeals: {
        total: appeals.length,
        accepted,
        rejected,
        open,
        flip_rate: flipRate,
      },
      top_rules: topRules,
      daily_trend: dayKeys.map((d) => trendMap.get(d)!),
    };
  });
}
