import { NextRequest } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { createWebSessionTicket } from "@/lib/server/web-session-ticket";

/**
 * 网页端注册成功后签发一次性票据交给 APP。
 *
 * 网页与 APP 的会话各自刷新、互不踢下线：网页拿到票据后通过原生桥通知 APP，
 * APP 再用票据换取一份独立会话完成登录。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const email = user?.email || "";
    if (!email.includes("@")) throw new ApiError(400, "当前账号未绑定邮箱，暂时无法同步到 APP");
    return createWebSessionTicket(email);
  });
}
