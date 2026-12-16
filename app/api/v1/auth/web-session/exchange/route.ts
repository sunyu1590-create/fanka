import { NextRequest } from "next/server";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { issueSessionForEmail } from "@/lib/server/issue-session";
import { consumeWebSessionTicket } from "@/lib/server/web-session-ticket";

/** 网页端用一次性 ticket 换取独立的网页会话，与 APP 会话各自刷新、互不踢下线。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const body = await jsonBody(req);
    const ticket = typeof body.ticket === "string" ? body.ticket.trim() : "";
    if (!ticket) throw new ApiError(400, "缺少登录凭证");
    const email = consumeWebSessionTicket(ticket);
    return issueSessionForEmail(email) as unknown as Record<string, unknown>;
  });
}
