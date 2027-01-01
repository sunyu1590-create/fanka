import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requirePermission, roleHasPermission } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const allowedScopes = new Set(["post", "comment", "message", "profile"]);
function parseScopes(value: unknown) {
  if (!Array.isArray(value)) throw new ApiError(400, "请选择至少一个拦截范围");
  const scopes = [...new Set(value.filter((item): item is string => typeof item === "string"))];
  if (!scopes.length || scopes.some((scope) => !allowedScopes.has(scope))) throw new ApiError(400, "关键词拦截范围无效");
  return scopes;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data: profile, error: profErr } = await db.from("profiles").select("role").eq("id", user!.id).single();
    dbError(profErr);
    const role = profile?.role;
    if (
      !roleHasPermission(role, "keywords.manage") &&
      !roleHasPermission(role, "reports.manage") &&
      !roleHasPermission(role, "comments.manage")
    ) {
      throw new ApiError(403, "没有查看关键词规则的权限");
    }
    const admin = adminClient();
    const primary = await admin
      .from("moderation_keyword_rules")
      .select("id,keyword,scopes,enabled,hit_count,false_positive_count,last_hit_at,created_at,updated_at")
      .order("updated_at", { ascending: false })
      .limit(200);
    if (primary.error && isMissingColumnError(primary.error)) {
      const fb = await admin
        .from("moderation_keyword_rules")
        .select("id,keyword,scopes,enabled,created_at,updated_at")
        .order("updated_at", { ascending: false })
        .limit(200);
      dbError(fb.error);
      return {
        items: (fb.data || []).map((r) => ({ ...r, hit_count: 0, false_positive_count: 0, last_hit_at: null })),
      };
    }
    dbError(primary.error);
    return { items: primary.data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "keywords.manage");
    const admin = adminClient();
    const body = await jsonBody(req);
    const keyword = textField(body.keyword, "关键词", 1, 80);
    const scopes = parseScopes(body.scopes);
    const { data, error } = await admin.from("moderation_keyword_rules").insert({
      keyword, scopes, enabled: body.enabled !== false, created_by: user.id, updated_by: user.id,
    }).select("id,keyword,scopes,enabled,created_at,updated_at").single();
    dbError(error);
    if (!data) throw new ApiError(500, "关键词规则保存失败");
    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "keyword_rule_created",
      targetType: "keyword_rule",
      targetId: data.id,
      reason: keyword,
      details: { scopes, after: { keyword, scopes, enabled: data.enabled }, rollback_available: true },
    });
    return { ...data, hit_count: 0, false_positive_count: 0, last_hit_at: null };
  });
}
