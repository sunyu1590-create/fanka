import { NextRequest } from "next/server";
import { ApiError, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { requireFeature } from "@/lib/server/feature-flags";
import { isValidEmail, normalizeEmail, requestEmailCode } from "@/lib/server/email-codes";
import { consumeCaptchaTicket } from "@/lib/server/captcha";

const PURPOSES = ["signup", "login", "reset"] as const;
type Purpose = (typeof PURPOSES)[number];

/** 发送邮箱验证码（注册确认 / 邮箱验证码登录 / 找回密码）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    const body = await jsonBody(req);
    const purpose = String(body.purpose || "login");
    if (!PURPOSES.includes(purpose as Purpose)) throw new ApiError(400, "验证码用途无效");
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) throw new ApiError(400, "邮箱格式不正确");
    if (purpose === "signup") await requireFeature("register");
    const ticket = String(body.captchaTicket || "").trim();
    // 注册场景强制校验一次性人机验证票据；登录/重置场景若携带票据或启用严格开关亦强制校验。
    if (purpose === "signup") {
      await consumeCaptchaTicket(ticket, "signup");
    } else if (ticket || process.env.HEIKA_REQUIRE_OTP_CAPTCHA === "true") {
      await consumeCaptchaTicket(ticket, purpose);
    }
    return requestEmailCode({ email, purpose: purpose as Purpose, ip: clientIp(req) });
  });
}
