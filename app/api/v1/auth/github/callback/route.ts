import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/lib/server/api";
import {
  isGithubOAuthConfigured,
  saveUserGithubConnection,
  verifyGithubOAuthState,
} from "@/lib/server/github-live";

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

function redirectWithParams(req: NextRequest, returnTo: string, params: Record<string, string>) {
  const baseOrigin = resolvePublicOrigin(req);
  const safePath = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/apps/discover";
  const url = new URL(safePath, baseOrigin);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return NextResponse.redirect(url);
}

export async function GET(req: NextRequest) {
  const code = (req.nextUrl.searchParams.get("code") || "").trim();
  const state = (req.nextUrl.searchParams.get("state") || "").trim();
  const oauthError = (req.nextUrl.searchParams.get("error") || "").trim();

  let returnTo = "/apps/discover";
  let userId = "";

  try {
    if (oauthError) {
      throw new ApiError(400, oauthError === "access_denied" ? "你已取消 GitHub 授权" : `GitHub 授权失败：${oauthError}`);
    }
    if (!code || !state) {
      throw new ApiError(400, "缺少 GitHub 授权回调参数");
    }
    if (!isGithubOAuthConfigured()) {
      throw new ApiError(503, "服务端尚未配置 GitHub OAuth");
    }

    const verified = verifyGithubOAuthState(state);
    userId = verified.userId;
    returnTo = verified.returnTo;

    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "HEIKA-AppStore-OAuth/1.0",
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID!.trim(),
        client_secret: process.env.GITHUB_CLIENT_SECRET!.trim(),
        code,
        redirect_uri:
          process.env.GITHUB_OAUTH_CALLBACK_URL?.trim() ||
          `${resolvePublicOrigin(req)}/api/v1/auth/github/callback`,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new ApiError(502, tokenJson.error_description || "换取 GitHub 访问令牌失败");
    }

    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "HEIKA-AppStore-OAuth/1.0",
      },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (!userRes.ok) {
      throw new ApiError(502, `获取 GitHub 用户信息失败（HTTP ${userRes.status}）`);
    }

    const ghUser = (await userRes.json()) as {
      id?: number;
      login?: string;
      name?: string | null;
      avatar_url?: string | null;
      email?: string | null;
    };

    if (!ghUser.id || !ghUser.login) {
      throw new ApiError(502, "GitHub 账号信息不完整");
    }

    await saveUserGithubConnection({
      userId,
      githubUserId: Number(ghUser.id),
      githubLogin: String(ghUser.login),
      githubName: ghUser.name ? String(ghUser.name) : null,
      githubAvatarUrl: ghUser.avatar_url ? String(ghUser.avatar_url) : null,
      githubEmail: ghUser.email ? String(ghUser.email) : null,
      scopes: String(tokenJson.scope || "read:user"),
      accessToken: tokenJson.access_token,
    });

    return redirectWithParams(req, returnTo, { gh_bound: "1", gh_login: String(ghUser.login) });
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : "GitHub 授权绑定失败，请重试";
    return redirectWithParams(req, returnTo, { gh_err: msg });
  }
}
