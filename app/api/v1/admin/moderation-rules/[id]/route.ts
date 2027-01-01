import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requirePermission } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const allowedScopes = new Set(["post", "comment", "message", "profile"]);
function parseScopes(value: unknown) {
  if (!Array.isArray(value)) throw new ApiError(400, "请选择至少一个拦截范围");
  const scopes = [...new Set(value.filter((item): item is string => typeof item === "string"))];
  if (!scopes.length || scopes.some((scope) => !allowedScopes.has(scope))) throw new ApiError(400, "关键词拦截范围无效");
  return scopes;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requirePermission(req, "keywords.manage");
    const admin = adminClient();
    const body = await jsonBody(req);
    const id = uuid((await params).id);
    const { data: before } = await admin
      .from("moderation_keyword_rules")
      .select("id,keyword,scopes,enabled")
      .eq("id", id)
      .maybeSingle();
    if (!before) throw new ApiError(404, "关键词规则不存在或已被删除");

    const values: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: user.id };
    if (body.keyword !== undefined) values.keyword = textField(body.keyword, "关键词", 1, 80);
    if (body.scopes !== undefined) values.scopes = parseScopes(body.scopes);
    if (body.enabled !== undefined) {
      if (typeof body.enabled !== "boolean") throw new ApiError(400, "规则状态无效");
      values.enabled = body.enabled;
    }
    if (typeof body.false_positive_count === "number" && Number.isFinite(body.false_positive_count) && body.false_positive_count >= 0) {
      values.false_positive_count = Math.round(body.false_positive_count);
    }
    if (Object.keys(values).length === 2) throw new ApiError(400, "没有需要保存的修改");
    let res = await admin
      .from("moderation_keyword_rules")
      .update(values)
      .eq("id", id)
      .select("id,keyword,scopes,enabled,hit_count,false_positive_count,last_hit_at")
      .maybeSingle();
    if (res.error && isMissingColumnError(res.error)) {
      const { false_positive_count: _dropFp, ...legacyValues } = values;
      void _dropFp;
      res = await admin
        .from("moderation_keyword_rules")
        .update(legacyValues)
        .eq("id", id)
        .select("id,keyword,scopes,enabled")
        .maybeSingle() as typeof res;
    }
    dbError(res.error);
    const data = res.data;
    if (!data) throw new ApiError(404, "关键词规则不存在或已被删除");
    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "keyword_rule_updated",
      targetType: "keyword_rule",
      targetId: id,
      reason: data.keyword,
      details: { before, after: { keyword: data.keyword, scopes: data.scopes, enabled: data.enabled }, rollback_available: true },
    });
    return data;
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await requirePermission(req, "keywords.manage");
    const admin = adminClient();
    const id = uuid((await params).id);
    const { data, error } = await admin.from("moderation_keyword_rules").delete().eq("id", id).select("id,keyword,scopes,enabled").maybeSingle();
    dbError(error);
    if (!data) throw new ApiError(404, "关键词规则不存在或已被删除");
    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "keyword_rule_deleted",
      targetType: "keyword_rule",
      targetId: id,
      reason: data.keyword,
      details: { before: { keyword: data.keyword, scopes: data.scopes, enabled: data.enabled }, rollback_available: true },
    });
    return { deleted: true };
  });
}
