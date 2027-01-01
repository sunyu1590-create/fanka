import { NextRequest, NextResponse } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { createGithubOAuthState, isGithubOAuthConfigured } from "@/lib/server/github-live";

export const dynamic = "force-dynamic";

function resolvePublicOrigin(req: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  const fwdHost = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  const fwdProto = (req.headers.get("x-forwarded-proto") || "https").split(",")[0].trim();
  if (fwdHost && !/^(127\.0\.0\.1|localhost|0\.0\.0\.0)(:\d+)?$/i.test(fwdHost)) {
    return `${fwdProto}://${fwdHost}`.replace(/\/+$/, "");
  }
  return "https://heika.cloud";
}

function resolveCallbackUrl(req: NextRequest): string {
  const explicit = process.env.GITHUB_OAUTH_CALLBACK_URL?.trim();
  if (explicit) return explicit;
  return `${resolvePublicOrigin(req)}/api/v1/auth/github/callback`;
}

function buildGithubAuthorizeUrl(req: NextRequest, userId: string, returnTo: string): string {
  if (!isGithubOAuthConfigured()) {
    throw new ApiError(503, "服务端尚未配置 GitHub OAuth（GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET）");
  }
  const clientId = process.env.GITHUB_CLIENT_ID!.trim();
  const state = createGithubOAuthState(userId, returnTo);
  const redirectUri = resolveCallbackUrl(req);
  const qs = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "read:user",
    state,
    allow_signup: "true",
  });
  return `https://github.com/login/oauth/authorize?${qs.toString()}`;
}

/** 前端通过 cloudFetch POST 换取带签名的 GitHub OAuth 授权地址（兼容 Bearer Token 与 Cookie 会话） */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const body = (await req.json().catch(() => ({}))) as { returnTo?: string };
    const returnTo = typeof body.returnTo === "string" ? body.returnTo : "/apps/discover";
    return {
      authorizeUrl: buildGithubAuthorizeUrl(req, user!.id, returnTo),
    };
  });
}

/** 支持已登录 Cookie 会话直接浏览器跳转 */
export async function GET(req: NextRequest) {
  try {
    const { user } = await context(req, true);
    const returnTo = req.nextUrl.searchParams.get("returnTo") || "/apps/discover";
    const url = buildGithubAuthorizeUrl(req, user!.id, returnTo);
    return NextResponse.redirect(url);
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : "发起 GitHub 授权失败";
    const target = new URL("/apps/discover", resolvePublicOrigin(req));
    target.searchParams.set("gh_err", msg);
    return NextResponse.redirect(target);
  }
}
