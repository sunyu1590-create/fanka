import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, config, jsonBody, respond } from "@/lib/server/api";
import { tryNormalizePhone } from "@/lib/server/phone";
import { assertLoginNotLocked, clearLoginFailures, recordLoginFailure } from "@/lib/server/guest-rate";

/**
 * 统一登录入口：支持「邮箱 + 密码」与「手机号 + 密码」。
 * 手机号通过 account_phones 解析出账号邮箱后，再用 Supabase 密码登录，
 * 返回与 GoTrue 一致的 session JSON，客户端 setSession 即可。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    // 防撞库：锁定期内直接拒绝，失败次数超阈值后锁定 15 分钟。
    assertLoginNotLocked(req);
    const body = await jsonBody(req);
    const identifier = typeof body.identifier === "string" ? body.identifier.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!identifier) throw new ApiError(400, "请输入邮箱或手机号");
    if (!password) throw new ApiError(400, "请输入密码");

    let email: string | null = null;
    const phone = tryNormalizePhone(identifier);
    if (phone) {
      const db = adminClient();
      const row = await db.from("account_phones").select("user_id").eq("phone", phone).maybeSingle();
      if (row.error) throw new ApiError(503, "登录服务暂不可用，请稍后重试");
      if (row.data?.user_id) {
        const latest = await db.rpc("auth_user_email_by_id", { p_uid: row.data.user_id });
        if (latest.error) throw new ApiError(503, "登录服务暂不可用，请稍后重试");
        email = (latest.data as string | null) || null;
      }
    } else if (identifier.includes("@")) {
      email = identifier.toLowerCase();
    } else {
      throw new ApiError(400, "请输入正确的邮箱或手机号");
    }
    if (!email) throw new ApiError(401, "账号或密码不正确");

    const { url, key } = config();
    const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      // 密码错误计数：超阈值即锁定，防暴力破解
      recordLoginFailure(req);
      throw new ApiError(401, "账号或密码不正确");
    }
    clearLoginFailures(req);
    return data.session as unknown as Record<string, unknown>;
  });
}
