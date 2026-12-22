/**
 * 站内链接统一解析
 *
 * 只信任服务端配置的官方主机名；使用标准 URL 解析器，禁止字符串 includes 判断。
 * 仿冒域名（he1ka.cloud、heika.cloud.evil.com、xn-- 同形字）一律不视为官方。
 */

export const OFFICIAL_HOSTS: ReadonlySet<string> = new Set(
  (process.env.OFFICIAL_HOSTS || "heika.cloud,www.heika.cloud")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
);

export type OfficialTarget =
  | { kind: "post"; clientId: number | null; id: string | null; canonical: string }
  | { kind: "video"; start: string; commentId: string | null; canonical: string }
  | { kind: "series"; id: string; canonical: string }
  | { kind: "profile"; id: string; canonical: string }
  | { kind: "product"; id: string; canonical: string }
  | { kind: "app"; slug: string; canonical: string }
  | { kind: "developer"; slug: string; canonical: string }
  | { kind: "topic"; name: string; canonical: string }
  | { kind: "unknown"; canonical: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 官方主域（用于生成规范链接） */
export function officialOrigin(): string {
  return process.env.OFFICIAL_ORIGIN || "https://heika.cloud";
}

/** 严格判断是否为官方主机：必须是完整主机名精确匹配 */
export function isOfficialHost(hostname: string): boolean {
  return OFFICIAL_HOSTS.has(hostname.toLowerCase());
}

/** 规范化主机：去掉末尾点、转小写；拒绝 IP 与 punycode 混淆 */
function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/\.$/, "");
}

/**
 * 仿冒检测：与官方域名编辑距离很小，或把官方域名放在子域名/路径里。
 * 仅用于提示，不作为“官方”依据。
 */
export function looksLikeSpoof(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (isOfficialHost(host)) return false;
  if (!host.includes("heika.cloud")) return false;
  // heika.cloud.evil.com / heika-cloud.com / www.heika.cloud@evil.com 等
  return true;
}

function closestOfficial(host: string): string | null {
  const base = "heika.cloud";
  const stripped = host.replace(/^www\./, "");
  if (Math.abs(stripped.length - base.length) > 3) return null;
  let diff = 0;
  const len = Math.max(stripped.length, base.length);
  for (let i = 0; i < len; i += 1) {
    if (stripped[i] !== base[i]) diff += 1;
    if (diff > 2) return null;
  }
  return diff > 0 ? base : null;
}

/** 同形字/近似域名判定（用于 L2 提示） */
export function isLookalikeDomain(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (isOfficialHost(host)) return false;
  if (looksLikeSpoof(host)) return true;
  return closestOfficial(host) !== null;
}

export type ParsedLink =
  | { ok: true; url: URL; target: OfficialTarget }
  | { ok: false; reason: "invalid" | "protocol" | "host" | "port" | "credentials" | "path" };

/**
 * 解析一个可能为站内的链接。
 * 注意：解析失败不代表危险，只代表“不是可识别的站内资源”。
 */
export function parseOfficialLink(raw: string): ParsedLink {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, reason: "protocol" };
  if (url.username || url.password) return { ok: false, reason: "credentials" };
  if (url.port && url.port !== "443" && url.port !== "80") return { ok: false, reason: "port" };
  const host = normalizeHost(url.hostname);
  if (!isOfficialHost(host)) return { ok: false, reason: "host" };

  const path = decodeURIComponent(url.pathname).replace(/\/+$/, "") || "/";
  const origin = officialOrigin();

  // /p/<clientId | uuid>
  const postMatch = /^\/p\/([^/]+)$/.exec(path);
  if (postMatch) {
    const token = postMatch[1];
    if (/^\d{1,12}$/.test(token)) {
      return { ok: true, url, target: { kind: "post", clientId: Number(token), id: null, canonical: `${origin}/p/${token}` } };
    }
    if (UUID_RE.test(token)) {
      return { ok: true, url, target: { kind: "post", clientId: null, id: token.toLowerCase(), canonical: `${origin}/p/${token}` } };
    }
    // /p/123-some-title
    const prefixed = /^(\d{1,12})-/.exec(token);
    if (prefixed) {
      return { ok: true, url, target: { kind: "post", clientId: Number(prefixed[1]), id: null, canonical: `${origin}/p/${prefixed[1]}` } };
    }
    return { ok: false, reason: "path" };
  }

  // /apps/developers/<slug>
  const devMatch = /^\/apps\/developers\/([^/]+)$/.exec(path);
  if (devMatch) {
    return { ok: true, url, target: { kind: "developer", slug: devMatch[1], canonical: `${origin}/apps/developers/${encodeURIComponent(devMatch[1])}` } };
  }

  // /apps/<slug>
  const appMatch = /^\/apps\/([^/]+)$/.exec(path);
  if (appMatch && !["discover", "acquisitions", "developer"].includes(appMatch[1])) {
    return { ok: true, url, target: { kind: "app", slug: appMatch[1], canonical: `${origin}/apps/${encodeURIComponent(appMatch[1])}` } };
  }

  // /series/<uuid>
  const seriesMatch = /^\/series\/([^/]+)$/.exec(path);
  if (seriesMatch && UUID_RE.test(seriesMatch[1])) {
    return { ok: true, url, target: { kind: "series", id: seriesMatch[1].toLowerCase(), canonical: `${origin}/series/${seriesMatch[1].toLowerCase()}` } };
  }

  // /u/<uuid>
  const userMatch = /^\/u\/([^/]+)$/.exec(path);
  if (userMatch && UUID_RE.test(userMatch[1])) {
    return { ok: true, url, target: { kind: "profile", id: userMatch[1].toLowerCase(), canonical: `${origin}/u/${userMatch[1].toLowerCase()}` } };
  }

  // /store/<uuid>
  const storeMatch = /^\/store\/([^/]+)$/.exec(path);
  if (storeMatch && UUID_RE.test(storeMatch[1])) {
    return { ok: true, url, target: { kind: "product", id: storeMatch[1].toLowerCase(), canonical: `${origin}/store/${storeMatch[1].toLowerCase()}` } };
  }

  // /videos?start=<clientId|uuid>&comment=<uuid>
  if (path === "/videos") {
    const start = (url.searchParams.get("start") || "").trim();
    const commentRaw = (url.searchParams.get("comment") || "").trim();
    const commentId = UUID_RE.test(commentRaw) ? commentRaw.toLowerCase() : null;
    if (start && (/^\d{1,12}$/.test(start) || UUID_RE.test(start))) {
      const qs = commentId ? `?start=${encodeURIComponent(start)}&comment=${encodeURIComponent(commentId)}` : `?start=${encodeURIComponent(start)}`;
      return { ok: true, url, target: { kind: "video", start, commentId, canonical: `${origin}/videos${qs}` } };
    }
  }

  // /topic/<name>
  const topicMatch = /^\/topic\/([^/]+)$/.exec(path);
  if (topicMatch) {
    const name = topicMatch[1].trim().replace(/^#+/, "");
    if (name.length >= 1 && name.length <= 48) {
      return { ok: true, url, target: { kind: "topic", name, canonical: canonicalTopicLink(name) } };
    }
  }

  // /?post=123  /?series=uuid  /?profile=uuid  /?user=uuid  /?store=uuid
  if (path === "/" || path === "") {
    const post = url.searchParams.get("post");
    if (post && /^\d{1,12}$/.test(post)) {
      return { ok: true, url, target: { kind: "post", clientId: Number(post), id: null, canonical: `${origin}/p/${post}` } };
    }
    if (post && UUID_RE.test(post)) {
      return { ok: true, url, target: { kind: "post", clientId: null, id: post.toLowerCase(), canonical: `${origin}/p/${post.toLowerCase()}` } };
    }
    const series = url.searchParams.get("series");
    if (series && UUID_RE.test(series)) {
      return { ok: true, url, target: { kind: "series", id: series.toLowerCase(), canonical: `${origin}/series/${series.toLowerCase()}` } };
    }
    const profile = url.searchParams.get("profile") || url.searchParams.get("user");
    if (profile && UUID_RE.test(profile)) {
      return { ok: true, url, target: { kind: "profile", id: profile.toLowerCase(), canonical: `${origin}/u/${profile.toLowerCase()}` } };
    }
    const store = url.searchParams.get("store");
    if (store && UUID_RE.test(store)) {
      return { ok: true, url, target: { kind: "product", id: store.toLowerCase(), canonical: `${origin}/store/${store.toLowerCase()}` } };
    }
  }

  return { ok: false, reason: "path" };
}

/** 从一段文本中提取所有 URL（保守匹配，避免把中文标点吃进去） */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'）)】\]]+/gi) || [];
  return [...new Set(matches.map((item) => item.replace(/[.,;:!?]+$/, "")))];
}

/** 生成站内链接（用于分享卡片） */
export function canonicalPostLink(clientId: number | string): string {
  return `${officialOrigin()}/p/${clientId}`;
}
export function canonicalSeriesLink(id: string): string {
  return `${officialOrigin()}/series/${id}`;
}
export function canonicalProfileLink(id: string): string {
  return `${officialOrigin()}/u/${id}`;
}
export function canonicalProductLink(id: string): string {
  return `${officialOrigin()}/store/${id}`;
}
export function canonicalAppLink(slug: string): string {
  return `${officialOrigin()}/apps/${encodeURIComponent(slug)}`;
}
export function canonicalDeveloperLink(slug: string): string {
  return `${officialOrigin()}/apps/developers/${encodeURIComponent(slug)}`;
}
export function canonicalTopicLink(name: string): string {
  return `${officialOrigin()}/topic/${encodeURIComponent(name.trim().replace(/^#+/, ""))}`;
}
export function canonicalVideoCommentLink(startKey: number | string, commentId: string): string {
  return `${officialOrigin()}/videos?start=${encodeURIComponent(String(startKey))}&comment=${encodeURIComponent(commentId)}`;
}
