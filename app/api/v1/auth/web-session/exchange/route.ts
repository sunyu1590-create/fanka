import { NextRequest } from "next/server";
import { ApiError, guardAccess, jsonBody, respond } from "@/lib/server/api";
import { enforceCustomRate } from "@/lib/server/guest-rate";
import { issueSessionForEmail } from "@/lib/server/issue-session";
import { recordUserSession, type SessionMode } from "@/lib/server/security-center";
import { consumeWebSessionTicket } from "@/lib/server/web-session-ticket";

/** 网页端用一次性 ticket 换取独立的网页会话，与 APP 会话各自刷新、互不踢下线。 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    await guardAccess(req, "auth");
    enforceCustomRate(req, "web_session_exchange", 30, 60_000, "登录凭证校验过于频繁，请稍后再试");
    const body = await jsonBody(req);
    const ticket = typeof body.ticket === "string" ? body.ticket.trim() : "";
    if (!ticket) throw new ApiError(400, "缺少登录凭证");
    const email = consumeWebSessionTicket(ticket);
    const session = await issueSessionForEmail(email);
    const userId = typeof session.user?.id === "string" ? session.user.id : "";
    const accessToken = String(session.access_token || "");
    const sessionMode: SessionMode = body.sessionMode === "persistent" ? "persistent" : "daily";
    const rec = userId && accessToken
      ? await recordUserSession({
          userId,
          accessToken,
          req,
          sessionMode,
          explicitClientType: "web",
        })
      : null;
    return {
      ...(session as unknown as Record<string, unknown>),
      sessionMode: rec?.sessionMode ?? sessionMode,
      sessionExpiresAt: rec?.expiresAt ?? null,
    };
  });
}
