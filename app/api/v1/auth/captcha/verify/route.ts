import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { verifyCaptchaChallenge, type CaptchaTracePoint } from "@/lib/server/captcha";

/** 校验滑动拼图答案，通过后签发一次性票据（发邮箱验证码时核销）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const id = String(body.id || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(400, "验证参数无效");
    const x = Number(body.x);
    if (!Number.isFinite(x)) throw new ApiError(400, "验证参数无效");
    const trace = Array.isArray(body.trace) ? (body.trace as CaptchaTracePoint[]) : [];
    const result = await verifyCaptchaChallenge(id, x, trace);
    return result;
  });
}
