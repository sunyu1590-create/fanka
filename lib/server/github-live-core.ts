import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * 纯逻辑与签名工具（仅依赖 node:crypto，便于直接执行 node --test 单元测试）。
 */

export const GITHUB_SEARCH_QUOTAS = {
  /** 未登录黑卡访客：全库搜索上限（含本地 + 实时） */
  guestAllSearchDaily: 3,
  /** 已登录黑卡但未授权 GitHub：实时 GitHub 搜索体验次数 */
  authedUnboundLiveSearch: 2,
  /** 默认热度自动入待办阈值（独立查看人数） */
  defaultTodoUniqueViewers: 5,
  /** 默认热度分自动入待办阈值 */
  defaultTodoHeatScore: 15,
  /** 缓存过期天数 */
  cacheTtlDays: 30,
} as const;

const SAFE_PART_RE = /^[A-Za-z0-9_.-]+$/;

export function normalizeRepoKey(owner: string, repo: string): string | null {
  const o = owner.trim();
  const r = repo.trim().replace(/\.git$/i, "");
  if (!o || !r || o === "." || o === ".." || r === "." || r === "..") return null;
  if (!SAFE_PART_RE.test(o) || !SAFE_PART_RE.test(r)) return null;
  return `${o}/${r}`.toLowerCase();
}

export function parseRepoInput(input: {
  repo?: string;
  owner?: string;
  repoName?: string;
}): { owner: string; repo: string; repoKey: string } | null {
  if (input.owner && input.repoName) {
    const repoKey = normalizeRepoKey(input.owner, input.repoName);
    if (!repoKey) return null;
    return { owner: input.owner.trim(), repo: input.repoName.trim().replace(/\.git$/i, ""), repoKey };
  }
  const raw = (input.repo || "").trim();
  if (!raw) return null;
  const cleaned = raw
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const repoKey = normalizeRepoKey(parts[0], parts[1]);
  if (!repoKey) return null;
  return { owner: parts[0], repo: parts[1].replace(/\.git$/i, ""), repoKey };
}

export function computeGithubHeatScore(metrics: {
  uniqueViewers: number;
  viewHits: number;
  searchHits: number;
}): number {
  const uv = Math.max(0, Math.floor(metrics.uniqueViewers));
  const vh = Math.max(0, Math.floor(metrics.viewHits));
  const sh = Math.max(0, Math.floor(metrics.searchHits));
  return uv * 3 + Math.min(vh, uv * 3 + 2) + Math.min(sh, 30);
}

function oauthStateSecret(): string {
  const raw =
    process.env.WEB_SESSION_TICKET_SECRET ||
    process.env.HEIKA_REAUTH_SECRET ||
    process.env.AI_SETTINGS_ENCRYPTION_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!raw) throw new Error("服务端签名密钥尚未配置");
  return raw;
}

export function createGithubOAuthState(userId: string, returnTo = "/apps/discover"): string {
  const safeReturn = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/apps/discover";
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, ret: safeReturn, exp: Date.now() + 10 * 60_000 }),
    "utf8",
  ).toString("base64url");
  const sig = createHmac("sha256", oauthStateSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGithubOAuthState(state: string): { userId: string; returnTo: string } {
  const dot = state.indexOf(".");
  if (dot <= 0) throw new Error("GitHub 授权状态无效，请重新发起授权");
  const payload = state.slice(0, dot);
  const sig = state.slice(dot + 1);
  const expected = createHmac("sha256", oauthStateSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("GitHub 授权签名校验失败，请重试");
  }
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
    uid?: string;
    ret?: string;
    exp?: number;
  };
  if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) {
    throw new Error("GitHub 授权已过期，请重新点击授权");
  }
  const safeReturn = parsed.ret && parsed.ret.startsWith("/") && !parsed.ret.startsWith("//") ? parsed.ret : "/apps/discover";
  return { userId: parsed.uid, returnTo: safeReturn };
}
