import { ApiError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { completeAiChat } from "@/lib/server/ai-provider";
import { POST_IMAGE_BUCKET } from "@/lib/media-path";

export type GithubChannelDraft = {
  channelType: string;
  label: string;
  url: string;
};

export type GithubRepoImportData = {
  repo: string;
  owner: string;
  repoName: string;
  name: string;
  tagline: string;
  description: string;
  license: string;
  isOpenSource: boolean;
  tags: string[];
  iconUrl: string;
  coverUrl: string;
  screenshots: string[];
  features: string[];
  channels: GithubChannelDraft[];
  versionName: string;
  changelog: string;
  htmlUrl: string;
  assets: { name: string; url: string; sizeBytes: number }[];
  sourceType: "repost";
  originalAuthor: string;
  originalUrl: string;
  stars: number;
  pushedAt: string | null;
  categoryId?: string;
  privacySummary?: string;
  riskHints?: string[];
  communityPostTitle?: string;
  communityPostDraft?: string;
  aiEnriched?: boolean;
  mirroredImages?: number;
  skippedImages?: number;
  duplicate?: { appId: string; slug: string; status: string } | null;
};

type AdminDb = ReturnType<typeof adminClient>;

const ALLOWED_IMG_MIMES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

export function parseGithubRepoUrl(raw: string): { owner: string; repo: string } | null {
  const m = String(raw || "")
    .trim()
    .match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (!m) return null;
  return { owner: m[1], repo: m[2].replace(/\.git$/i, "") };
}

export async function fetchGithubRepoData(owner: string, repo: string): Promise<GithubRepoImportData> {
  const cacheKey = `${owner}/${repo}`.toLowerCase();
  const g = globalThis as typeof globalThis & {
    __heikaGhRepoCache?: Map<string, { exp: number; data: GithubRepoImportData }>;
  };
  if (!g.__heikaGhRepoCache) g.__heikaGhRepoCache = new Map();
  const cached = g.__heikaGhRepoCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) {
    return { ...cached.data, screenshots: [...cached.data.screenshots], features: [...cached.data.features], tags: [...cached.data.tags], channels: cached.data.channels.map((c) => ({ ...c })) };
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "HEIKA-Apps-Studio/1.0",
  };
  const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (ghToken) headers.Authorization = `Bearer ${ghToken}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9500);
  try {
    const [repoRes, relRes, readmeRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers, signal: ctrl.signal }),
      fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, { headers, signal: ctrl.signal }).catch(() => null),
      fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, { headers, signal: ctrl.signal }).catch(() => null),
    ]);
    if (!repoRes.ok) {
      if (repoRes.status === 403 || repoRes.status === 429) {
        throw new ApiError(429, "GitHub API 触发限流，请稍后再试或配置 GITHUB_TOKEN");
      }
      throw new ApiError(502, `GitHub 仓库读取失败（HTTP ${repoRes.status}）`);
    }
    const meta = (await repoRes.json()) as {
      name?: string;
      description?: string;
      html_url?: string;
      homepage?: string;
      default_branch?: string;
      topics?: string[];
      pushed_at?: string;
      license?: { spdx_id?: string | null } | null;
      owner?: { login?: string; avatar_url?: string } | null;
      stargazers_count?: number;
    };

    const branch = meta.default_branch || "main";
    let versionName = "1.0.0";
    let changelog = "";
    let releaseAssets: { name: string; url: string; sizeBytes: number }[] = [];
    if (relRes && relRes.ok) {
      const rel = (await relRes.json()) as {
        tag_name?: string;
        name?: string;
        body?: string;
        assets?: { name?: string; browser_download_url?: string; size?: number }[];
      };
      versionName = String(rel.tag_name || rel.name || "1.0.0").replace(/^v/i, "");
      changelog = String(rel.body || "").slice(0, 3500);
      releaseAssets = (rel.assets || []).slice(0, 8).map((a) => ({
        name: String(a.name || "package"),
        url: String(a.browser_download_url || ""),
        sizeBytes: Number(a.size || 0),
      }));
    }

    let readmeMd = "";
    if (readmeRes && readmeRes.ok) {
      const rm = (await readmeRes.json()) as { content?: string; encoding?: string };
      if (rm.content && rm.encoding === "base64") {
        readmeMd = Buffer.from(rm.content.replace(/\n/g, ""), "base64").toString("utf8");
      }
    }

    const toRawUrl = (raw: string): string => {
      const u = raw.trim().replace(/^<|>$/g, "");
      if (!u) return "";
      if (/^https?:\/\//i.test(u)) return u;
      if (u.startsWith("//")) return `https:${u}`;
      const cleaned = u.replace(/^\.\//, "").replace(/^\//, "");
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleaned}`;
    };

    if (readmeMd) {
      readmeMd = readmeMd.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, alt, url) => {
        return `![${alt}](${toRawUrl(url)})`;
      });
    }

    const isBadgeUrl = (u: string) =>
      /(shields\.io|badgen\.net|badge\.svg|travis-ci|codecov|github\.com\/.*\/workflows\/|actions\/workflows|star-history|komarev|visitor-badge|img\.shields)/i.test(u);

    const extractedShots: string[] = [];
    for (const m of readmeMd.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/gi)) {
      const u = m[1];
      if (!isBadgeUrl(u) && !extractedShots.includes(u)) extractedShots.push(u);
      if (extractedShots.length >= 8) break;
    }
    if (extractedShots.length < 8) {
      for (const m of readmeMd.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)) {
        const u = toRawUrl(m[1]);
        if (u && !isBadgeUrl(u) && !extractedShots.includes(u)) extractedShots.push(u);
        if (extractedShots.length >= 8) break;
      }
    }

    const features: string[] = [];
    for (const line of readmeMd.split(/\r?\n/)) {
      const m = line.trim().match(/^[-*]\s+(.{4,80})$/);
      if (m) {
        const text = m[1].replace(/\*\*|`|\[(.*?)\]\([^)]*\)/g, "$1").trim();
        if (text.length >= 4 && text.length <= 72 && !/^http/i.test(text) && !features.includes(text)) {
          features.push(text);
        }
      }
      if (features.length >= 8) break;
    }

    const htmlUrl = meta.html_url || `https://github.com/${owner}/${repo}`;
    const channels: GithubChannelDraft[] = [
      { channelType: "github", label: "GitHub 仓库 / Releases", url: htmlUrl },
    ];
    if (meta.homepage && /^https?:\/\//i.test(meta.homepage.trim())) {
      channels.unshift({ channelType: "web_app", label: "官方网站 / 在线体验", url: meta.homepage.trim() });
    }
    for (const a of releaseAssets.slice(0, 4)) {
      if (!a.url) continue;
      const lower = a.name.toLowerCase();
      if (lower.endsWith(".apk")) {
        channels.push({ channelType: "android_apk", label: `Android APK (${a.name})`, url: a.url });
      } else if (/(dmg|exe|msi|appimage|deb|zip|tar\.gz)$/.test(lower)) {
        channels.push({ channelType: "direct_download", label: a.name, url: a.url });
      }
    }

    const spdx = meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION" ? meta.license.spdx_id : "";
    const result: GithubRepoImportData = {
      repo: `${owner}/${repo}`,
      owner,
      repoName: repo,
      name: String(meta.name || repo),
      tagline: String(meta.description || "").slice(0, 120),
      description: readmeMd.slice(0, 6000),
      license: spdx,
      isOpenSource: Boolean(spdx),
      tags: Array.isArray(meta.topics) ? meta.topics.slice(0, 8) : [],
      iconUrl: meta.owner?.avatar_url || "",
      coverUrl: `https://opengraph.githubassets.com/1/${owner}/${repo}`,
      screenshots: extractedShots,
      features,
      channels: channels.slice(0, 6),
      versionName,
      changelog,
      htmlUrl,
      assets: releaseAssets,
      sourceType: "repost",
      originalAuthor: meta.owner?.login || owner,
      originalUrl: htmlUrl,
      stars: Number(meta.stargazers_count || 0),
      pushedAt: meta.pushed_at || null,
    };
    g.__heikaGhRepoCache.set(cacheKey, { exp: Date.now() + 10 * 60 * 1000, data: result });
    return result;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkDuplicateApp(
  admin: AdminDb,
  owner: string,
  repo: string,
  name: string,
): Promise<{ appId: string; slug: string; status: string } | null> {
  const urlNeedle = `github.com/${owner}/${repo}`.toLowerCase();
  const { data: byUrl } = await admin
    .from("apps")
    .select("id,slug,status,original_url")
    .is("deleted_at", null)
    .ilike("original_url", `%${urlNeedle}%`)
    .limit(1)
    .maybeSingle();
  if (byUrl) return { appId: byUrl.id, slug: byUrl.slug, status: byUrl.status };

  const cleanSlug = name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  if (cleanSlug.length >= 3) {
    const { data: bySlug } = await admin
      .from("apps")
      .select("id,slug,status")
      .is("deleted_at", null)
      .ilike("slug", `${cleanSlug}%`)
      .limit(1)
      .maybeSingle();
    if (bySlug) return { appId: bySlug.id, slug: bySlug.slug, status: bySlug.status };
  }
  return null;
}

export async function mirrorExternalImage(
  admin: AdminDb,
  url: string,
  userId: string,
): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("/api/v1/media?")) return url;
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7500);
    const res = await fetch(url, {
      headers: { "User-Agent": "HEIKA-Apps-Mirror/1.0" },
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const rawMime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const ext = ALLOWED_IMG_MIMES[rawMime];
    if (!ext) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 4 * 1024 * 1024) return null;
    // 严格匹配 SAFE_INTERNAL_MEDIA_PATH（<userId>/<uuid>.<ext>），禁止加 repost- 前缀
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await admin.storage.from(POST_IMAGE_BUCKET).upload(path, buf, {
      contentType: rawMime,
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) return null;
    return `/api/v1/media?path=${encodeURIComponent(path)}&redirect=1`;
  } catch {
    return null;
  }
}

export async function enrichRepoWithDeepSeek(
  data: GithubRepoImportData,
  categories: { id: string; name: string }[],
): Promise<Partial<GithubRepoImportData>> {
  const catList = categories.map((c) => `${c.id}:${c.name}`).join(" | ");
  const riskHints: string[] = [];
  if (!data.license) riskHints.push("未声明开源协议");
  if (!data.assets.length) riskHints.push("暂无 Release 预编译安装包");
  if (data.pushedAt) {
    const days = (Date.now() - new Date(data.pushedAt).getTime()) / (1000 * 60 * 60 * 24);
    if (days > 365) riskHints.push("仓库已超过 1 年未更新");
  }

  const systemPrompt = [
    "你是 HEIKA 应用中心的资深中文软件编辑，负责把开源/GitHub 项目整理成克制、准确、零营销废话的中文上架信息。",
    "严格输出合法 JSON 对象，字段必须包含：",
    '- "tagline": 字符串，20-38 个汉字的一句话核心亮点，不带句号和感叹号',
    '- "description": 字符串，干净的中文 Markdown 介绍（200-500 字），过滤掉 badge/赞助/贡献指南',
    '- "features": 字符串数组，4-6 条核心特性短句（每条 8-28 字）',
    '- "categoryId": 字符串，必须严格从给定分类 ID 中选一个最匹配的 ID，不确定则返回空字符串',
    '- "tags": 字符串数组，3-6 个简短中文或通用技术标签',
    '- "changelog": 字符串，将提供的英文/杂乱 Release 日志翻译整理成简洁中文 Markdown（新增/优化/修复）',
    '- "privacySummary": 字符串，一句话人话说明隐私与联网特性（不超过 40 字）',
    '- "riskHints": 字符串数组，最多 3 条审核提醒（若无风险则为空数组）',
    '- "communityPostTitle": 字符串，适合黑卡社区分享的标题（不超过 28 字）',
    '- "communityPostDraft": 字符串，120-200 字的社区推荐短评草稿',
  ].join("\n");

  const userPayload = [
    `项目: ${data.repo} (Stars: ${data.stars})`,
    `原简介: ${data.tagline || "无"}`,
    `协议: ${data.license || "未声明"}`,
    `版本: v${data.versionName}`,
    `原标签: ${data.tags.join(", ") || "无"}`,
    `可选分类(ID:名称): ${catList || "无"}`,
    `README 节选:\n${data.description.slice(0, 3200) || "无"}`,
    `Release 日志节选:\n${data.changelog.slice(0, 1400) || "无"}`,
  ].join("\n\n");

  const completion = await completeAiChat({
    purpose: "summary",
    model: "deepseek-chat",
    jsonObject: true,
    temperature: 0.35,
    maxTokens: 1800,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPayload },
    ],
  });

  const parsed = JSON.parse(completion.output) as Record<string, unknown>;
  const validCatIds = new Set(categories.map((c) => c.id));
  const pickedCat = typeof parsed.categoryId === "string" && validCatIds.has(parsed.categoryId) ? parsed.categoryId : undefined;
  const aiRisks = Array.isArray(parsed.riskHints)
    ? parsed.riskHints.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 3)
    : [];
  const mergedRisks = Array.from(new Set([...riskHints, ...aiRisks])).slice(0, 4);

  return {
    tagline: typeof parsed.tagline === "string" && parsed.tagline.trim() ? parsed.tagline.trim().slice(0, 120) : data.tagline,
    description: typeof parsed.description === "string" && parsed.description.trim() ? parsed.description.trim().slice(0, 6000) : data.description,
    features: Array.isArray(parsed.features)
      ? parsed.features.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 8)
      : data.features,
    categoryId: pickedCat,
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 8)
      : data.tags,
    changelog: typeof parsed.changelog === "string" && parsed.changelog.trim() ? parsed.changelog.trim().slice(0, 3000) : data.changelog,
    privacySummary: typeof parsed.privacySummary === "string" ? parsed.privacySummary.trim().slice(0, 120) : "",
    riskHints: mergedRisks,
    communityPostTitle: typeof parsed.communityPostTitle === "string" ? parsed.communityPostTitle.trim().slice(0, 80) : "",
    communityPostDraft: typeof parsed.communityPostDraft === "string" ? parsed.communityPostDraft.trim().slice(0, 600) : "",
    aiEnriched: true,
  };
}

export async function runRepostPipeline(
  admin: AdminDb,
  userId: string,
  repoUrl: string,
  options: { useAi?: boolean; mirrorImages?: boolean } = {},
): Promise<GithubRepoImportData> {
  const parsed = parseGithubRepoUrl(repoUrl);
  if (!parsed) throw new ApiError(400, "请输入有效的 GitHub 仓库地址（如 https://github.com/owner/repo）");

  const data = await fetchGithubRepoData(parsed.owner, parsed.repo);
  const [dup, catRows] = await Promise.all([
    checkDuplicateApp(admin, parsed.owner, parsed.repo, data.name),
    admin.from("app_categories").select("id,name").order("sort_order", { ascending: true }).then((r) => r.data || []),
  ]);
  data.duplicate = dup;

  // 默认自动填充基础风险提示
  const baseRisks: string[] = [];
  if (!data.license) baseRisks.push("未声明开源协议");
  if (!data.assets.length) baseRisks.push("暂无 Release 预编译安装包");
  if (data.pushedAt) {
    const days = (Date.now() - new Date(data.pushedAt).getTime()) / (1000 * 60 * 60 * 24);
    if (days > 365) baseRisks.push("仓库已超过 1 年未更新");
  }
  data.riskHints = baseRisks;

  if (options.useAi !== false) {
    try {
      const enriched = await enrichRepoWithDeepSeek(
        data,
        catRows.map((c) => ({ id: String(c.id), name: String(c.name) })),
      );
      Object.assign(data, enriched);
    } catch {
      // DeepSeek 未配置或临时超时时静默降级为原始 GitHub 数据，不阻塞搬运
      data.aiEnriched = false;
    }
  }

  if (options.mirrorImages !== false) {
    let mirroredCount = 0;
    let skippedCount = 0;
    const mirrorOne = async (u: string): Promise<string | null> => {
      const next = await mirrorExternalImage(admin, u, userId);
      if (next) {
        if (next !== u) mirroredCount += 1;
        return next;
      }
      skippedCount += 1;
      return null;
    };
    const [newIcon, newCover, newShots] = await Promise.all([
      data.iconUrl ? mirrorOne(data.iconUrl) : Promise.resolve(null),
      data.coverUrl ? mirrorOne(data.coverUrl) : Promise.resolve(null),
      Promise.all(data.screenshots.slice(0, 8).map(mirrorOne)),
    ]);
    data.iconUrl = newIcon || "";
    data.coverUrl = newCover || "";
    data.screenshots = newShots.filter((u): u is string => Boolean(u));
    data.mirroredImages = mirroredCount;
    data.skippedImages = skippedCount;
  }

  return data;
}

export function extractChangelogSummary(changelog: string): string[] {
  const raw = String(changelog || "").trim();
  if (!raw) return [];
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && !/^#{1,6}\s*/.test(l) && !/^[-*_]{3,}$/.test(l) && !/^```/.test(l));
  const candidates: string[] = [];
  for (const line of lines) {
    const cleaned = line
      .replace(/^[-*+•\d.)]+\s+/, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_`~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned.length < 4 || /^https?:\/\//i.test(cleaned)) continue;
    const clipped = cleaned.length > 38 ? `${cleaned.slice(0, 37)}…` : cleaned;
    if (!candidates.includes(clipped)) candidates.push(clipped);
    if (candidates.length >= 3) break;
  }
  return candidates;
}

export async function aiSummarizeChangelog(changelog: string): Promise<{ bullets: string[]; source: "ai" | "heuristic" }> {
  const fallback = extractChangelogSummary(changelog);
  const raw = String(changelog || "").trim().slice(0, 3000);
  if (raw.length < 30) return { bullets: fallback, source: "heuristic" };
  try {
    const text = await completeAiChat({
      purpose: "summary",
      messages: [
        {
          role: "system",
          content: "你是软件版本日志编辑。请把下面的更新日志提炼为恰好 3 条中文核心更新亮点（每条不超过 24 个字），只返回 JSON 字符串数组，不要输出任何额外解释。",
        },
        { role: "user", content: raw },
      ],
      temperature: 0.2,
      maxTokens: 220,
    });
    const m = String(text || "").match(/\[[\s\S]*?\]/);
    if (m) {
      const arr = JSON.parse(m[0]) as unknown;
      if (Array.isArray(arr)) {
        const bullets = arr
          .map((x) => String(x || "").trim().replace(/^[-*•]\s*/, ""))
          .filter((x) => x.length >= 2)
          .slice(0, 3)
          .map((x) => (x.length > 38 ? `${x.slice(0, 37)}…` : x));
        if (bullets.length > 0) return { bullets, source: "ai" };
      }
    }
  } catch {
    // 静默降级为规则提取
  }
  return { bullets: fallback, source: "heuristic" };
}
