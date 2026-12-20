import { NextRequest } from "next/server";
import dns from "node:dns/promises";
import net from "node:net";
import { ApiError, context, respond } from "@/lib/server/api";

export const runtime = "nodejs";

const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;

function isPrivateIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;
  if (normalized.startsWith("::ffff:")) {
    return isPrivateIp(normalized.slice(7));
  }
  const family = net.isIP(normalized);
  if (family === 4) {
    const parts = normalized.split(".").map((p) => Number(p));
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

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ApiError(400, "请输入有效的网页或 GitHub 链接");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ApiError(400, "仅支持 http / https 链接");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new ApiError(400, "不支持识别内网或本地地址");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new ApiError(400, "不支持识别内网或本地地址");
    return parsed;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new ApiError(400, "目标地址无法解析或指向内网地址");
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, "目标域名解析失败，请检查链接是否正确");
  }
  return parsed;
}

async function fetchPublicText(startUrl: string, maxBytes: number): Promise<{ finalUrl: string; contentType: string; text: string }> {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const safeUrl = await assertSafePublicUrl(current);
    const res = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "HEIKA-AppInspector/1.0 (+https://moonclean.shop)",
        Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || hop === MAX_REDIRECTS) throw new ApiError(400, "目标链接重定向过多");
      current = new URL(loc, safeUrl).toString();
      continue;
    }
    if (!res.ok) {
      throw new ApiError(502, `目标站点返回 HTTP ${res.status}`);
    }
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const reader = res.body?.getReader();
    if (!reader) return { finalUrl: safeUrl.toString(), contentType, text: "" };
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        const remain = maxBytes - total;
        chunks.push(value.byteLength > remain ? value.subarray(0, remain) : value);
        total += Math.min(value.byteLength, remain);
      }
    }
    await reader.cancel().catch(() => undefined);
    const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
    return { finalUrl: safeUrl.toString(), contentType, text };
  }
  throw new ApiError(400, "无法读取目标链接");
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
    await context(req, true);
    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    if (!rawUrl) throw new ApiError(400, "请粘贴网站或 GitHub 链接");

    const parsed = await assertSafePublicUrl(rawUrl);

    // GitHub 仓库快速结构化提取（无需消耗 AI 配额）
    const ghMatch =
      parsed.hostname.toLowerCase() === "github.com"
        ? parsed.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/|$)/)
        : null;
    if (ghMatch) {
      const owner = ghMatch[1];
      const repo = ghMatch[2].replace(/\.git$/i, "");
      const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
        headers: { "User-Agent": "HEIKA-AppInspector/1.0", Accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (repoRes.ok) {
        const info = (await repoRes.json()) as {
          name?: string;
          description?: string | null;
          homepage?: string | null;
          html_url?: string;
          topics?: string[];
          license?: { spdx_id?: string | null } | null;
          owner?: { avatar_url?: string | null } | null;
        };
        let versionName = "";
        const relRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/latest`, {
          headers: { "User-Agent": "HEIKA-AppInspector/1.0", Accept: "application/vnd.github+json" },
          signal: AbortSignal.timeout(4000),
        }).catch(() => null);
        if (relRes?.ok) {
          const rel = (await relRes.json()) as { tag_name?: string };
          if (rel.tag_name) versionName = rel.tag_name.replace(/^v/i, "").slice(0, 32);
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
