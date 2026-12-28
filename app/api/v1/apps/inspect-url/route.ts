import { NextRequest } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { clientIp } from "@/lib/server/client-ip";
import { assertSafeHttpUrl, safeFetch, SafeFetchError } from "@/lib/server/safe-fetch";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const INSPECT_RATE_LIMIT = 15;
const INSPECT_RATE_WINDOW_MS = 60_000;

const inspectRateHolder = globalThis as unknown as {
  __heikaInspectUrlRate?: Map<string, number[]>;
};
if (!inspectRateHolder.__heikaInspectUrlRate) {
  inspectRateHolder.__heikaInspectUrlRate = new Map();
}

function checkInspectRateLimit(key: string) {
  const bucket = inspectRateHolder.__heikaInspectUrlRate!;
  const now = Date.now();
  const prev = (bucket.get(key) || []).filter((ts) => now - ts < INSPECT_RATE_WINDOW_MS);
  if (prev.length >= INSPECT_RATE_LIMIT) {
    bucket.set(key, prev);
    throw new ApiError(429, "链接识别请求过于频繁，请 1 分钟后再试", {
      code: "rate_limit_exceeded",
      headers: { "Retry-After": "60" },
    });
  }
  prev.push(now);
  bucket.set(key, prev);
  if (bucket.size > 5000) {
    for (const [k, list] of bucket) {
      const alive = list.filter((ts) => now - ts < INSPECT_RATE_WINDOW_MS);
      if (alive.length) bucket.set(k, alive);
      else bucket.delete(k);
    }
  }
}

function mapSafeFetchError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof SafeFetchError) {
    if (err.code === "too_many_redirects") return new ApiError(400, "目标链接重定向过多");
    if (err.code === "too_large") return new ApiError(400, "目标页面体积超出限制");
    if (err.code === "dns_failed") return new ApiError(400, "目标域名解析失败，请检查链接是否正确");
    if (err.code === "timeout") return new ApiError(502, "目标站点响应超时");
    if (err.code === "network_error") return new ApiError(502, "无法连接到目标站点");
    return new ApiError(400, err.message || "不支持识别内网或无效地址");
  }
  return new ApiError(400, "目标地址校验失败");
}

function assertSafePublicUrlSync(rawUrl: string): URL {
  try {
    return assertSafeHttpUrl(rawUrl);
  } catch (err) {
    throw mapSafeFetchError(err);
  }
}

async function fetchPublicText(startUrl: string, maxBytes: number): Promise<{ finalUrl: string; contentType: string; text: string }> {
  try {
    const res = await safeFetch(startUrl, {
      method: "GET",
      headers: {
        "User-Agent": "HEIKA-AppInspector/1.0 (+https://heika.cloud)",
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
      },
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes,
      maxRedirects: MAX_REDIRECTS,
    });
    if (res.status < 200 || res.status >= 300) {
      res.close();
      throw new ApiError(502, `目标站点返回 HTTP ${res.status}`);
    }
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const text = await res.text();
    return { finalUrl: res.url, contentType, text };
  } catch (err) {
    throw mapSafeFetchError(err);
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMeta(html: string, attrName: string, attrValue: string): string {
  const esc = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]*${attrName}\\s*=\\s*["']${esc}["'][^>]*content\\s*=\\s*["']([^"']+)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]*content\\s*=\\s*["']([^"']+)["'][^>]*${attrName}\\s*=\\s*["']${esc}["'][^>]*>`, "i"),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return decodeHtmlEntities(match[1]);
  }
  return "";
}

function extractIcons(html: string, baseUrl: string): string[] {
  const results: string[] = [];
  const pushUrl = (raw: string) => {
    if (!raw) return;
    try {
      const abs = new URL(decodeHtmlEntities(raw), baseUrl);
      if (abs.protocol === "https:" || abs.protocol === "http:") {
        const str = abs.toString();
        if (!results.includes(str)) results.push(str);
      }
    } catch {
      /* ignore invalid icon url */
    }
  };
  const linkRe = /<link[^>]*rel\s*=\s*["']([^"']*(?:apple-touch-icon|icon)[^"']*)["'][^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(html)) !== null) {
    pushUrl(match[2]);
  }
  const linkRevRe = /<link[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["']([^"']*(?:apple-touch-icon|icon)[^"']*)["'][^>]*>/gi;
  while ((match = linkRevRe.exec(html)) !== null) {
    pushUrl(match[1]);
  }
  try {
    pushUrl(new URL("/favicon.ico", baseUrl).toString());
  } catch { /* ignore */ }
  return results.slice(0, 6);
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const ip = clientIp(req) || "unknown";
    checkInspectRateLimit(`${user!.id}:${ip}`);
    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    if (!rawUrl) throw new ApiError(400, "请粘贴网站或 GitHub 链接");

    const parsed = assertSafePublicUrlSync(rawUrl);

    // GitHub 仓库快速结构化提取（无需消耗 AI 配额）
    const ghMatch =
      parsed.hostname.toLowerCase() === "github.com"
        ? parsed.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/)
        : null;
    const ghOwner = ghMatch?.[1] || "";
    const ghRepo = (ghMatch?.[2] || "").replace(/\.git$/i, "");
    if (ghMatch && ghOwner !== "." && ghOwner !== ".." && ghRepo !== "." && ghRepo !== "..") {
      const owner = ghOwner;
      const repo = ghRepo;
      const repoRes = await safeFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
        headers: { "User-Agent": "HEIKA-AppInspector/1.0", Accept: "application/vnd.github+json" },
        timeoutMs: FETCH_TIMEOUT_MS,
        maxBytes: 1024 * 1024,
        maxRedirects: 2,
      }).catch((err) => {
        throw mapSafeFetchError(err);
      });
      if (repoRes.status >= 200 && repoRes.status < 300) {
        const info = JSON.parse(await repoRes.text()) as {
          name?: string;
          description?: string | null;
          homepage?: string | null;
          html_url?: string;
          topics?: string[];
          license?: { spdx_id?: string | null } | null;
          owner?: { avatar_url?: string | null } | null;
        };
        let versionName = "";
        const relRes = await safeFetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`, {
          headers: { "User-Agent": "HEIKA-AppInspector/1.0", Accept: "application/vnd.github+json" },
          timeoutMs: 4000,
          maxBytes: 1024 * 1024,
          maxRedirects: 2,
        }).catch(() => null);
        if (relRes && relRes.status >= 200 && relRes.status < 300) {
          const rel = JSON.parse(await relRes.text()) as { tag_name?: string };
          if (rel.tag_name) versionName = rel.tag_name.replace(/^v/i, "").slice(0, 32);
        } else {
          relRes?.close();
        }
        const spdx = info.license?.spdx_id && info.license.spdx_id !== "NOASSERTION" ? info.license.spdx_id : "";
        const iconCandidates = info.owner?.avatar_url ? [info.owner.avatar_url] : [];
        const channels = [
          {
            channelType: "github",
            label: "GitHub 开源仓库",
            url: info.html_url || parsed.toString(),
            targetPlatforms: ["web"],
            priority: 10,
          },
        ];
        if (info.homepage && /^https?:\/\//i.test(info.homepage)) {
          channels.unshift({
            channelType: "web_app",
            label: "官方网站",
            url: info.homepage,
            targetPlatforms: ["web"],
            priority: 5,
          });
        }
        return {
          kind: "github",
          name: (info.name || repo).slice(0, 60),
          tagline: (info.description || "").slice(0, 120),
          license: spdx,
          versionName,
          tags: Array.isArray(info.topics) ? info.topics.slice(0, 6) : [],
          websiteUrl: info.homepage && /^https?:\/\//i.test(info.homepage) ? info.homepage : "",
          repoUrl: info.html_url || parsed.toString(),
          iconCandidates,
          coverUrl: "",
          channels,
        };
      }
      repoRes.close();
    }

    // 通用网站元信息提取
    const { finalUrl, text } = await fetchPublicText(parsed.toString(), MAX_HTML_BYTES);
    const titleMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
    const ogTitle = extractMeta(text, "property", "og:title") || extractMeta(text, "property", "og:site_name");
    const rawTitle = ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : parsed.hostname);
    const name = rawTitle.split(/\s*[|\-–—·]\s*/)[0].trim().slice(0, 60) || parsed.hostname;
    const tagline = (
      extractMeta(text, "property", "og:description") ||
      extractMeta(text, "name", "description") ||
      extractMeta(text, "name", "twitter:description") ||
      ""
    ).slice(0, 120);
    const rawOgImage = extractMeta(text, "property", "og:image") || extractMeta(text, "name", "twitter:image");
    let coverUrl = "";
    if (rawOgImage) {
      try {
        const absCover = new URL(rawOgImage, finalUrl);
        if (absCover.protocol === "https:" || absCover.protocol === "http:") coverUrl = absCover.toString();
      } catch { /* ignore */ }
    }
    const iconCandidates = extractIcons(text, finalUrl);
    return {
      kind: "web",
      name,
      tagline,
      license: "",
      versionName: "",
      tags: [],
      websiteUrl: finalUrl,
      repoUrl: "",
      iconCandidates,
      coverUrl,
      channels: [
        {
          channelType: "web_app",
          label: "官方网站 / 在线体验",
          url: finalUrl,
          targetPlatforms: ["web"],
          priority: 10,
        },
      ],
    };
  });
}
