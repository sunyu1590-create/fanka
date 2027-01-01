import { NextRequest } from "next/server";
import { dbError, respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "audit.read");
    const service = adminClient();
    const params = req.nextUrl.searchParams;
    const page = Math.max(1, Math.min(10000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(100, Number(params.get("limit")) || 50));
    const rawQ = (params.get("q") || "").trim().slice(0, 80);
    const actorQ = (params.get("actor") || "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80);
    const targetType = (params.get("targetType") || "all").trim();
    const actionPrefix = (params.get("action") || "all").trim();

    let actorIds: string[] | null = null;
    if (actorQ) {
      if (UUID_RE.test(actorQ)) {
        actorIds = [actorQ.match(UUID_RE)![0]];
      } else {
        const { data: profs, error: profErr } = await service.from("profiles").select("id").ilike("nickname", `%${actorQ.replace(/[\\%_]/g, "\\$&")}%`).limit(50);
        dbError(profErr);
        actorIds = (profs || []).map((p) => String(p.id));
        if (!actorIds.length) return { items: [], total: 0, page, limit };
      }
    }

    const buildQuery = (fields: string) => {
      let q = service
        .from("moderation_audit_logs")
        .select(fields, { count: "exact" })
        .order("created_at", { ascending: false });
      if (actorIds) q = q.in("actor_id", actorIds);
      if (targetType && targetType !== "all") q = q.eq("target_type", targetType);
      if (actionPrefix && actionPrefix !== "all") q = q.ilike("action", `${actionPrefix.replace(/[\\%_]/g, "\\$&")}%`);
      if (rawQ) {
        if (UUID_RE.test(rawQ)) {
          q = q.eq("target_id", rawQ.match(UUID_RE)![0]);
        } else {
          const safeQ = rawQ.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").slice(0, 80);
          if (safeQ) q = q.or(`reason.ilike.%${safeQ}%,action.ilike.%${safeQ}%`);
        }
      }
      return q.range((page - 1) * limit, page * limit - 1);
    };

    let result = await buildQuery("id,actor_id,action,target_type,target_id,reason,details,rolled_back_at,rolled_back_by,created_at");
    if (result.error && isMissingColumnError(result.error)) {
      result = await buildQuery("id,actor_id,action,target_type,target_id,reason,details,created_at");
    }
    dbError(result.error);
    const rows = (result.data || []) as unknown as Array<{
      id: number;
      actor_id: string | null;
      action: string;
      target_type: string;
      target_id: string | null;
      reason: string | null;
      details: Record<string, unknown>;
      rolled_back_at?: string | null;
      rolled_back_by?: string | null;
      created_at: string;
    }>;
    const count = result.count;
    const loadedActorIds = [...new Set(rows.map((row) => row.actor_id).filter((id): id is string => Boolean(id)))];
    const actors = loadedActorIds.length
      ? await service.from("profiles").select("id,nickname").in("id", loadedActorIds)
      : { data: [], error: null };
    dbError(actors.error);
    const names = new Map((actors.data || []).map((actor) => [actor.id, actor.nickname || "管理员"]));
    return {
      items: rows.map((row) => ({ ...row, actor: row.actor_id ? names.get(row.actor_id) || "管理员" : "系统" })),
      total: count || 0,
      page,
      limit,
    };
  });
}
