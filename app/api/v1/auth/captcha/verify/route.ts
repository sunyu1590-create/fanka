import { NextRequest } from "next/server";
import { ApiError, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { verifyCaptchaChallenge, type CaptchaTracePoint } from "@/lib/server/captcha";
import { enforceCustomRate } from "@/lib/server/guest-rate";

/** 校验滑动拼图答案，通过后签发一次性票据（发邮箱验证码时核销）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    enforceCustomRate(req, "captcha_verify", 24, 60_000, "人机验证尝试过于频繁，请稍后再试");
    const body = await jsonBody(req);
    const id = String(body.id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "验证参数无效");
    const x = Number(body.x);
    if (!Number.isFinite(x)) throw new ApiError(400, "验证参数无效");
    const trace = Array.isArray(body.trace) ? (body.trace as CaptchaTracePoint[]) : [];
    const result = await verifyCaptchaChallenge(id, x, trace, clientIp(req));
    return result;
  });
}
