import { createClient } from "@supabase/supabase-js";
import { adminClient } from "./admin-client";
import { ApiError, config } from "./api";

export type IssuedSession = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  token_type: string;
  user?: Record<string, unknown>;
};

/**
 * 为已确认身份的邮箱签发标准 Supabase 会话。
 *
 * 用于邮箱验证码登录（没有密码）：管理员端生成一次性 magiclink token，
 * 再由匿名客户端走标准 verifyOtp 换取与密码登录同结构的 session，
 * 这样网页和安卓原有的会话保存、刷新逻辑都不需要改。
 */
export async function issueSessionForEmail(email: string): Promise<IssuedSession> {
  const admin = adminClient();
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) {
    console.error("[issue-session] generateLink failed", link.error.message);
    throw new ApiError(503, "登录会话签发失败，请稍后重试");
  }
  const hashedToken = link.data?.properties?.hashed_token;
  if (!hashedToken) throw new ApiError(503, "登录会话签发失败，请稍后重试");

  const { url, key } = config();
  const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await anon.auth.verifyOtp({ token_hash: hashedToken, type: "magiclink" });
  if (error || !data.session) {
    console.error("[issue-session] verifyOtp failed", error?.message || "no session");
    throw new ApiError(503, "登录会话签发失败，请稍后重试");
  }
  return data.session as unknown as IssuedSession;
}
