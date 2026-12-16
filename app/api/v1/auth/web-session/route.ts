import { NextRequest } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { createWebSessionTicket } from "@/lib/server/web-session-ticket";

/** APP 换取一次性网页登录凭证：校验 APP 令牌后签发 60 秒有效的 ticket，不把令牌放进 URL。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const email = user?.email || "";
    if (!email.includes("@")) throw new ApiError(400, "当前账号未绑定邮箱，暂时无法同步网页会话");
    return createWebSessionTicket(email);
  });
}
