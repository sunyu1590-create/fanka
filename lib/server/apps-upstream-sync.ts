import type { SupabaseClient } from "@supabase/supabase-js";
import { parseGithubRepoUrl } from "@/lib/server/apps-repost-ai";
import { invalidateCachePrefix } from "@/lib/server/ttl-cache";

const SAFE_GH_PART_RE = /^[A-Za-z0-9_.-]+$/;

export type UpstreamCheckMode = "release" | "tag" | "commit";

export type UpstreamAsset = {
  name: string;
  url: string;
  sizeBytes: number;
};

export type UpstreamReleaseFetchResult = {
  repo: string;
  versionName: string;
  changelog: string;
  htmlUrl: string;
  releasedAt: string | null;
  checkMode: UpstreamCheckMode;
  assets: UpstreamAsset[];
};

export type UpstreamSyncResult =
  | {
      ok: true;
      appId: string;
      slug: string;
      repo: string;
      versionName: string;
      previousVersion: string | null;
      updated: boolean;
      checkMode: UpstreamCheckMode;
      changelog: string;
      htmlUrl: string;
      releasedAt: string | null;
      assets: UpstreamAsset[];
    }
  | {
      ok: false;
      appId: string;
      slug: string;
      error: string;
    };

export function isSafeGithubSlugPart(part: string): boolean {
  return Boolean(part && part !== "." && part !== ".." && SAFE_GH_PART_RE.test(part));
}

export function normalizeUpstreamVersion(v: string | null | undefined): string {
  return String(v || "").trim().replace(/^v/i, "");
}

function extractSemverTuple(raw: string | null | undefined): number[] | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  const tail = s.includes("==")
    ? s.slice(s.lastIndexOf("==") + 2)
    : s.includes("@")
      ? s.slice(s.lastIndexOf("@") + 1)
      : s;
  const match = tail.match(/(?:^|[^0-9])v?(\d+(?:\.\d+){1,3})(?=$|[^0-9])/i);
  if (!match) return null;
  const nums = match[1].split(".").map((n) => Number.parseInt(n, 10));
  return nums.every((n) => Number.isFinite(n)) ? nums : null;
}

function compareTuples(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

export function isNewerUpstreamVersion(
  currentRaw: string | null | undefined,
  latestRaw: string | null | undefined,
  checkMode: UpstreamCheckMode,
): boolean {
  const cur = normalizeUpstreamVersion(currentRaw);
  const lat = normalizeUpstreamVersion(latestRaw);
  if (!lat) return false;
  if (!cur) return true;
  if (cur.toLowerCase() === lat.toLowerCase()) return false;

  if (checkMode === "commit") {
    const curRoll = cur.match(/rolling-(\d{4}\.\d{2}\.\d{2})/);
    const latRoll = lat.match(/rolling-(\d{4}\.\d{2}\.\d{2})/);
    if (curRoll && latRoll) return latRoll[1] > curRoll[1];
    return true;
  }

  const curTuple = extractSemverTuple(cur);
  const latTuple = extractSemverTuple(lat);
  if (curTuple && latTuple) {
    return compareTuples(latTuple, curTuple) > 0;
  }
  return cur.toLowerCase() !== lat.toLowerCase();
}

function buildGithubHeaders(userAgent: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": userAgent,
  };
  const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (ghToken) headers.Authorization = `Bearer ${ghToken}`;
  return headers;
}

/**
 * 统一拉取 GitHub 上游最新版本：
 * 1. 优先读取 releases/latest；
 * 2. 若无正式 Release（404），依次回退到最新 Tag 与最新 Commit（rolling-YYYY.MM.DD）。
 */
export async function fetchGithubUpstreamRelease(
  repoUrl: string,
  userAgent = "HEIKA-Apps-Sync/1.0",
): Promise<UpstreamReleaseFetchResult> {
  const parsed = parseGithubRepoUrl(String(repoUrl || ""));
  if (!parsed || !isSafeGithubSlugPart(parsed.owner) || !isSafeGithubSlugPart(parsed.repo)) {
    throw new Error("请输入有效的 GitHub 仓库地址（如 https://github.com/owner/repo）");
  }
  const repoSlug = `${parsed.owner}/${parsed.repo}`;
  const encSlug = `${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;
  const headers = buildGithubHeaders(userAgent);

  const res = await fetch(`https://api.github.com/repos/${encSlug}/releases/latest`, {
    headers,
    signal: AbortSignal.timeout(6500),
    cache: "no-store",
  });

  if (res.ok) {
    const rel = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: { name?: string; browser_download_url?: string; size?: number }[];
    };
    const versionName = normalizeUpstreamVersion(rel.tag_name || rel.name || "");
    if (!versionName) {
      throw new Error("未获取到上游 Release 版本号");
    }
    return {
      repo: repoSlug,
      versionName,
      changelog: String(rel.body || "").trim().slice(0, 1800) || `同步自 GitHub 上游发布 ${versionName}`,
      htmlUrl: rel.html_url || `https://github.com/${encSlug}/releases`,
      releasedAt: rel.published_at || null,
      checkMode: "release",
      assets: (rel.assets || []).slice(0, 8).map((a) => ({
        name: String(a.name || "package"),
        url: String(a.browser_download_url || ""),
        sizeBytes: Number(a.size || 0),
      })),
    };
  }

  if (res.status === 404) {
    const tagRes = await fetch(`https://api.github.com/repos/${encSlug}/tags?per_page=1`, {
      headers,
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
    }).catch(() => null);
    if (tagRes && tagRes.ok) {
      const tags = (await tagRes.json()) as { name?: string }[];
      const tagVer = normalizeUpstreamVersion(tags?.[0]?.name || "");
      if (tagVer) {
        return {
          repo: repoSlug,
          versionName: tagVer,
          changelog: `同步自 GitHub 标签 ${tagVer}`,
          htmlUrl: `https://github.com/${encSlug}/tags`,
          releasedAt: null,
          checkMode: "tag",
          assets: [],
        };
      }
    }

    const commitRes = await fetch(`https://api.github.com/repos/${encSlug}/commits?per_page=1`, {
      headers,
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
    }).catch(() => null);
    if (commitRes && commitRes.ok) {
      const commits = (await commitRes.json()) as {
        html_url?: string;
        commit?: { message?: string; committer?: { date?: string } };
      }[];
      const latestCommit = commits?.[0];
      const commitDate = latestCommit?.commit?.committer?.date?.slice(0, 10) || "";
      if (commitDate) {
        const versionName = `rolling-${commitDate.replace(/-/g, ".")}`;
        const msg = String(latestCommit?.commit?.message || "").split("\n")[0].trim().slice(0, 200);
        return {
          repo: repoSlug,
          versionName,
          changelog: msg ? `滚动更新：${msg}` : `同步自 GitHub 滚动提交 ${commitDate}`,
          htmlUrl: latestCommit?.html_url || `https://github.com/${encSlug}/commits`,
          releasedAt: latestCommit?.commit?.committer?.date || null,
          checkMode: "commit",
          assets: [],
        };
      }
    }
    throw new Error("该仓库暂无可用 Release、Tag 或提交记录");
  }

  throw new Error(`GitHub Release 读取失败（HTTP ${res.status}）`);
}

/**
 * 统一执行「查询上游新版 -> 写入 app_versions 并切换 is_latest -> 记录审计 -> 清缓存」。
 * 供开发者工作台（网页/APP）与管理后台共用，确保三端行为与版本号规则 100% 一致。
 */
export async function syncAppUpstreamVersion(
  admin: SupabaseClient,
  opts: {
    appId: string;
    slug: string;
    repoUrl: string;
    actorId: string;
    auditReasonPrefix?: string;
    forceOverwriteChangelog?: boolean;
    invalidateCache?: boolean;
  },
): Promise<UpstreamSyncResult> {
  const {
    appId,
    slug,
    repoUrl,
    actorId,
    auditReasonPrefix = "同步上游版本",
    forceOverwriteChangelog = true,
    invalidateCache = true,
  } = opts;

  let fetched: UpstreamReleaseFetchResult;
  try {
    fetched = await fetchGithubUpstreamRelease(repoUrl);
  } catch (err) {
    return {
      ok: false,
      appId,
      slug,
      error: err instanceof Error ? err.message : "同步失败",
    };
  }

  const { data: currentRows } = await admin
    .from("app_versions")
    .select("id,version_name,is_latest,created_at")
    .eq("app_id", appId)
    .order("created_at", { ascending: false })
    .limit(20);

  const latestRow =
    (currentRows || []).find((v) => Boolean(v.is_latest)) ||
    (currentRows || [])[0] ||
    null;
  const previousVersion = latestRow?.version_name ? normalizeUpstreamVersion(String(latestRow.version_name)) : null;

  const existingSame = (currentRows || []).find(
    (v) => normalizeUpstreamVersion(String(v.version_name || "")).toLowerCase() === fetched.versionName.toLowerCase(),
  );

  // 如果当前已是最新版本且版本记录已经标记为 latest，则仅按需刷新更新日志，避免重复写入与误报「已更新」
  if (
    previousVersion &&
    previousVersion.toLowerCase() === fetched.versionName.toLowerCase() &&
    latestRow &&
    Boolean(latestRow.is_latest)
  ) {
    if (forceOverwriteChangelog && fetched.changelog) {
      await admin.from("app_versions").update({ changelog: fetched.changelog }).eq("id", latestRow.id);
    }
    return {
      ok: true,
      appId,
      slug,
      repo: fetched.repo,
      versionName: fetched.versionName,
      previousVersion,
      updated: false,
      checkMode: fetched.checkMode,
      changelog: fetched.changelog,
      htmlUrl: fetched.htmlUrl,
      releasedAt: fetched.releasedAt,
      assets: fetched.assets,
    };
  }

  await admin.from("app_versions").update({ is_latest: false }).eq("app_id", appId).eq("is_latest", true);
  if (existingSame?.id) {
    await admin
      .from("app_versions")
      .update({ changelog: fetched.changelog, is_latest: true })
      .eq("id", existingSame.id);
  } else {
    const { error: insertErr } = await admin.from("app_versions").insert({
      app_id: appId,
      version_name: fetched.versionName,
      changelog: fetched.changelog,
      is_latest: true,
    });
    if (insertErr) {
      return {
        ok: false,
        appId,
        slug,
        error: insertErr.message || "写入新版本记录失败",
      };
    }
  }

  await admin.from("apps").update({ updated_at: new Date().toISOString() }).eq("id", appId);
  await admin.from("app_audit_events").insert({
    actor_id: actorId,
    target_type: "app",
    target_id: appId,
    action: "upstream_release_synced",
    reason: `${auditReasonPrefix} ${fetched.versionName} (${fetched.repo})`,
  });

  if (invalidateCache) {
    invalidateCachePrefix("apps:");
  }

  return {
    ok: true,
    appId,
    slug,
    repo: fetched.repo,
    versionName: fetched.versionName,
    previousVersion,
    updated: true,
    checkMode: fetched.checkMode,
    changelog: fetched.changelog,
    htmlUrl: fetched.htmlUrl,
    releasedAt: fetched.releasedAt,
    assets: fetched.assets,
  };
}
