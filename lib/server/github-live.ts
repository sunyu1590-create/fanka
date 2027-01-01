import { NextRequest } from "next/server";
import { ApiError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { completeAiChat } from "@/lib/server/ai-provider";
import { decryptSecret, encryptSecret } from "@/lib/server/secret-box";
import { getCachedOrFetch } from "@/lib/server/ttl-cache";
import { guestKey } from "@/lib/server/guest-rate";
import { guestLocalDate } from "@/lib/server/guest-flip-quota";
import {
  GITHUB_SEARCH_QUOTAS,
  computeGithubHeatScore,
  createGithubOAuthState as createSignedGithubState,
  normalizeRepoKey,
  parseRepoInput,
  verifyGithubOAuthState as verifySignedGithubState,
} from "@/lib/server/github-live-core";

export {
  GITHUB_SEARCH_QUOTAS,
  computeGithubHeatScore,
  normalizeRepoKey,
  parseRepoInput,
};

/**
 * GitHub 实时联邦搜索、OAuth 绑定、三级配额限流、按需 AI 解析缓存与 30 天冷数据淘汰。
 */

const UNBOUND_QUOTA_DATE = "2099-01-01";

export type GithubConnectionPublic = {
  connected: boolean;
  tokenStatus: "active" | "revoked" | "none";
  githubLogin: string | null;
  githubName: string | null;
  githubAvatarUrl: string | null;
  connectedAt: string | null;
  oauthConfigured: boolean;
};

export type GithubSearchQuotaInfo = {
  tier: "guest" | "authed_unbound" | "authed_bound";
  used: number;
  limit: number | null;
  remaining: number | null;
  guestSearchUsed: number;
  guestSearchLimit: number;
  canLiveSearch: boolean;
  requireLogin: boolean;
  requireGithubAuth: boolean;
};

export type GithubLiveSearchItem = {
  repoKey: string;
  fullName: string;
  owner: string;
  repoName: string;
  htmlUrl: string;
  homepage: string | null;
  description: string;
  language: string | null;
  license: string | null;
  stars: number;
  forks: number;
  topics: string[];
  pushedAt: string | null;
  aiTitle: string | null;
  aiTagline: string | null;
  aiCategory: string | null;
  hydrated: boolean;
  promotedSlug: string | null;
  status: "published" | "cached" | "todo_promote" | "remote";
};

export type GithubReleaseEntry = {
  tag: string;
  versionName: string;
  name: string;
  publishedAt: string | null;
  body: string;
  htmlUrl: string;
};

export type GithubHydratedRepo = {
  repoKey: string;
  fullName: string;
  owner: string;
  ownerAvatarUrl: string | null;
  repoName: string;
  htmlUrl: string;
  homepage: string | null;
  description: string;
  language: string | null;
  license: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  topics: string[];
  pushedAt: string | null;
  versionName: string;
  releaseNotes: string;
  releaseAssets: { name: string; url: string; sizeBytes: number }[];
  recentReleases: GithubReleaseEntry[];
  readmeImages: string[];
  aiTitle: string;
  aiTagline: string;
  aiDescription: string;
  aiFeatures: string[];
  aiCategory: string;
  aiHydratedAt: string | null;
  aiTranslated: boolean;
  status: "cached" | "todo_promote" | "promoted" | "ignored";
  promotedSlug: string | null;
  searchHits: number;
  viewHits: number;
  uniqueViewers: number;
  heatScore: number;
  fromCache: boolean;
};

export type GithubPoolConfig = {
  todoUniqueViewersThreshold: number;
  todoHeatScoreThreshold: number;
  cacheTtlDays: number;
};

const inFlightHolder = globalThis as unknown as {
  __heikaGhHydrateLocks?: Map<string, Promise<GithubHydratedRepo>>;
  __heikaGhBoundRate?: Map<string, number[]>;
  __heikaGuestSearchDedup?: Map<string, number>;
  __heikaGhExtraMeta?: Map<string, { ts: number; openIssues: number; ownerAvatarUrl: string | null; recentReleases: GithubReleaseEntry[] }>;
};
if (!inFlightHolder.__heikaGhHydrateLocks) inFlightHolder.__heikaGhHydrateLocks = new Map();
if (!inFlightHolder.__heikaGhBoundRate) inFlightHolder.__heikaGhBoundRate = new Map();
if (!inFlightHolder.__heikaGuestSearchDedup) inFlightHolder.__heikaGuestSearchDedup = new Map();
if (!inFlightHolder.__heikaGhExtraMeta) inFlightHolder.__heikaGhExtraMeta = new Map();

function hasChineseChars(s: string): boolean {
  return /[\u4e00-\u9fff]/.test(s);
}

function normalizeReleaseVersion(raw: string): string {
  const clean = String(raw || "latest").trim();
  const semverMatch = clean.match(/(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)/);
  return (semverMatch ? semverMatch[1] : clean.replace(/^v+/i, "")).slice(0, 28) || "latest";
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as Record<string, unknown>;
      } catch {
        /* ignore */
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        /* ignore */
      }
    }
  }
  return null;
}

export function isGithubOAuthConfigured(): boolean {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

export function createGithubOAuthState(userId: string, returnTo = "/apps/discover"): string {
  try {
    return createSignedGithubState(userId, returnTo);
  } catch (err) {
    throw new ApiError(503, err instanceof Error ? err.message : "服务端签名密钥尚未配置");
  }
}

export function verifyGithubOAuthState(state: string): { userId: string; returnTo: string } {
  try {
    return verifySignedGithubState(state);
  } catch (err) {
    throw new ApiError(400, err instanceof Error ? err.message : "GitHub 授权状态校验失败");
  }
}

export async function getUserGithubConnection(userId: string): Promise<GithubConnectionPublic> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("user_github_connections")
    .select("github_login,github_name,github_avatar_url,token_status,connected_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) {
    return {
      connected: false,
      tokenStatus: "none",
      githubLogin: null,
      githubName: null,
      githubAvatarUrl: null,
      connectedAt: null,
      oauthConfigured: isGithubOAuthConfigured(),
    };
  }
  const status = data.token_status === "revoked" ? "revoked" : "active";
  return {
    connected: status === "active",
    tokenStatus: status,
    githubLogin: String(data.github_login || ""),
    githubName: data.github_name ? String(data.github_name) : null,
    githubAvatarUrl: data.github_avatar_url ? String(data.github_avatar_url) : null,
    connectedAt: data.connected_at ? String(data.connected_at) : null,
    oauthConfigured: isGithubOAuthConfigured(),
  };
}

export async function saveUserGithubConnection(input: {
  userId: string;
  githubUserId: number;
  githubLogin: string;
  githubName: string | null;
  githubAvatarUrl: string | null;
  githubEmail: string | null;
  scopes: string;
  accessToken: string;
}) {
  const admin = adminClient();
  const { data: conflict } = await admin
    .from("user_github_connections")
    .select("user_id")
    .eq("github_user_id", input.githubUserId)
    .maybeSingle();
  if (conflict && String(conflict.user_id) !== input.userId) {
    throw new ApiError(409, "该 GitHub 账号已绑定其他黑卡账号，请解绑后再试");
  }
  const ciphertext = encryptSecret(input.accessToken);
  const now = new Date().toISOString();
  const { error } = await admin.from("user_github_connections").upsert(
    {
      user_id: input.userId,
      github_user_id: input.githubUserId,
      github_login: input.githubLogin,
      github_name: input.githubName,
      github_avatar_url: input.githubAvatarUrl,
      github_email: input.githubEmail,
      scopes: input.scopes || "read:user",
      access_token_ciphertext: ciphertext,
      token_status: "active",
      connected_at: now,
      updated_at: now,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new ApiError(500, "保存 GitHub 绑定信息失败，请稍后重试");
}

export async function disconnectUserGithubConnection(userId: string) {
  const admin = adminClient();
  const { error } = await admin.from("user_github_connections").delete().eq("user_id", userId);
  if (error) throw new ApiError(500, "解除 GitHub 绑定失败");
}

async function getDecryptedUserGithubToken(userId: string): Promise<{ token: string; login: string } | null> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("user_github_connections")
    .select("access_token_ciphertext,token_status,github_login")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data || data.token_status !== "active" || !data.access_token_ciphertext) return null;
  try {
    const token = decryptSecret(String(data.access_token_ciphertext));
    return { token, login: String(data.github_login || "") };
  } catch {
    return null;
  }
}

async function markUserGithubTokenRevoked(userId: string) {
  const admin = adminClient();
  await admin
    .from("user_github_connections")
    .update({ token_status: "revoked", updated_at: new Date().toISOString() })
    .eq("user_id", userId);
}

async function readUsageCounter(key: string, localDate: string): Promise<number> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("guest_flip_usage")
    .select("used")
    .eq("guest_key", key)
    .eq("local_date", localDate)
    .maybeSingle();
  if (error) return 0;
  return Number((data as { used?: number } | null)?.used || 0);
}

async function incrementUsageCounter(key: string, localDate: string, currentUsed: number): Promise<number> {
  const admin = adminClient();
  const nextUsed = currentUsed + 1;
  await admin
    .from("guest_flip_usage")
    .upsert(
      { guest_key: key, local_date: localDate, used: nextUsed, updated_at: new Date().toISOString() },
      { onConflict: "guest_key,local_date" },
    );
  return nextUsed;
}

/** 访客全库搜索限流：未登录黑卡账号时，每日所有库搜索最多 3 次 */
export async function getGuestAllSearchUsage(req: NextRequest): Promise<number> {
  return readUsageCounter(`search_all:${guestKey(req)}`, guestLocalDate());
}

export async function enforceGuestAllSearchQuota(
  req: NextRequest,
  queryTerm = "",
): Promise<{ used: number; limit: number; remaining: number }> {
  const gKey = guestKey(req);
  const key = `search_all:${gKey}`;
  const date = guestLocalDate();
  const limit = GITHUB_SEARCH_QUOTAS.guestAllSearchDaily;
  const used = await readUsageCounter(key, date);
  const normQ = queryTerm.trim().toLowerCase().slice(0, 60);
  const dedupMap = inFlightHolder.__heikaGuestSearchDedup!;
  const dedupKey = `${gKey}:${normQ}`;
  const now = Date.now();
  const lastAt = normQ ? dedupMap.get(dedupKey) : undefined;
  if (lastAt && now - lastAt < 30_000 && used > 0 && used <= limit) {
    return { used, limit, remaining: Math.max(0, limit - used) };
  }
  if (used >= limit) {
    throw new ApiError(429, `未登录游客每日最多搜索 ${limit} 次，登录黑卡账号即可解锁完整搜索`, {
      code: "guest_search_quota",
      details: { limitType: "guest_search_daily", used, limit },
    });
  }
  const nextUsed = await incrementUsageCounter(key, date, used);
  if (normQ) {
    dedupMap.set(dedupKey, now);
    if (dedupMap.size > 4000) {
      for (const [k, ts] of dedupMap) if (now - ts >= 30_000) dedupMap.delete(k);
    }
  }
  return { used: nextUsed, limit, remaining: Math.max(0, limit - nextUsed) };
}

/** 读取当前用户的 GitHub 实时搜索配额状态（不消耗额度） */
export async function getGithubSearchQuotaStatus(
  req: NextRequest,
  userId: string | null,
): Promise<{ quota: GithubSearchQuotaInfo; connection: GithubConnectionPublic }> {
  if (!userId) {
    const used = await getGuestAllSearchUsage(req);
    const limit = GITHUB_SEARCH_QUOTAS.guestAllSearchDaily;
    return {
      connection: {
        connected: false,
        tokenStatus: "none",
        githubLogin: null,
        githubName: null,
        githubAvatarUrl: null,
        connectedAt: null,
        oauthConfigured: isGithubOAuthConfigured(),
      },
      quota: {
        tier: "guest",
        used,
        limit,
        remaining: Math.max(0, limit - used),
        guestSearchUsed: used,
        guestSearchLimit: limit,
        canLiveSearch: used < limit,
        requireLogin: used >= limit,
        requireGithubAuth: false,
      },
    };
  }

  const connection = await getUserGithubConnection(userId);
  if (connection.connected) {
    return {
      connection,
      quota: {
        tier: "authed_bound",
        used: 0,
        limit: null,
        remaining: null,
        guestSearchUsed: 0,
        guestSearchLimit: GITHUB_SEARCH_QUOTAS.guestAllSearchDaily,
        canLiveSearch: true,
        requireLogin: false,
        requireGithubAuth: false,
      },
    };
  }

  const used = await readUsageCounter(`gh_live:${userId}`, UNBOUND_QUOTA_DATE);
  const limit = GITHUB_SEARCH_QUOTAS.authedUnboundLiveSearch;
  return {
    connection,
    quota: {
      tier: "authed_unbound",
      used,
      limit,
      remaining: Math.max(0, limit - used),
      guestSearchUsed: 0,
      guestSearchLimit: GITHUB_SEARCH_QUOTAS.guestAllSearchDaily,
      canLiveSearch: used < limit,
      requireLogin: false,
      requireGithubAuth: used >= limit,
    },
  };
}

function checkBoundUserLiveRate(userId: string) {
  const bucket = inFlightHolder.__heikaGhBoundRate!;
  const now = Date.now();
  const prev = (bucket.get(userId) || []).filter((ts) => now - ts < 60_000);
  if (prev.length >= 20) {
    bucket.set(userId, prev);
    throw new ApiError(429, "GitHub 实时搜索过于频繁，请稍后再试", {
      code: "github_live_rate_limit",
      headers: { "Retry-After": "30" },
    });
  }
  prev.push(now);
  bucket.set(userId, prev);
}

export async function getGithubPoolConfig(): Promise<GithubPoolConfig> {
  const admin = adminClient();
  const { data } = await admin
    .from("app_platform_settings")
    .select("value")
    .eq("key", "github_live_pool_config")
    .maybeSingle();
  const raw = (data?.value || {}) as Partial<GithubPoolConfig>;
  return {
    todoUniqueViewersThreshold: Math.max(1, Math.min(200, Number(raw.todoUniqueViewersThreshold) || GITHUB_SEARCH_QUOTAS.defaultTodoUniqueViewers)),
    todoHeatScoreThreshold: Math.max(3, Math.min(500, Number(raw.todoHeatScoreThreshold) || GITHUB_SEARCH_QUOTAS.defaultTodoHeatScore)),
    cacheTtlDays: Math.max(7, Math.min(180, Number(raw.cacheTtlDays) || GITHUB_SEARCH_QUOTAS.cacheTtlDays)),
  };
}

export async function saveGithubPoolConfig(patch: Partial<GithubPoolConfig>): Promise<GithubPoolConfig> {
  const current = await getGithubPoolConfig();
  const next: GithubPoolConfig = {
    todoUniqueViewersThreshold:
      patch.todoUniqueViewersThreshold !== undefined
        ? Math.max(1, Math.min(200, Number(patch.todoUniqueViewersThreshold) || current.todoUniqueViewersThreshold))
        : current.todoUniqueViewersThreshold,
    todoHeatScoreThreshold:
      patch.todoHeatScoreThreshold !== undefined
        ? Math.max(3, Math.min(500, Number(patch.todoHeatScoreThreshold) || current.todoHeatScoreThreshold))
        : current.todoHeatScoreThreshold,
    cacheTtlDays:
      patch.cacheTtlDays !== undefined
        ? Math.max(7, Math.min(180, Number(patch.cacheTtlDays) || current.cacheTtlDays))
        : current.cacheTtlDays,
  };
  const admin = adminClient();
  await admin
    .from("app_platform_settings")
    .upsert({ key: "github_live_pool_config", value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return next;
}

async function resolveGithubAuthHeaders(userId: string | null): Promise<{
  headers: Record<string, string>;
  usingUserToken: boolean;
}> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "HEIKA-AppStore-Live/1.0 (+https://heika.cloud)",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (userId) {
    const userToken = await getDecryptedUserGithubToken(userId);
    if (userToken) {
      headers.Authorization = `Bearer ${userToken.token}`;
      return { headers, usingUserToken: true };
    }
  }
  const fallback = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (fallback) {
    headers.Authorization = `Bearer ${fallback}`;
  }
  return { headers, usingUserToken: false };
}

type RawGithubSearchRepo = {
  full_name?: string;
  name?: string;
  owner?: { login?: string };
  html_url?: string;
  homepage?: string | null;
  description?: string | null;
  language?: string | null;
  license?: { spdx_id?: string | null } | null;
  stargazers_count?: number;
  forks_count?: number;
  topics?: string[];
  pushed_at?: string | null;
  archived?: boolean;
  disabled?: boolean;
};

/** 实时搜索 GitHub 仓库（带三级配额、15 分钟短缓存、与本地库去重合并） */
export async function searchGithubLive(
  req: NextRequest,
  userId: string | null,
  rawQuery: string,
): Promise<{
  items: GithubLiveSearchItem[];
  quota: GithubSearchQuotaInfo;
  connection: GithubConnectionPublic;
}> {
  const q = rawQuery.trim().slice(0, 80);
  if (!q) {
    const status = await getGithubSearchQuotaStatus(req, userId);
    return { items: [], ...status };
  }

  // 三级配额校验与扣减
  let activeQuota: GithubSearchQuotaInfo;
  const initial = await getGithubSearchQuotaStatus(req, userId);

  if (!userId) {
    // 访客：受全库每日 3 次限制（30 秒内同一关键词本地+GitHub 合并只计 1 次）
    const res = await enforceGuestAllSearchQuota(req, q);
    activeQuota = {
      ...initial.quota,
      used: res.used,
      remaining: res.remaining,
      guestSearchUsed: res.used,
      canLiveSearch: res.remaining > 0,
      requireLogin: res.remaining <= 0,
    };
  } else if (!initial.connection.connected) {
    const limit = GITHUB_SEARCH_QUOTAS.authedUnboundLiveSearch;
    if (initial.quota.used >= limit) {
      throw new ApiError(403, `免费实时 GitHub 搜索体验次数（${limit} 次）已用完，授权绑定你的 GitHub 账号即可解锁无限实时搜索`, {
        code: "github_auth_required",
        details: { used: initial.quota.used, limit, requireGithubAuth: true },
      });
    }
    const nextUsed = await incrementUsageCounter(`gh_live:${userId}`, UNBOUND_QUOTA_DATE, initial.quota.used);
    activeQuota = {
      ...initial.quota,
      used: nextUsed,
      remaining: Math.max(0, limit - nextUsed),
      canLiveSearch: nextUsed < limit,
      requireGithubAuth: nextUsed >= limit,
    };
  } else {
    checkBoundUserLiveRate(userId);
    activeQuota = initial.quota;
  }

  const normalizedQ = q.toLowerCase();
  const rawRepos = await getCachedOrFetch<RawGithubSearchRepo[]>(
    `gh_live_search_v1:${normalizedQ}`,
    async () => {
      const { headers, usingUserToken } = await resolveGithubAuthHeaders(userId);
      const searchUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(`${q} archived:false`)}&sort=stars&order=desc&per_page=10`;
      const res = await fetch(searchUrl, {
        headers,
        signal: AbortSignal.timeout(8500),
        cache: "no-store",
      }).catch(() => {
        throw new ApiError(502, "暂时无法连接 GitHub 搜索服务，请稍后重试");
      });

      if (res.status === 401 && usingUserToken && userId) {
        await markUserGithubTokenRevoked(userId);
        throw new ApiError(401, "你的 GitHub 授权已失效，请重新授权绑定", {
          code: "github_token_revoked",
        });
      }
      if (res.status === 403 || res.status === 429) {
        throw new ApiError(429, usingUserToken ? "你的 GitHub API 搜索配额暂时已达上限，请 1 分钟后再试" : "平台公共搜索配额繁忙，授权绑定自己的 GitHub 账号可获得独立高速配额", {
          code: "github_rate_limited",
        });
      }
      if (!res.ok) {
        throw new ApiError(502, `GitHub 搜索服务返回异常（HTTP ${res.status}）`);
      }
      const json = (await res.json()) as { items?: RawGithubSearchRepo[] };
      return (json.items || []).filter((r) => r.full_name && !r.archived && !r.disabled).slice(0, 10);
    },
    { ttlMs: 15 * 60_000, staleMs: 30 * 60_000 },
  );

  // 更新用户 Token 最近使用时间（异步，不阻塞）
  if (userId && initial.connection.connected) {
    void adminClient()
      .from("user_github_connections")
      .update({ last_used_at: new Date().toISOString() })
      .eq("user_id", userId);
  }

  const repoKeys = rawRepos
    .map((r) => (r.full_name || "").toLowerCase())
    .filter(Boolean);
  if (!repoKeys.length) {
    return { items: [], quota: activeQuota, connection: initial.connection };
  }

  const admin = adminClient();
  const htmlUrls = rawRepos.map((r) => String(r.html_url || "")).filter(Boolean);

  const [cacheRes, appsRes] = await Promise.all([
    admin
      .from("github_repo_cache")
      .select("repo_key,ai_title,ai_tagline,ai_category,ai_hydrated_at,status,promoted_slug")
      .in("repo_key", repoKeys),
    htmlUrls.length
      ? admin
          .from("apps")
          .select("slug,original_url,status")
          .eq("status", "published")
          .is("deleted_at", null)
          .in("original_url", htmlUrls)
      : Promise.resolve({ data: [] as { slug: string; original_url: string }[] }),
  ]);

  const cacheMap = new Map<string, { ai_title: string | null; ai_tagline: string | null; ai_category: string | null; ai_hydrated_at: string | null; status: string; promoted_slug: string | null }>();
  for (const row of cacheRes.data || []) {
    cacheMap.set(String(row.repo_key), row as typeof cacheMap extends Map<string, infer V> ? V : never);
  }

  const publishedByUrl = new Map<string, string>();
  for (const row of appsRes.data || []) {
    if (row.original_url && row.slug) {
      publishedByUrl.set(String(row.original_url).toLowerCase(), String(row.slug));
    }
  }

  const items: GithubLiveSearchItem[] = [];
  for (const r of rawRepos) {
    const fullName = String(r.full_name || "");
    const repoKey = fullName.toLowerCase();
    const cached = cacheMap.get(repoKey);
    if (cached?.status === "ignored") continue;

    const htmlUrl = String(r.html_url || `https://github.com/${fullName}`);
    const promotedSlug = cached?.promoted_slug || publishedByUrl.get(htmlUrl.toLowerCase()) || null;
    const spdx = r.license?.spdx_id && r.license.spdx_id !== "NOASSERTION" ? r.license.spdx_id : null;

    items.push({
      repoKey,
      fullName,
      owner: String(r.owner?.login || fullName.split("/")[0] || ""),
      repoName: String(r.name || fullName.split("/")[1] || ""),
      htmlUrl,
      homepage: r.homepage ? String(r.homepage) : null,
      description: String(r.description || ""),
      language: r.language ? String(r.language) : null,
      license: spdx,
      stars: Number(r.stargazers_count || 0),
      forks: Number(r.forks_count || 0),
      topics: Array.isArray(r.topics) ? r.topics.slice(0, 6).map(String) : [],
      pushedAt: r.pushed_at ? String(r.pushed_at) : null,
      aiTitle: cached?.ai_title || null,
      aiTagline: cached?.ai_tagline || null,
      aiCategory: cached?.ai_category || null,
      hydrated: Boolean(cached?.ai_hydrated_at),
      promotedSlug,
      status: promotedSlug
        ? "published"
        : cached?.status === "todo_promote"
          ? "todo_promote"
          : cached
            ? "cached"
            : "remote",
    });
  }

  // 异步记录已被缓存仓库的搜索热度（不阻塞响应）
  const actorKey = userId ? `u:${userId}` : `g:${guestKey(req)}`;
  void recordSearchHitsForCachedRepos(
    items.filter((i) => i.status === "cached" || i.status === "todo_promote").map((i) => i.repoKey),
    actorKey,
  );

  return { items, quota: activeQuota, connection: initial.connection };
}

async function recordSearchHitsForCachedRepos(repoKeys: string[], actorKey: string) {
  if (!repoKeys.length) return;
  try {
    const admin = adminClient();
    const now = new Date().toISOString();
    for (const repoKey of repoKeys.slice(0, 6)) {
      const { error: logErr } = await admin
        .from("github_repo_access_logs")
        .insert({ repo_key: repoKey, actor_key: actorKey, action: "search" });
      if (logErr) continue; // 同一用户已计入过搜索热度则跳过
      const { data: row } = await admin
        .from("github_repo_cache")
        .select("search_hits,view_hits,unique_viewers")
        .eq("repo_key", repoKey)
        .maybeSingle();
      if (!row) continue;
      const nextSearchHits = Number(row.search_hits || 0) + 1;
      const nextHeat = computeGithubHeatScore({
        uniqueViewers: Number(row.unique_viewers || 0),
        viewHits: Number(row.view_hits || 0),
        searchHits: nextSearchHits,
      });
      await admin
        .from("github_repo_cache")
        .update({ search_hits: nextSearchHits, heat_score: nextHeat, last_searched_at: now, last_accessed_at: now, updated_at: now })
        .eq("repo_key", repoKey);
    }
  } catch {
    /* non-blocking */
  }
}

function extractReadmeImages(readme: string, owner: string, repo: string, branch: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const rawBase = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`;
  const pushUrl = (raw: string) => {
    const clean = raw.trim().replace(/^<|>$/g, "");
    if (!clean || clean.startsWith("data:")) return;
    if (/shields\.io|badge|img\.shields|travis-ci|codecov|coveralls|star-history|github\.com\/[^/]+\/[^/]+\/actions|opencollective|buymeacoffee|patreon|sponsor/i.test(clean)) {
      return;
    }
    let resolved = clean;
    if (!/^https?:\/\//i.test(clean)) {
      resolved = new URL(clean.replace(/^\.?\//, ""), rawBase).toString();
    } else if (/github\.com\/[^/]+\/[^/]+\/blob\//i.test(clean)) {
      resolved = clean.replace("github.com/", "raw.githubusercontent.com/").replace("/blob/", "/");
    }
    if (/shields\.io|badgen\.net|star-history|contrib\.rocks|opencollective|buymeacoffee|sponsors|avatars\.githubusercontent\.com/i.test(resolved)) {
      return;
    }
    if (/(divider|separator|spacer|banner-line|hr-line|glow-line|badge)\./i.test(resolved)) {
      return;
    }
    if (!/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(resolved) && !/user-images\.githubusercontent\.com|github\.com\/user-attachments\/assets/i.test(resolved)) {
      return;
    }
    if (!seen.has(resolved)) {
      seen.add(resolved);
      results.push(resolved);
    }
  };
  const mdRe = /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdRe.exec(readme)) !== null && results.length < 4) pushUrl(m[1]);
  const htmlRe = /<img[^>]+src=["']([^"']+)["']/gi;
  while ((m = htmlRe.exec(readme)) !== null && results.length < 4) pushUrl(m[1]);
  return results.slice(0, 4);
}

/** 按需 AI 实时抓取与解析单个 GitHub 仓库（单仓库并发锁 + 永久缓存直到 30 天冷淘汰） */
export async function hydrateGithubRepo(
  req: NextRequest,
  userId: string | null,
  input: { repo?: string; owner?: string; repoName?: string; forceRefresh?: boolean },
): Promise<GithubHydratedRepo> {
  const parsed = parseRepoInput(input);
  if (!parsed) throw new ApiError(400, "GitHub 仓库路径格式无效");

  const { owner, repo, repoKey } = parsed;
  const forceRefresh = Boolean(input.forceRefresh);
  const admin = adminClient();
  const actorKey = userId ? `u:${userId}` : `g:${guestKey(req)}`;

  // 1. 先检查缓存表是否已有记录
  const { data: existing } = await admin
    .from("github_repo_cache")
    .select("*")
    .eq("repo_key", repoKey)
    .maybeSingle();

  if (existing && existing.status === "ignored") {
    throw new ApiError(404, "该仓库暂不可预览");
  }

  const cachedDesc = String(existing?.ai_description || "");
  const cachedTranslated = hasChineseChars(cachedDesc) || hasChineseChars(String(existing?.ai_tagline || ""));
  const shouldUseCache = Boolean(
    existing &&
      existing.ai_hydrated_at &&
      !forceRefresh &&
      (cachedTranslated || !userId),
  );

  if (shouldUseCache && existing) {
    const updated = await bumpCacheViewHeat(existing as Record<string, unknown>, actorKey);
    return updated;
  }

  // 未缓存或需要重新翻译的冷仓库：要求已登录黑卡（避免匿名恶意刷爆 AI Token）
  if (!userId) {
    throw new ApiError(401, "登录后即可一键触发 AI 实时解析未收录的 GitHub 仓库", {
      code: "login_required_for_hydrate",
    });
  }

  // 2. 单仓库并发锁，防止同一时刻多次重复抓取与调用 AI
  const locks = inFlightHolder.__heikaGhHydrateLocks!;
  const running = locks.get(repoKey);
  if (running) return running;

  const task = (async (): Promise<GithubHydratedRepo> => {
    try {
      const { headers, usingUserToken } = await resolveGithubAuthHeaders(userId);
      const encOwner = encodeURIComponent(owner);
      const encRepo = encodeURIComponent(repo);

      const [repoRes, relRes, readmeRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${encOwner}/${encRepo}`, { headers, signal: AbortSignal.timeout(9000), cache: "no-store" }),
        fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/releases?per_page=3`, { headers, signal: AbortSignal.timeout(6000), cache: "no-store" }).catch(() => null),
        fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/readme`, { headers, signal: AbortSignal.timeout(6000), cache: "no-store" }).catch(() => null),
      ]);

      if (repoRes.status === 401 && usingUserToken) {
        await markUserGithubTokenRevoked(userId);
        throw new ApiError(401, "你的 GitHub 授权已失效，请重新授权", { code: "github_token_revoked" });
      }
      if (repoRes.status === 404) throw new ApiError(404, "未在 GitHub 找到该公开仓库");
      if (repoRes.status === 403 || repoRes.status === 429) {
        throw new ApiError(429, "GitHub API 暂时限流，请稍后再试");
      }
      if (!repoRes.ok) throw new ApiError(502, `GitHub 仓库读取失败（HTTP ${repoRes.status}）`);

      const meta = (await repoRes.json()) as {
        full_name?: string;
        name?: string;
        description?: string | null;
        html_url?: string;
        homepage?: string | null;
        default_branch?: string;
        topics?: string[];
        pushed_at?: string | null;
        license?: { spdx_id?: string | null } | null;
        owner?: { login?: string; avatar_url?: string | null } | null;
        stargazers_count?: number;
        forks_count?: number;
        open_issues_count?: number;
        language?: string | null;
      };

      const branch = meta.default_branch || "main";
      let versionName = "latest";
      let releaseNotes = "";
      let releaseAssets: { name: string; url: string; sizeBytes: number }[] = [];
      let recentReleases: GithubReleaseEntry[] = [];
      if (relRes && relRes.ok) {
        const rawList = (await relRes.json().catch(() => [])) as Array<{
          tag_name?: string;
          name?: string;
          body?: string;
          published_at?: string | null;
          html_url?: string;
          draft?: boolean;
          assets?: { name?: string; browser_download_url?: string; size?: number }[];
        }>;
        const validRels = Array.isArray(rawList) ? rawList.filter((r) => !r.draft).slice(0, 3) : [];
        recentReleases = validRels.map((r) => {
          const rawTag = String(r.tag_name || r.name || "latest").trim();
          return {
            tag: rawTag,
            versionName: normalizeReleaseVersion(rawTag),
            name: String(r.name || rawTag).trim().slice(0, 120),
            publishedAt: r.published_at ? String(r.published_at) : null,
            body: String(r.body || "").slice(0, 2000),
            htmlUrl: String(r.html_url || `${meta.html_url || `https://github.com/${owner}/${repo}`}/releases`),
          };
        });
        const latestRel = validRels[0];
        if (latestRel) {
          const rawTag = String(latestRel.tag_name || latestRel.name || "latest").trim();
          versionName = normalizeReleaseVersion(rawTag);
          releaseNotes = String(latestRel.body || "").slice(0, 2000);
          releaseAssets = (latestRel.assets || []).slice(0, 8).map((a) => ({
            name: String(a.name || "package"),
            url: String(a.browser_download_url || ""),
            sizeBytes: Number(a.size || 0),
          }));
        }
      }

      const ownerAvatarUrl = meta.owner?.avatar_url
        ? String(meta.owner.avatar_url)
        : `https://avatars.githubusercontent.com/${encOwner}?v=4`;
      const openIssues = Number(meta.open_issues_count || 0);
      inFlightHolder.__heikaGhExtraMeta!.set(repoKey, {
        ts: Date.now(),
        openIssues,
        ownerAvatarUrl,
        recentReleases,
      });

      let readmeText = "";
      if (readmeRes && readmeRes.ok) {
        const rd = (await readmeRes.json()) as { content?: string; encoding?: string };
        if (rd.content && rd.encoding === "base64") {
          readmeText = Buffer.from(rd.content, "base64").toString("utf8");
        }
      }
      const readmeImages = extractReadmeImages(readmeText, owner, repo, branch);

      // 3. 调用站内 DeepSeek 快速生成纯简体中文应用信息（最多 2 次尝试，防偶发英文回退污染缓存）
      const fallbackTitle = String(meta.name || repo);
      const fallbackTagline = String(meta.description || `${fallbackTitle} 开源项目`).slice(0, 80);
      let aiTitle = fallbackTitle;
      let aiTagline = fallbackTagline;
      let aiDescription = String(meta.description || "来自 GitHub 的开源项目。");
      let aiFeatures: string[] = [];
      let aiCategory = "开发工具";
      let aiTranslated = false;

      const userPayload = JSON.stringify({
        repo: meta.full_name || `${owner}/${repo}`,
        description: meta.description || "",
        language: meta.language || "",
        topics: (meta.topics || []).slice(0, 8),
        stars: meta.stargazers_count || 0,
        license: meta.license?.spdx_id || "",
        readmeExcerpt: readmeText.slice(0, 3200),
      });

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const aiRes = await completeAiChat({
            purpose: "apps_repost",
            source: "apps_center",
            jsonObject: true,
            maxTokens: 760,
            temperature: attempt === 0 ? 0.3 : 0.15,
            messages: [
              {
                role: "system",
                content:
                  "你是黑卡应用中心的开源软件中文编辑。请根据给定的 GitHub 仓库信息与 README 摘要，输出严格 JSON 对象，字段包括：title（保留原项目名，可附 2-5 字简体中文定位，如「Obsidian 知识库」或原名）、tagline（纯简体中文一句话卖点，14-34 字，禁止重复英文原句或中英双语拼接）、description（纯简体中文详细介绍，120-240 字，可分两段说明用途、适用场景与亮点，客观准确不夸大，禁止夹杂整段英文简介）、features（4-5 条纯简体中文核心亮点短句数组，每条 10-28 字）、category（从「开发工具、效率办公、AI 工具、影音媒体、系统工具、网络工具、设计创意、学习阅读」中选一项）。严禁编造不存在的功能或性能数字。",
              },
              {
                role: "user",
                content: userPayload,
              },
            ],
          });
          const parsedAi = extractJsonObject(aiRes.output) as {
            title?: string;
            tagline?: string;
            description?: string;
            features?: unknown;
            category?: string;
          } | null;
          if (!parsedAi) continue;
          const nextTitle = parsedAi.title ? String(parsedAi.title).trim().slice(0, 60) : fallbackTitle;
          const nextTagline = parsedAi.tagline ? String(parsedAi.tagline).trim().slice(0, 90) : "";
          const nextDesc = parsedAi.description ? String(parsedAi.description).trim().slice(0, 800) : "";
          const nextFeatures = Array.isArray(parsedAi.features)
            ? parsedAi.features.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 5)
            : [];
          const nextCategory = parsedAi.category ? String(parsedAi.category).trim().slice(0, 24) : "开发工具";
          if (hasChineseChars(nextDesc) || hasChineseChars(nextTagline)) {
            aiTitle = nextTitle;
            if (nextTagline) aiTagline = nextTagline;
            if (nextDesc) aiDescription = nextDesc;
            aiFeatures = nextFeatures;
            aiCategory = nextCategory;
            aiTranslated = true;
            break;
          }
        } catch {
          // 首次失败自动重试一次，二次失败则平滑降级
        }
      }

      // 检查是否已正式上架
      const htmlUrl = String(meta.html_url || `https://github.com/${owner}/${repo}`);
      const { data: publishedApp } = await admin
        .from("apps")
        .select("id,slug")
        .eq("status", "published")
        .is("deleted_at", null)
        .eq("original_url", htmlUrl)
        .maybeSingle();

      const now = new Date().toISOString();
      const spdx = meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION" ? meta.license.spdx_id : null;
      const status = publishedApp ? "promoted" : existing?.status === "todo_promote" ? "todo_promote" : "cached";
      const prevViews = Number(existing?.view_hits || 0);
      const prevUnique = Number(existing?.unique_viewers || 0);
      const prevSearch = Number(existing?.search_hits || 0);
      const nextViewHits = Math.max(1, prevViews + (existing ? 0 : 1));
      const nextUnique = Math.max(1, prevUnique + (existing ? 0 : 1));

      const upsertPayload = {
        repo_key: repoKey,
        repo_full_name: String(meta.full_name || `${owner}/${repo}`),
        owner: String(meta.owner?.login || owner),
        repo_name: String(meta.name || repo),
        html_url: htmlUrl,
        homepage: meta.homepage ? String(meta.homepage) : null,
        description: String(meta.description || ""),
        language: meta.language ? String(meta.language) : null,
        license: spdx,
        stars: Number(meta.stargazers_count || 0),
        forks: Number(meta.forks_count || 0),
        topics: Array.isArray(meta.topics) ? meta.topics.slice(0, 8).map(String) : [],
        pushed_at: meta.pushed_at ? String(meta.pushed_at) : null,
        version_name: versionName,
        release_notes: releaseNotes,
        release_assets: releaseAssets,
        readme_images: readmeImages,
        ai_title: aiTitle,
        ai_tagline: aiTagline,
        ai_description: aiDescription,
        ai_features: aiFeatures,
        ai_category: aiCategory,
        ai_hydrated_at: aiTranslated ? now : null,
        view_hits: nextViewHits,
        unique_viewers: nextUnique,
        heat_score: computeGithubHeatScore({ uniqueViewers: nextUnique, viewHits: nextViewHits, searchHits: prevSearch }),
        status,
        promoted_app_id: publishedApp?.id || null,
        promoted_slug: publishedApp?.slug || null,
        last_accessed_at: now,
        updated_at: now,
      };

      const { data: savedRow, error: saveErr } = await admin
        .from("github_repo_cache")
        .upsert(upsertPayload, { onConflict: "repo_key" })
        .select("*")
        .single();
      if (saveErr || !savedRow) {
        throw new ApiError(500, "缓存仓库解析结果失败");
      }

      await admin
        .from("github_repo_access_logs")
        .upsert({ repo_key: repoKey, actor_key: actorKey, action: "view" }, { onConflict: "repo_key,actor_key,action" });

      return rowToHydratedRepo(savedRow as Record<string, unknown>, false);
    } finally {
      locks.delete(repoKey);
    }
  })();

  locks.set(repoKey, task);
  return task;
}

async function bumpCacheViewHeat(row: Record<string, unknown>, actorKey: string): Promise<GithubHydratedRepo> {
  const admin = adminClient();
  const repoKey = String(row.repo_key);
  const now = new Date().toISOString();

  const { error: logErr } = await admin
    .from("github_repo_access_logs")
    .insert({ repo_key: repoKey, actor_key: actorKey, action: "view" });
  const isNewViewer = !logErr;

  const nextViewHits = Number(row.view_hits || 0) + 1;
  const nextUniqueViewers = Number(row.unique_viewers || 0) + (isNewViewer ? 1 : 0);
  const nextSearchHits = Number(row.search_hits || 0);
  const nextHeat = computeGithubHeatScore({
    uniqueViewers: nextUniqueViewers,
    viewHits: nextViewHits,
    searchHits: nextSearchHits,
  });

  let nextStatus = String(row.status || "cached");
  if (nextStatus === "cached") {
    const cfg = await getGithubPoolConfig();
    if (nextUniqueViewers >= cfg.todoUniqueViewersThreshold || nextHeat >= cfg.todoHeatScoreThreshold) {
      nextStatus = "todo_promote";
    }
  }

  const { data: updated } = await admin
    .from("github_repo_cache")
    .update({
      view_hits: nextViewHits,
      unique_viewers: nextUniqueViewers,
      heat_score: nextHeat,
      status: nextStatus,
      last_accessed_at: now,
      updated_at: now,
    })
    .eq("repo_key", repoKey)
    .select("*")
    .maybeSingle();

  return rowToHydratedRepo((updated || { ...row, view_hits: nextViewHits, unique_viewers: nextUniqueViewers, heat_score: nextHeat, status: nextStatus }) as Record<string, unknown>, true);
}

function rowToHydratedRepo(row: Record<string, unknown>, fromCache: boolean): GithubHydratedRepo {
  const repoKey = String(row.repo_key || "");
  const owner = String(row.owner || "");
  const htmlUrl = String(row.html_url || "");
  const versionName = normalizeReleaseVersion(String(row.version_name || "latest"));
  const releaseNotes = String(row.release_notes || "");
  const extra = inFlightHolder.__heikaGhExtraMeta?.get(repoKey);
  const recentReleases: GithubReleaseEntry[] =
    extra && extra.recentReleases.length > 0
      ? extra.recentReleases
      : releaseNotes || versionName !== "latest"
        ? [
            {
              tag: `v${versionName}`,
              versionName,
              name: `${String(row.repo_name || "")} v${versionName}`.trim(),
              publishedAt: row.pushed_at ? String(row.pushed_at) : null,
              body: releaseNotes,
              htmlUrl: htmlUrl ? `${htmlUrl}/releases` : "",
            },
          ]
        : [];
  const aiDesc = String(row.ai_description || row.description || "");
  const aiTagline = String(row.ai_tagline || row.description || "");

  return {
    repoKey,
    fullName: String(row.repo_full_name || ""),
    owner,
    ownerAvatarUrl: extra?.ownerAvatarUrl || (owner ? `https://avatars.githubusercontent.com/${encodeURIComponent(owner)}?v=4` : null),
    repoName: String(row.repo_name || ""),
    htmlUrl,
    homepage: row.homepage ? String(row.homepage) : null,
    description: String(row.description || ""),
    language: row.language ? String(row.language) : null,
    license: row.license ? String(row.license) : null,
    stars: Number(row.stars || 0),
    forks: Number(row.forks || 0),
    openIssues: extra?.openIssues ?? 0,
    topics: Array.isArray(row.topics) ? row.topics.map(String) : [],
    pushedAt: row.pushed_at ? String(row.pushed_at) : null,
    versionName,
    releaseNotes,
    releaseAssets: Array.isArray(row.release_assets)
      ? (row.release_assets as { name: string; url: string; sizeBytes: number }[])
      : [],
    recentReleases,
    readmeImages: Array.isArray(row.readme_images) ? row.readme_images.map(String) : [],
    aiTitle: String(row.ai_title || row.repo_name || ""),
    aiTagline,
    aiDescription: aiDesc,
    aiFeatures: Array.isArray(row.ai_features) ? row.ai_features.map(String) : [],
    aiCategory: String(row.ai_category || "开发工具"),
    aiHydratedAt: row.ai_hydrated_at ? String(row.ai_hydrated_at) : null,
    aiTranslated: Boolean(row.ai_hydrated_at) && (hasChineseChars(aiDesc) || hasChineseChars(aiTagline)),
    status: (row.status as GithubHydratedRepo["status"]) || "cached",
    promotedSlug: row.promoted_slug ? String(row.promoted_slug) : null,
    searchHits: Number(row.search_hits || 0),
    viewHits: Number(row.view_hits || 0),
    uniqueViewers: Number(row.unique_viewers || 0),
    heatScore: Number(row.heat_score || 0),
    fromCache,
  };
}

/** 当管理员审核通过某款 GitHub 来源应用时，自动将热度缓存池中对应仓库标记为已转正 */
export async function syncPromotedGithubCacheByApp(appId: string): Promise<void> {
  if (!appId) return;
  try {
    const admin = adminClient();
    const { data: appRow } = await admin
      .from("apps")
      .select("id,slug,original_url")
      .eq("id", appId)
      .maybeSingle();
    if (!appRow?.original_url) return;
    const parsed = parseRepoInput({ repo: String(appRow.original_url) });
    if (!parsed) return;
    await admin
      .from("github_repo_cache")
      .update({
        status: "promoted",
        promoted_app_id: appRow.id,
        promoted_slug: appRow.slug,
        updated_at: new Date().toISOString(),
      })
      .eq("repo_key", parsed.repoKey);
  } catch {
    /* non-blocking */
  }
}

/** 清理超过 30 天未访问且未进入待办/正式上架的冷缓存 */
export async function cleanupExpiredGithubRepoCache(overrideDays?: number): Promise<{
  deletedCount: number;
  cutoffIso: string;
  ttlDays: number;
}> {
  const cfg = await getGithubPoolConfig();
  const ttlDays = Math.max(1, Math.min(180, overrideDays ?? cfg.cacheTtlDays));
  const cutoffIso = new Date(Date.now() - ttlDays * 24 * 3600_000).toISOString();
  const admin = adminClient();

  const { data: staleRows, error: queryErr } = await admin
    .from("github_repo_cache")
    .select("repo_key")
    .eq("status", "cached")
    .lt("last_accessed_at", cutoffIso)
    .limit(500);
  if (queryErr) throw new ApiError(500, "查询过期 GitHub 缓存失败");

  const keys = (staleRows || []).map((r) => String(r.repo_key)).filter(Boolean);
  if (!keys.length) {
    return { deletedCount: 0, cutoffIso, ttlDays };
  }

  const { error: delErr } = await admin
    .from("github_repo_cache")
    .delete()
    .in("repo_key", keys)
    .eq("status", "cached");
  if (delErr) throw new ApiError(500, "清理过期 GitHub 缓存失败");

  return { deletedCount: keys.length, cutoffIso, ttlDays };
}
