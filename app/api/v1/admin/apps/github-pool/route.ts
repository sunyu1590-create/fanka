import { NextRequest } from "next/server";
import { ApiError, dbError, respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import {
  cleanupExpiredGithubRepoCache,
  getGithubPoolConfig,
  saveGithubPoolConfig,
} from "@/lib/server/github-live";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "content.read");
    const admin = adminClient();
    const statusFilter = (req.nextUrl.searchParams.get("status") || "all").trim();
    const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 60);

    let query = admin
      .from("github_repo_cache")
      .select(
        "id,repo_key,repo_full_name,html_url,language,license,stars,ai_title,ai_tagline,ai_category,search_hits,view_hits,unique_viewers,heat_score,status,promoted_slug,admin_note,last_searched_at,last_accessed_at,created_at",
      )
      .order("heat_score", { ascending: false })
      .order("last_accessed_at", { ascending: false })
      .limit(120);

    if (["cached", "todo_promote", "promoted", "ignored"].includes(statusFilter)) {
      query = query.eq("status", statusFilter);
    }
    if (q) {
      const safe = q.replace(/[%,_().*"\\]/g, "");
      if (safe) {
        query = query.or(`repo_full_name.ilike.%${safe}%,ai_title.ilike.%${safe}%,ai_tagline.ilike.%${safe}%`);
      }
    }

    const [listRes, allStatusRes, config] = await Promise.all([
      query,
      admin.from("github_repo_cache").select("status,last_accessed_at"),
      getGithubPoolConfig(),
    ]);
    dbError(listRes.error);
    dbError(allStatusRes.error);

    const cutoffMs = Date.now() - config.cacheTtlDays * 24 * 3600_000;
    const stats = {
      total: 0,
      cached: 0,
      todoPromote: 0,
      promoted: 0,
      ignored: 0,
      expirable: 0,
    };
    for (const r of allStatusRes.data || []) {
      stats.total += 1;
      const st = String(r.status || "cached");
      if (st === "cached") {
        stats.cached += 1;
        if (r.last_accessed_at && Date.parse(String(r.last_accessed_at)) < cutoffMs) {
          stats.expirable += 1;
        }
      } else if (st === "todo_promote") stats.todoPromote += 1;
      else if (st === "promoted") stats.promoted += 1;
      else if (st === "ignored") stats.ignored += 1;
    }

    return {
      items: listRes.data || [],
      stats,
      config,
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "content.manage");
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      repoKey?: string;
      repoKeys?: string[];
      note?: string;
      todoUniqueViewersThreshold?: number;
      todoHeatScoreThreshold?: number;
      cacheTtlDays?: number;
    };

    const action = String(body.action || "");
    const admin = adminClient();
    const now = new Date().toISOString();

    if (action === "cleanup_expired") {
      return cleanupExpiredGithubRepoCache(body.cacheTtlDays);
    }

    if (action === "save_config") {
      const config = await saveGithubPoolConfig({
        todoUniqueViewersThreshold: body.todoUniqueViewersThreshold,
        todoHeatScoreThreshold: body.todoHeatScoreThreshold,
        cacheTtlDays: body.cacheTtlDays,
      });
      return { config };
    }

    const keys = Array.isArray(body.repoKeys)
      ? body.repoKeys.map((k) => String(k || "").trim().toLowerCase()).filter(Boolean)
      : body.repoKey
        ? [String(body.repoKey).trim().toLowerCase()]
        : [];

    if (!keys.length) throw new ApiError(400, "请选择至少一个 GitHub 仓库");

    if (action === "mark_todo" || action === "ignore" || action === "restore_cached" || action === "mark_promoted") {
      const nextStatus =
        action === "mark_todo"
          ? "todo_promote"
          : action === "ignore"
            ? "ignored"
            : action === "mark_promoted"
              ? "promoted"
              : "cached";
      const patch: Record<string, unknown> = { status: nextStatus, updated_at: now };
      if (typeof body.note === "string") patch.admin_note = body.note.trim().slice(0, 200);
      const { error } = await admin.from("github_repo_cache").update(patch).in("repo_key", keys);
      dbError(error);
      return { updated: keys.length, status: nextStatus };
    }

    if (action === "delete_cache") {
      const { error } = await admin.from("github_repo_cache").delete().in("repo_key", keys);
      dbError(error);
      return { deleted: keys.length };
    }

    throw new ApiError(400, `不支持的操作类型：${action}`);
  });
}
