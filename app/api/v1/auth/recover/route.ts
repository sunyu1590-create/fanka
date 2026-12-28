import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, guardAccess, jsonBody, respond, textField } from "@/lib/server/api";
import { assertLoginNotLocked, clearLoginFailures, recordLoginFailure } from "@/lib/server/guest-rate";
import { revokeAllUserSessions } from "@/lib/server/security-center";

function digest(code: string) {
  return createHash("sha256").update(code.replace(/[^a-f0-9]/gi, "").toUpperCase()).digest("hex");
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    assertLoginNotLocked(req, rawEmail || undefined);
    const email = textField(body.email, "邮箱", 3, 254).toLowerCase();
    const code = textField(body.code, "恢复码", 10, 64);
    const password = textField(body.password, "新密码", 8, 128);
    const db = adminClient();
    const { data: row, error } = await db.from("account_recovery_codes").delete().eq("email", email).eq("code_hash", digest(code)).select("user_id").maybeSingle();
    if (error) throw new ApiError(503, "恢复码验证暂不可用");
    if (!row) {
      recordLoginFailure(req, email);
      throw new ApiError(400, "邮箱或恢复码不正确");
    }
    clearLoginFailures(req, email);
    const { error: updateError } = await db.auth.admin.updateUserById(row.user_id, { password });
    if (updateError) throw new ApiError(400, "密码更新失败，请重新生成恢复码后再试");
    await revokeAllUserSessions(String(row.user_id));
    return { message: "密码已更新，请使用新密码登录" };
  });
}
