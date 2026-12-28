import { NextRequest } from "next/server";
import { ApiError, guardAccess, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { createCaptchaChallenge } from "@/lib/server/captcha";
import { enforceCustomRate } from "@/lib/server/guest-rate";

const ALLOWED_PURPOSES = ["signup", "login", "reset"] as const;
type CaptchaPurpose = (typeof ALLOWED_PURPOSES)[number];

/** 下发一个滑动拼图人机验证挑战（发邮箱验证码前必须先通过）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    enforceCustomRate(req, "captcha_challenge", 30, 60_000, "人机验证请求过于频繁，请稍后再试");
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const rawPurpose = typeof body?.purpose === "string" ? body.purpose.trim() : "signup";
    const purpose: CaptchaPurpose = ALLOWED_PURPOSES.includes(rawPurpose as CaptchaPurpose)
      ? (rawPurpose as CaptchaPurpose)
      : "signup";
    if (rawPurpose && !ALLOWED_PURPOSES.includes(rawPurpose as CaptchaPurpose)) {
      throw new ApiError(400, "验证用途无效");
    }
    const challenge = await createCaptchaChallenge(purpose, clientIp(req));
    return challenge;
  });
}
