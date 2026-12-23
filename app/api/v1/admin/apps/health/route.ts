import { NextRequest } from "next/server";
import dns from "node:dns/promises";
import net from "node:net";
import { ApiError, jsonBody, respond } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { parseGithubRepoUrl } from "@/lib/server/apps-repost-ai";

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
  status: "ok" | "redirect" | "broken" | "timeout";
  httpStatus: number | null;
  latencyMs: number;
};

function normalizeVer(v: string | null | undefined) {
  return String(v || "").trim().replace(/^v/i, "");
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
      const { data: apps } = await admin
        .from("apps")
        .select("id,slug,original_url,public_revision_id")
        .is("deleted_at", null)
        .eq("source_type", "repost")
        .not("original_url", "is", null)
        .order("updated_at", { ascending: false })
        .limit(25);

      const ghApps = (apps || [])
        .map((a) => ({ app: a, parsed: parseGithubRepoUrl(String(a.original_url || "")) }))
        .filter((x): x is { app: NonNullable<typeof apps>[number]; parsed: { owner: string; repo: string } } => Boolean(x.parsed));

      if (!ghApps.length) return { checked: 0, updates: 0, items: [] as ReleaseCheckRow[] };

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
        const name = nameMap.get(app.id) || app.slug;
        try {
          const res = await fetch(`https://api.github.com/repos/${repoSlug}/releases/latest`, {
            headers,
            signal: AbortSignal.timeout(5500),
            cache: "no-store",
          });
          if (res.status === 404) {
            return { appId: app.id, slug: app.slug, name, repo: repoSlug, currentVersion: currentVer || "—", latestVersion: null, hasUpdate: false, htmlUrl: fallbackUrl, releasedAt: null, status: "no_release" };
          }
          if (!res.ok) {
            return { appId: app.id, slug: app.slug, name, repo: repoSlug, currentVersion: currentVer || "—", latestVersion: null, hasUpdate: false, htmlUrl: fallbackUrl, releasedAt: null, status: "error", error: `HTTP ${res.status}` };
          }
          const rel = (await res.json()) as { tag_name?: string; name?: string; html_url?: string; published_at?: string };
          const latestVer = normalizeVer(rel.tag_name || rel.name || "");
          const hasUpdate = Boolean(latestVer && currentVer && latestVer !== currentVer);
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
        items: sorted,
      };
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
              headers: { "User-Agent": "HEIKA-Apps-LinkCheck/1.0", Range: "bytes=0-0" },
              signal: AbortSignal.timeout(5000),
            });
          }
          const latencyMs = Date.now() - started;
          const status: LinkHealthRow["status"] =
            res.status >= 200 && res.status < 300
              ? "ok"
              : res.status >= 300 && res.status < 400
                ? "redirect"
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

      const order = { broken: 0, timeout: 1, redirect: 2, ok: 3 };
      items.sort((a, b) => order[a.status] - order[b.status]);
      return {
        checked: items.length,
        broken: items.filter((i) => i.status === "broken" || i.status === "timeout").length,
        items,
      };
    }

    throw new ApiError(400, "未知的巡检操作");
  });
}
