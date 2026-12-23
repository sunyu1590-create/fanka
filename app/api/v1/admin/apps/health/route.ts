import { NextRequest } from "next/server";
import dns from "node:dns/promises";
import net from "node:net";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { parseGithubRepoUrl } from "@/lib/server/apps-repost-ai";
import { invalidateCachePrefix } from "@/lib/server/ttl-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isPrivateIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;
  if (normalized.startsWith("::ffff:")) return isPrivateIp(normalized.slice(7));
  const family = net.isIP(normalized);
  if (family === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (normalized.startsWith("fe80") || normalized.startsWith("ff")) return true;
    return false;
  }
  return true;
}

async function isSafePublicUrl(rawUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) {
      return false;
    }
    if (net.isIP(host)) return !isPrivateIp(host);
    const records = await dns.lookup(host, { all: true });
    return records.length > 0 && records.every((r) => !isPrivateIp(r.address));
  } catch {
    return false;
  }
}

type ReleaseCheckRow = {
  appId: string;
  slug: string;
  name: string;
  repo: string;
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  htmlUrl: string;
  releasedAt: string | null;
  checkMode?: "release" | "tag" | "commit";
  status: "update" | "up_to_date" | "no_release" | "error";
  error?: string;
};

type LinkHealthRow = {
  channelId: string;
  appId: string;
  appName: string;
  label: string;
  channelType: string;
  url: string;
  status: "ok" | "redirect" | "restricted" | "broken" | "timeout";
  httpStatus: number | null;
  latencyMs: number;
};

function normalizeVer(v: string | null | undefined) {
  return String(v || "").trim().replace(/^v/i, "");
}

function extractSemverTuple(raw: string | null | undefined): number[] | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  // 剥离如 langchain-core==1.9.6、desktop_v2.0.21、@scope/pkg@1.2.3、release-1.2.3 等前缀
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

function isNewerUpstreamVersion(
  currentRaw: string | null | undefined,
  latestRaw: string | null | undefined,
  checkMode: "release" | "tag" | "commit",
): boolean {
  const cur = normalizeVer(currentRaw);
  const lat = normalizeVer(latestRaw);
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
    const cmp = compareTuples(latTuple, curTuple);
    // 上游严格大于当前版本才算有新版（如 0.1.18-nightly vs 0.1.17 不会误报；1.9.6 vs langchain-core==1.9.6 不会误报）
    return cmp > 0;
  }
  return cur.toLowerCase() !== lat.toLowerCase();
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "content.read");
    const body = await jsonBody(req);
    const action = String(body.action || "").trim();
    const admin = adminClient();

    if (action === "check_upstream_releases") {
      const [{ data: apps }, { data: ghChannels }] = await Promise.all([
        admin
          .from("apps")
          .select("id,slug,source_type,original_url,original_author,public_revision_id")
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
          .limit(60),
        admin
          .from("app_channels")
          .select("app_id,channel_type,url")
          .or("channel_type.eq.github,url.ilike.%github.com%")
          .limit(120),
      ]);

      const channelRepoByApp = new Map<string, { url: string; parsed: { owner: string; repo: string } }>();
      for (const ch of ghChannels || []) {
        if (!ch.app_id || !ch.url || channelRepoByApp.has(ch.app_id)) continue;
        const parsed = parseGithubRepoUrl(String(ch.url));
        if (parsed) {
          channelRepoByApp.set(String(ch.app_id), { url: `https://github.com/${parsed.owner}/${parsed.repo}`, parsed });
        }
      }

      const ghApps: {
        app: NonNullable<typeof apps>[number];
        parsed: { owner: string; repo: string };
        canonicalUrl: string;
        needsBackfill: boolean;
      }[] = [];

      for (const a of apps || []) {
        const fromOrig = parseGithubRepoUrl(String(a.original_url || ""));
        if (fromOrig) {
          ghApps.push({
            app: a,
            parsed: fromOrig,
            canonicalUrl: `https://github.com/${fromOrig.owner}/${fromOrig.repo}`,
            needsBackfill: false,
          });
          continue;
        }
        const fromCh = channelRepoByApp.get(String(a.id));
        if (fromCh) {
          ghApps.push({
            app: a,
            parsed: fromCh.parsed,
            canonicalUrl: fromCh.url,
            needsBackfill: true,
          });
        }
      }

      if (!ghApps.length) return { checked: 0, updates: 0, backfilled: 0, items: [] as ReleaseCheckRow[] };

      // 自动回填缺失的 original_url，保证后续巡检与来源元数据一致
      const toBackfill = ghApps.filter((x) => x.needsBackfill);
      let backfilled = 0;
      if (toBackfill.length) {
        await Promise.all(
          toBackfill.map(async ({ app, parsed, canonicalUrl }) => {
            const { error } = await admin
              .from("apps")
              .update({
                original_url: canonicalUrl,
                ...(app.original_author ? {} : { original_author: parsed.owner }),
              })
              .eq("id", app.id);
            if (!error) backfilled += 1;
          }),
        );
      }

      const appIds = ghApps.map((x) => x.app.id);
      const [{ data: versions }, { data: revisions }] = await Promise.all([
        admin.from("app_versions").select("app_id,version_name,is_latest,created_at").in("app_id", appIds).order("created_at", { ascending: false }),
        admin.from("app_revisions").select("app_id,name").in("app_id", appIds).order("revision_number", { ascending: false }),
      ]);

      const versionMap = new Map<string, string>();
      for (const v of versions || []) {
        if (v.is_latest || !versionMap.has(v.app_id)) {
          versionMap.set(v.app_id, String(v.version_name || ""));
        }
      }
      const nameMap = new Map<string, string>();
      for (const r of revisions || []) {
        if (!nameMap.has(r.app_id) && r.name) nameMap.set(r.app_id, String(r.name));
      }

      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "HEIKA-Apps-Monitor/1.0",
      };
      const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
      if (ghToken) headers.Authorization = `Bearer ${ghToken}`;

      const items = await mapWithConcurrency(ghApps, 5, async ({ app, parsed }): Promise<ReleaseCheckRow> => {
        const repoSlug = `${parsed.owner}/${parsed.repo}`;
        const currentVer = normalizeVer(versionMap.get(app.id) || "");
        const fallbackUrl = `https://github.com/${repoSlug}/releases`;
        const repoUrl = `https://github.com/${repoSlug}`;
        const name = nameMap.get(app.id) || app.slug;
        try {
          const res = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
            headers,
            signal: AbortSignal.timeout(5500),
            cache: "no-store",
          });
          if (res.status === 404) {
            // 无正式 Release 时依次回退检查最新 Tag 与最新 Commit 日期（适配滚动更新仓库）
            const tagRes = await fetch(`https://api.github.com/repos/${repoSlug}/tags?per_page=1`, {
              headers,
              signal: AbortSignal.timeout(4500),
              cache: "no-store",
            }).catch(() => null);
            if (tagRes && tagRes.ok) {
              const tags = (await tagRes.json()) as { name?: string }[];
              const tagVer = normalizeVer(tags?.[0]?.name || "");
              if (tagVer) {
                const hasUpdate = isNewerUpstreamVersion(currentVer, tagVer, "tag");
                return {
                  appId: app.id,
                  slug: app.slug,
                  name,
                  repo: repoSlug,
                  currentVersion: currentVer || "—",
                  latestVersion: tagVer,
                  hasUpdate,
                  htmlUrl: `https://github.com/${repoSlug}/tags`,
                  releasedAt: null,
                  checkMode: "tag",
                  status: hasUpdate ? "update" : "up_to_date",
                };
              }
            }
            const commitRes = await fetch(`https://api.github.com/repos/${repoSlug}/commits?per_page=1`, {
              headers,
              signal: AbortSignal.timeout(4500),
              cache: "no-store",
            }).catch(() => null);
            if (commitRes && commitRes.ok) {
              const commits = (await commitRes.json()) as { sha?: string; html_url?: string; commit?: { committer?: { date?: string } } }[];
              const latestCommit = commits?.[0];
              const commitDate = latestCommit?.commit?.committer?.date?.slice(0, 10) || "";
              if (commitDate) {
                const rollingVer = `rolling-${commitDate.replace(/-/g, ".")}`;
                const hasUpdate = isNewerUpstreamVersion(currentVer, rollingVer, "commit");
                return {
                  appId: app.id,
                  slug: app.slug,
                  name,
                  repo: repoSlug,
                  currentVersion: currentVer || "—",
                  latestVersion: rollingVer,
                  hasUpdate,
                  htmlUrl: latestCommit?.html_url || repoUrl,
                  releasedAt: latestCommit?.commit?.committer?.date || null,
                  checkMode: "commit",
                  status: hasUpdate ? "update" : "up_to_date",
                };
              }
            }
            return { appId: app.id, slug: app.slug, name, repo: repoSlug, currentVersion: currentVer || "—", latestVersion: null, hasUpdate: false, htmlUrl: fallbackUrl, releasedAt: null, status: "no_release" };
          }
          if (!res.ok) {
            return { appId: app.id, slug: app.slug, name, repo: repoSlug, currentVersion: currentVer || "—", latestVersion: null, hasUpdate: false, htmlUrl: fallbackUrl, releasedAt: null, status: "error", error: `HTTP ${res.status}` };
          }
          const rel = (await res.json()) as { tag_name?: string; name?: string; html_url?: string; published_at?: string };
          const latestVer = normalizeVer(rel.tag_name || rel.name || "");
          const hasUpdate = isNewerUpstreamVersion(currentVer, latestVer, "release");
          return {
            appId: app.id,
            slug: app.slug,
            name,
            repo: repoSlug,
            currentVersion: currentVer || "—",
            latestVersion: latestVer || null,
            hasUpdate,
            htmlUrl: rel.html_url || fallbackUrl,
            releasedAt: rel.published_at || null,
            checkMode: "release",
            status: hasUpdate ? "update" : "up_to_date",
          };
        } catch (err) {
          return {
            appId: app.id,
            slug: app.slug,
            name,
            repo: repoSlug,
            currentVersion: currentVer || "—",
            latestVersion: null,
            hasUpdate: false,
            htmlUrl: fallbackUrl,
            releasedAt: null,
            status: "error",
            error: err instanceof Error ? err.message : "网络超时",
          };
        }
      });

      const sorted = items.sort((a, b) => Number(b.hasUpdate) - Number(a.hasUpdate));
      return {
        checked: sorted.length,
        updates: sorted.filter((i) => i.hasUpdate).length,
        backfilled,
        items: sorted,
      };
    }

    if (action === "sync_upstream_release") {
      const { user } = await requirePermission(req, "content.manage");
      const rawIds = Array.isArray(body.appIds)
        ? body.appIds.map((x) => String(x || "").trim()).filter(Boolean)
        : body.appId
          ? [String(body.appId).trim()]
          : [];
      const targetIds = Array.from(new Set(rawIds)).slice(0, 30);
      if (!targetIds.length) throw new ApiError(400, "缺少要同步的应用 ID");

      const [{ data: apps }, { data: ghChannels }] = await Promise.all([
        admin
          .from("apps")
          .select("id,slug,original_url")
          .in("id", targetIds)
          .is("deleted_at", null),
        admin
          .from("app_channels")
          .select("id,app_id,channel_type,url")
          .in("app_id", targetIds)
          .or("channel_type.eq.github,url.ilike.%github.com%"),
      ]);

      const channelRepoByApp = new Map<string, { channelId: string; url: string; parsed: { owner: string; repo: string } }>();
      for (const ch of ghChannels || []) {
        if (!ch.app_id || !ch.url || channelRepoByApp.has(String(ch.app_id))) continue;
        const parsed = parseGithubRepoUrl(String(ch.url));
        if (parsed) {
          channelRepoByApp.set(String(ch.app_id), { channelId: String(ch.id), url: String(ch.url), parsed });
        }
      }

      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "HEIKA-Apps-Monitor/1.0",
      };
      const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
      if (ghToken) headers.Authorization = `Bearer ${ghToken}`;

      const results = await mapWithConcurrency(apps || [], 4, async (app) => {
        const parsed = parseGithubRepoUrl(String(app.original_url || "")) || channelRepoByApp.get(String(app.id))?.parsed;
        if (!parsed) return { appId: String(app.id), slug: String(app.slug), ok: false, error: "未绑定 GitHub 仓库" };
        const repoSlug = `${parsed.owner}/${parsed.repo}`;
        let versionName = "";
        let changelog = "";
        let releaseUrl = `https://github.com/${repoSlug}/releases`;
        try {
          const res = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
            headers,
            signal: AbortSignal.timeout(6000),
            cache: "no-store",
          });
          if (res.ok) {
            const rel = (await res.json()) as { tag_name?: string; name?: string; body?: string; html_url?: string };
            versionName = normalizeVer(rel.tag_name || rel.name || "");
            changelog = String(rel.body || "").trim().slice(0, 1800) || `同步自 GitHub 上游发布 ${versionName}`;
            if (rel.html_url) releaseUrl = rel.html_url;
          } else if (res.status === 404) {
            const tagRes = await fetch(`https://api.github.com/repos/${repoSlug}/tags?per_page=1`, {
              headers,
              signal: AbortSignal.timeout(4500),
              cache: "no-store",
            }).catch(() => null);
            if (tagRes && tagRes.ok) {
              const tags = (await tagRes.json()) as { name?: string }[];
              versionName = normalizeVer(tags?.[0]?.name || "");
              changelog = `同步自 GitHub 标签 ${versionName}`;
              releaseUrl = `https://github.com/${repoSlug}/tags`;
            }
            if (!versionName) {
              const commitRes = await fetch(`https://api.github.com/repos/${repoSlug}/commits?per_page=1`, {
                headers,
                signal: AbortSignal.timeout(4500),
                cache: "no-store",
              }).catch(() => null);
              if (commitRes && commitRes.ok) {
                const commits = (await commitRes.json()) as { html_url?: string; commit?: { message?: string; committer?: { date?: string } } }[];
                const latestCommit = commits?.[0];
                const commitDate = latestCommit?.commit?.committer?.date?.slice(0, 10) || "";
                if (commitDate) {
                  versionName = `rolling-${commitDate.replace(/-/g, ".")}`;
                  const msg = String(latestCommit?.commit?.message || "").split("\n")[0].trim().slice(0, 200);
                  changelog = msg ? `滚动更新：${msg}` : `同步自 GitHub 滚动提交 ${commitDate}`;
                  if (latestCommit?.html_url) releaseUrl = latestCommit.html_url;
                }
              }
            }
          } else {
            return { appId: String(app.id), slug: String(app.slug), ok: false, error: `GitHub HTTP ${res.status}` };
          }
          if (!versionName) return { appId: String(app.id), slug: String(app.slug), ok: false, error: "未获取到上游版本" };

          const { data: exVer } = await admin
            .from("app_versions")
            .select("id")
            .eq("app_id", app.id)
            .eq("version_name", versionName)
            .maybeSingle();

          await admin.from("app_versions").update({ is_latest: false }).eq("app_id", app.id).eq("is_latest", true);
          if (exVer?.id) {
            await admin.from("app_versions").update({ changelog, is_latest: true }).eq("id", exVer.id);
          } else {
            await admin.from("app_versions").insert({
              app_id: app.id,
              version_name: versionName,
              changelog,
              is_latest: true,
            });
          }

          await admin.from("apps").update({ updated_at: new Date().toISOString() }).eq("id", app.id);
          await admin.from("app_audit_events").insert({
            actor_id: user.id,
            target_type: "app",
            target_id: app.id,
            action: "upstream_release_synced",
            reason: `同步上游版本 ${versionName} (${repoSlug})`,
          });

          return { appId: String(app.id), slug: String(app.slug), ok: true, versionName, htmlUrl: releaseUrl };
        } catch (err) {
          return { appId: String(app.id), slug: String(app.slug), ok: false, error: err instanceof Error ? err.message : "同步失败" };
        }
      });

      const synced = results.filter((r) => r.ok).length;
      if (synced > 0) invalidateCachePrefix("apps:");
      return { synced, total: results.length, results };
    }

    if (action === "check_channel_health") {
      const { data: channels } = await admin
        .from("app_channels")
        .select("id,app_id,channel_type,label,url")
        .not("url", "is", null)
        .limit(50);

      const list = (channels || []).filter((c) => /^https?:\/\//i.test(String(c.url || "")));
      if (!list.length) return { checked: 0, broken: 0, items: [] as LinkHealthRow[] };

      const appIds = Array.from(new Set(list.map((c) => c.app_id)));
      const { data: revisions } = await admin
        .from("app_revisions")
        .select("app_id,name")
        .in("app_id", appIds)
        .order("revision_number", { ascending: false });
      const nameMap = new Map<string, string>();
      for (const r of revisions || []) {
        if (!nameMap.has(r.app_id) && r.name) nameMap.set(r.app_id, String(r.name));
      }

      const items = await mapWithConcurrency(list, 6, async (ch): Promise<LinkHealthRow> => {
        const started = Date.now();
        const url = String(ch.url);
        const appName = nameMap.get(ch.app_id) || "未命名应用";
        try {
          if (!(await isSafePublicUrl(url))) {
            return {
              channelId: ch.id,
              appId: ch.app_id,
              appName,
              label: String(ch.label || ch.channel_type),
              channelType: String(ch.channel_type),
              url,
              status: "broken",
              httpStatus: null,
              latencyMs: Date.now() - started,
            };
          }
          let res = await fetch(url, {
            method: "HEAD",
            redirect: "manual",
            headers: { "User-Agent": "HEIKA-Apps-LinkCheck/1.0" },
            signal: AbortSignal.timeout(5000),
          });
          if (res.status === 405 || res.status === 403 || res.status === 501) {
            res = await fetch(url, {
              method: "GET",
              redirect: "manual",
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                Range: "bytes=0-0",
              },
              signal: AbortSignal.timeout(5000),
            });
          }
          const latencyMs = Date.now() - started;
          const status: LinkHealthRow["status"] =
            res.status >= 200 && res.status < 300
              ? "ok"
              : res.status >= 300 && res.status < 400
                ? "redirect"
                : res.status === 403 || res.status === 429
                  ? "restricted"
                  : "broken";
          return {
            channelId: ch.id,
            appId: ch.app_id,
            appName,
            label: String(ch.label || ch.channel_type),
            channelType: String(ch.channel_type),
            url,
            status,
            httpStatus: res.status,
            latencyMs,
          };
        } catch {
          return {
            channelId: ch.id,
            appId: ch.app_id,
            appName,
            label: String(ch.label || ch.channel_type),
            channelType: String(ch.channel_type),
            url,
            status: "timeout",
            httpStatus: null,
            latencyMs: Date.now() - started,
          };
        }
      });

      const order = { broken: 0, timeout: 1, restricted: 2, redirect: 3, ok: 4 };
      items.sort((a, b) => order[a.status] - order[b.status]);
      return {
        checked: items.length,
        broken: items.filter((i) => i.status === "broken" || i.status === "timeout").length,
        restricted: items.filter((i) => i.status === "restricted").length,
        items,
      };
    }

    throw new ApiError(400, "未知的巡检操作");
  });
}
