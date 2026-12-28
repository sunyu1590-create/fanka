import { randomBytes, createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import {
  applyStepUpSuccess,
  getUserMfaConfig,
  mutateUserMfaConfig,
  parseClientInfo,
  recordSecurityEvent,
  requireStepUpVerification,
} from "@/lib/server/security-center";

function digest(code: string) {
  return createHash("sha256").update(code.replace(/[^a-f0-9]/gi, "").toUpperCase()).digest("hex");
}

async function optionalJsonBody(req: NextRequest): Promise<Record<string, unknown>> {
  const raw = await req.text().catch(() => "");
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw new ApiError(400, "请求内容不是有效 JSON");
  }
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    if (!user?.email) throw new ApiError(400, "账号邮箱不可用");
    const body = await optionalJsonBody(req);
    const db = adminClient();
    const [{ count: activeCount, error: countError }, cfg] = await Promise.all([
      db.from("account_recovery_codes").select("user_id", { count: "exact", head: true }).eq("user_id", user.id),
      getUserMfaConfig(user.id),
    ]);
    dbError(countError);

    const needsStepUp = cfg.enabled || (activeCount ?? 0) > 0;
    if (needsStepUp) {
      const stepUp = await requireStepUpVerification({
        cfg,
        userId: user.id,
        userEmail: user.email,
        body,
        actionLabel: "重新生成账号恢复码",
      });
      await mutateUserMfaConfig(user.id, (latest) => ({
        next: applyStepUpSuccess(latest, stepUp),
        result: undefined,
      }));
    }

    const codes = Array.from({ length: 8 }, () => randomBytes(10).toString("hex").toUpperCase().match(/.{1,5}/g)!.join("-"));
    const { error: deleteError } = await db.from("account_recovery_codes").delete().eq("user_id", user.id);
    dbError(deleteError);
    const { error } = await db.from("account_recovery_codes").insert(codes.map((code) => ({ user_id: user.id, email: user.email!.toLowerCase(), code_hash: digest(code) })));
    dbError(error);
    if (needsStepUp) {
      await recordSecurityEvent(user.id, "recovery_codes_reset", "重新生成账号恢复码", "旧恢复码已失效并签发 8 枚新恢复码", parseClientInfo(req).ip);
    }
    return { codes };
  });
}
