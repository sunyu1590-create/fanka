import { NextRequest } from "next/server";
import { ApiError, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { createCaptchaChallenge } from "@/lib/server/captcha";

/** 下发一个滑动拼图人机验证挑战（注册发码前必须先通过）。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const challenge = await createCaptchaChallenge("signup", clientIp(req));
    return challenge;
  });
}
