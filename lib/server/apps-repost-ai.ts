import sharp from "sharp";
import { ApiError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { completeAiChat } from "@/lib/server/ai-provider";
import { POST_IMAGE_BUCKET } from "@/lib/media-path";
import { renderAndUploadAppInfoCard } from "@/lib/server/apps-card-composer";
import { upsertMediaAsset, sha256Hex } from "@/lib/server/media-assets";
import { safeFetch } from "@/lib/server/safe-fetch";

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
  forks?: number;
  language?: string;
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

const SAFE_GH_PART_RE = /^[A-Za-z0-9_.-]+$/;

function isSafeGithubPart(part: string): boolean {
  return Boolean(part && part !== "." && part !== ".." && SAFE_GH_PART_RE.test(part));
}

export function parseGithubRepoUrl(raw: string): { owner: string; repo: string } | null {
  const m = String(raw || "")
    .trim()
    .match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, "");
  if (!isSafeGithubPart(owner) || !isSafeGithubPart(repo)) return null;
  return { owner, repo };
}

export async function fetchGithubRepoData(owner: string, repo: string): Promise<GithubRepoImportData> {
  if (!isSafeGithubPart(owner) || !isSafeGithubPart(repo)) {
    throw new ApiError(400, "GitHub 仓库名称无效");
  }
  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);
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
      fetch(`https://api.github.com/repos/${encOwner}/${encRepo}`, { headers, signal: ctrl.signal }),
      fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/releases/latest`, { headers, signal: ctrl.signal }).catch(() => null),
      fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/readme`, { headers, signal: ctrl.signal }).catch(() => null),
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
      forks_count?: number;
      language?: string | null;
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
    } else {
      // 无正式 Release 时依次回退至最新 Tag 或最近推送日期（rolling-YYYY.MM.DD）
      const tagRes = await fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/tags?per_page=1`, {
        headers,
        signal: ctrl.signal,
      }).catch(() => null);
      let resolvedTag = "";
      if (tagRes && tagRes.ok) {
        const tags = (await tagRes.json()) as { name?: string }[];
        resolvedTag = String(tags?.[0]?.name || "").trim().replace(/^v/i, "");
      }
      if (resolvedTag) {
        versionName = resolvedTag;
      } else if (meta.pushed_at) {
        versionName = `rolling-${String(meta.pushed_at).slice(0, 10).replace(/-/g, ".")}`;
      }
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
      if (/^data:/i.test(u)) return "";
      const blobMatch = u.match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)\/blob\/([^/\s]+)\/([^?#]+)(?:\?.*)?$/i);
      if (blobMatch) {
        return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}/${blobMatch[4]}`;
      }
      if (/^https?:\/\//i.test(u)) return u;
      if (u.startsWith("//")) return `https:${u}`;
      const cleaned = u.replace(/^\.\//, "").replace(/^\//, "");
      return `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encodeURIComponent(branch)}/${cleaned}`;
    };

    if (readmeMd) {
      readmeMd = readmeMd.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, alt, url) => {
        const nextUrl = toRawUrl(url);
        return nextUrl ? `![${alt}](${nextUrl})` : alt || "";
      });
    }

    const isBadgeUrl = (u: string) =>
      /(shields\.io|badgen\.net|badge\.svg|travis-ci|codecov|github\.com\/.*\/workflows\/|actions\/workflows|star-history|komarev|visitor-badge|img\.shields|opencollective|buymeacoffee|ko-fi|patreon\.com|paypal\.com|contributors-img|contrib\.rocks|avatars\.githubusercontent\.com|hitcount|hits\.seeyoufarm|vercel\.com\/button|deploy-to-vercel)/i.test(u);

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

    const htmlUrl = meta.html_url || `https://github.com/${encOwner}/${encRepo}`;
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
      iconUrl: "",
      coverUrl: extractedShots[0] || `https://opengraph.githubassets.com/1/${encOwner}/${encRepo}`,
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
      forks: Number(meta.forks_count || 0),
      language: meta.language ? String(meta.language) : "",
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

function sniffImageMime(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  if (buf.subarray(0, 3).toString("ascii") === "GIF") return { mime: "image/gif", ext: "gif" };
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
    const res = await safeFetch(url, {
      method: "GET",
      timeoutMs: 14000,
      maxBytes: 16 * 1024 * 1024,
      maxRedirects: 3,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; HEIKA-Apps-Mirror/1.1; +https://heika.cloud)",
        Accept: "image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8",
      },
    });
    if (res.status < 200 || res.status >= 300) {
      res.close();
      return null;
    }
    const rawMime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (rawMime === "image/svg+xml" || rawMime === "text/xml" || rawMime === "application/xml" || rawMime.includes("svg")) {
      res.close();
      return null;
    }
    const rawBuf = await res.readBytes();
    if (!rawBuf.length || rawBuf.length > 16 * 1024 * 1024) return null;
    const headPreview = rawBuf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
    if (headPreview.includes("<svg") || headPreview.startsWith("<?xml")) return null;

    let finalBuf: Buffer = rawBuf;
    let finalMime = rawMime;
    let ext = ALLOWED_IMG_MIMES[rawMime];

    if (!ext) {
      const sniffed = sniffImageMime(rawBuf);
      if (sniffed) {
        finalMime = sniffed.mime;
        ext = sniffed.ext;
      } else if (rawMime === "image/avif") {
        finalBuf = await sharp(rawBuf, { limitInputPixels: 40_000_000 })
          .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 86 })
          .toBuffer();
        finalMime = "image/webp";
        ext = "webp";
      } else {
        return null;
      }
    }

    // 大于 4MB 的 GitHub 原图自动压成轻量 WebP，避免被体积阈值静默丢弃
    if (finalBuf.length > 4 * 1024 * 1024) {
      finalBuf = await sharp(finalBuf, { limitInputPixels: 40_000_000 })
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer();
      finalMime = "image/webp";
      ext = "webp";
      if (!finalBuf.length || finalBuf.length > 4 * 1024 * 1024) return null;
    }

    let width: number | null = null;
    let height: number | null = null;
    try {
      const meta = await sharp(finalBuf, { limitInputPixels: 40_000_000 }).metadata();
      width = meta.width ?? null;
      height = meta.height ?? null;
    } catch {
      /* ignore metadata read error */
    }

    // 严格匹配 SAFE_INTERNAL_MEDIA_PATH（<userId>/<uuid>.<ext>），禁止加 repost- 前缀
    const uploadId = crypto.randomUUID();
    const path = `${userId}/${uploadId}.${ext}`;
    const { error } = await admin.storage.from(POST_IMAGE_BUCKET).upload(path, finalBuf, {
      contentType: finalMime,
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) return null;

    // 必须同步登记 media_assets，否则发布页草稿预览与审核中心读取 /api/v1/media 会 404
    await upsertMediaAsset(admin, {
      userId,
      uploadId,
      storagePath: path,
      thumbnailPath: null,
      retinaPath: null,
      width,
      height,
      byteSize: finalBuf.length,
      mimeType: finalMime,
      checksum: sha256Hex(finalBuf),
      clientType: "apps-mirror",
    }).catch(() => undefined);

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
    purpose: "apps_repost",
    source: "apps_center",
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
  options: { useAi?: boolean; mirrorImages?: boolean; fetchImages?: boolean } = {},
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

  const shouldFetchImages = options.fetchImages !== false;
  const grabbedCover = data.coverUrl || `https://opengraph.githubassets.com/1/${parsed.owner}/${parsed.repo}`;
  const grabbedShots = Array.isArray(data.screenshots) ? [...data.screenshots] : [];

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

  // 头像/图标始终不自动抓取，由开发者自行上传
  data.iconUrl = "";
  data.mirroredImages = 0;
  data.skippedImages = 0;

  if (shouldFetchImages) {
    // 优先用服务端 sharp 合成黑卡暗色「杂志级信息卡」作为封面（零 Token 成本、不破图、替代白底 OpenGraph 卡片）
    const composedCardUrl = await renderAndUploadAppInfoCard(admin, userId, {
      repo: data.repo,
      name: data.name,
      tagline: data.tagline,
      license: data.license,
      versionName: data.versionName,
      stars: data.stars,
      forks: data.forks,
      language: data.language,
      features: data.features,
    });
    const fallbackCover = composedCardUrl || grabbedCover;
    data.coverUrl = fallbackCover;
    // 若仓库本身无真实截图，则将合成的信息卡也填入多图展示，避免「多图展示 0/8」
    const finalShots = grabbedShots.length > 0 ? grabbedShots.slice(0, 8) : [fallbackCover];
    data.screenshots = finalShots;

    const hasMdImage = /!\[[^\]]*\]\(https?:\/\/[^)\s]+\)|!\[[^\]]*\]\(\/api\/v1\/media\?[^)\s]+\)/i.test(data.description || "");
    if (!hasMdImage && finalShots.length > 0) {
      const previewUrls = finalShots.slice(0, 4);
      const mdGallery = previewUrls.map((u, idx) => `![界面预览 ${idx + 1}](${u})`).join("\n\n");
      data.description = `${(data.description || "").trim()}\n\n## 界面预览\n\n${mdGallery}`.trim().slice(0, 6000);
    }
  } else {
    data.coverUrl = "";
    data.screenshots = [];
    if (data.description) {
      data.description = data.description.replace(/!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\)/g, "").replace(/\n{3,}/g, "\n\n").trim();
    }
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
    const completion = await completeAiChat({
      purpose: "apps_changelog",
      source: "apps_center",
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
    const m = String(completion?.output || "").match(/\[[\s\S]*?\]/);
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

export type AiQuotaInfo = {
  limit: number;
  remaining: number;
  resetAt: string | null;
  unlimited: boolean;
};

const AI_HOURLY_LIMIT = 10;
const AI_WINDOW_MS = 60 * 60 * 1000;

export async function checkAndConsumeAiQuota(
  admin: AdminDb,
  userId: string,
  _feature = "ai",
): Promise<AiQuotaInfo> {
  const { data: profile } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (profile?.role === "admin") {
    return { limit: AI_HOURLY_LIMIT, remaining: 999, resetAt: null, unlimited: true };
  }

  const key = `ai_quota:${userId}`;
  const now = Date.now();
  const { data: row } = await admin.from("app_platform_settings").select("value").eq("key", key).maybeSingle();
  const rawList = Array.isArray((row?.value as { timestamps?: unknown[] } | null)?.timestamps)
    ? ((row?.value as { timestamps: unknown[] }).timestamps.map((x) => Number(x)).filter((n) => Number.isFinite(n)))
    : [];
  const active = rawList.filter((ts) => now - ts < AI_WINDOW_MS);

  if (active.length >= AI_HOURLY_LIMIT) {
    const oldest = Math.min(...active);
    const resetAt = new Date(oldest + AI_WINDOW_MS).toISOString();
    const waitMin = Math.max(1, Math.ceil((oldest + AI_WINDOW_MS - now) / 60000));
    throw new ApiError(429, `AI 生成已达本小时上限（${AI_HOURLY_LIMIT} 次/小时），请约 ${waitMin} 分钟后再试`);
  }

  active.push(now);
  await admin.from("app_platform_settings").upsert({
    key,
    value: { timestamps: active },
    updated_by: userId,
    updated_at: new Date(now).toISOString(),
  });
  const oldest = Math.min(...active);
  return {
    limit: AI_HOURLY_LIMIT,
    remaining: Math.max(0, AI_HOURLY_LIMIT - active.length),
    resetAt: new Date(oldest + AI_WINDOW_MS).toISOString(),
    unlimited: false,
  };
}

export type VisualPromptRow = {
  id: "icon" | "cover" | "scene" | "feature" | "ecosystem";
  label: string;
  aspectRatio: string;
  usage: string;
  prompt: string;
};

type VisualDomainProfile = {
  domainName: string;
  motif: string;
  iconObject: string;
  coverScene: string;
  detailScene: string;
  featureScene: string;
  ecosystemScene: string;
  darkPalette: string;
  lightPalette: string;
};

function detectVisualDomain(corpus: string): VisualDomainProfile {
  const c = corpus.toLowerCase();
  if (/音乐|播放|歌词|音频|播客|无损|声学|电台|music|player|audio|lyric|flac|spotify|podcast/.test(c)) {
    return {
      domainName: "音乐与声学",
      motif: "精雕光学玻璃声波环、阳极氧化铝声学棱镜与悬浮黑胶声场",
      iconObject: "一枚居中悬浮的极简光学玻璃播放棱镜与精密同心声波浮雕圆环",
      coverScene: "如苹果 AirPods Max 与小米旗舰声学发布会主视觉：悬浮的精雕玻璃声波雕塑与微距金属扬声纹理在柔和体积光中舒展，散发细腻声场涟漪",
      detailScene: "极简无边框桌面与移动端音乐播放界面悬浮在柔和景深空间中，呈现黑胶唱片封面光晕与流动的抽象声波光带，不出现杂乱细碎小字",
      featureScene: "三层错落悬浮的半透明磨砂玻璃声学卡片，分别以极简几何音轨、发光波形与唱片光圈演绎核心听感体验，光影通透高级",
      ecosystemScene: "手机、平板与笔记本电脑以克制优雅的建筑级俯拍视角协同陈列，屏幕泛出统一的柔光声波主视觉，展现跨平台无缝听音体验",
      darkPalette: "深邃午夜黑曜石底色，点缀温润琥珀金与深海蓝紫光学折射高光",
      lightPalette: "纯净暖雾银白与极浅云灰底色，点缀冰蓝与香槟钛金属柔和折射光晕",
    };
  }
  if (/笔记|写作|markdown|文档|阅读|知识|书签|日记|待办|清单|note|wiki|doc|book|read|journal|todo/.test(c)) {
    return {
      domainName: "知识与写作",
      motif: "建筑感哑光纸层叠、精工金属钢笔尖棱镜与温润磨砂玻璃卡片",
      iconObject: "一枚居中悬浮的极简几何折页书签与温润磨砂光学晶体组合符号",
      coverScene: "如苹果 iPad Pro 创作发布会主视觉：多层如建筑般精确排布的哑光磨砂卡片与一支极简拉丝钛金属光影笔触在柔光中悬浮，构图静谧克制",
      detailScene: "悬浮的无边框极简工作台画面，柔和呈现双栏结构化卡片与舒展留白韵律，以抽象线条与色块暗示清晰排版，杜绝乱码文字",
      featureScene: "多张错落悬浮的半透明知识卡片通过细腻银色丝光线彼此连接，形成优雅的灵感网络与结构层次，微距景深高级通透",
      ecosystemScene: "轻薄笔记本、平板与手机在极简建筑台面上以精准几何角度排列，屏幕统一呈现安静舒展的阅读与记录光影，尽显专业生产力气质",
      darkPalette: "沉静深炭石墨底色，点缀温润暖白微光与低饱和鼠尾草灰绿或淡琥珀高光",
      lightPalette: "温润象牙白与宣纸浅灰底色，点缀拉丝银灰与克制青瓷色细微光晕",
    };
  }
  if (/ai|agent|代码|开发|终端|github|cli|脚本|编程|调试|网关|server|code|dev|llm|prompt|skill|mcp/.test(c)) {
    return {
      domainName: "AI 与开发者工具",
      motif: "CNC 精雕钛金属模块魔方、高透光学棱镜与精密结构光束",
      iconObject: "一枚居中悬浮的 CNC 倒角钛金属与高透光学棱镜交错几何徽标",
      coverScene: "如苹果 M 系列芯片与小米澎湃 OS 发布会主视觉：精密阳极氧化钛金属核心模块悬浮于微距棚拍空间，柔和结构光穿过光学玻璃折射出细腻秩序感",
      detailScene: "极具克制美感的悬浮模块工作台构图，以深浅玻璃层级与清晰光点路径展现自动化任务流转与智能协作，拒绝杂乱字符与廉价赛博朋克",
      featureScene: "三个精密对齐的悬浮光学晶体节点由极细微光丝束串联，呈现高速响应、精准执行与模块化扩展的工业级视觉隐喻",
      ecosystemScene: "专业级桌面显示器、轻薄本与智能手机呈精准透视阵列排布，屏幕散发出克制统一的光学核心视觉，诠释跨端协同开发体验",
      darkPalette: "哑光深空钛灰与黑曜石底色，点缀克制冰川蓝与冷白金属边缘高光",
      lightPalette: "极简实验室雾白与浅钛银底色，点缀通透钴蓝光学折射与精钢拉丝质感",
    };
  }
  if (/摄影|修图|视频|剪辑|设计|画|滤镜|相册|图像|相机|photo|video|design|camera|render|edit/.test(c)) {
    return {
      domainName: "影像与视觉创作",
      motif: "徕卡级多层镀膜光学镜头组、通透三棱镜色散光晕与精密机械光圈",
      iconObject: "一枚居中悬浮的精密多叶片光学光圈与通透三棱镜折射晶体图标",
      coverScene: "如小米 Leica 影像旗舰与苹果 ProRAW 发布会主视觉：精密多层镀膜玻璃镜片在棚拍柔光下折射出克制而细腻的彩虹色散与高质感金属倒角",
      detailScene: "优雅悬浮的无边框画幅与极简调色色轮光环在纯净空间中展开，主体画面质感如电影胶片般通透，无杂乱按钮与文字",
      featureScene: "层层叠放的高透光学滤镜片与精密标尺光影以微距斜角悬浮，生动表达色彩校准、层次精修与高动态范围质感",
      ecosystemScene: "高色域专业显示器与旗舰智能手机并置陈列，屏幕展现一致的电影级明暗层次与光学通透感，尽显影像创作专业度",
      darkPalette: "深邃暗房曜黑底色，点缀克制光学三棱镜微弱彩虹折射与徕卡金属银灰",
      lightPalette: "画廊级纯净霜白底色，点缀柔和光学玻璃折射光晕与阳极氧化银灰",
    };
  }
  if (/网络|代理|同步|传输|下载|安全|隐私|加密|云|vpn|sync|cloud|net|proxy|shield/.test(c)) {
    return {
      domainName: "网络与安全传输",
      motif: "精密光纤晶体通道、阳极氧化铝几何盾形雕塑与柔和声呐光环",
      iconObject: "一枚居中悬浮的精雕阳极氧化金属流线盾形与光学玻璃核心符号",
      coverScene: "如苹果隐私保护与旗舰路由器发布会主视觉：通透光学玻璃构成的精密环状通道在棚拍柔光中悬浮，一道克制流畅的微光丝束优雅穿越中心",
      detailScene: "纯净空间中悬浮的极简连接拓扑与多层加密玻璃屏障，以清晰的几何秩序与微光流动传达高速、稳定与安心感，不出现杂乱文字",
      featureScene: "精密嵌套的双层磨砂玻璃安全舱与柔和脉冲光环以微距视角呈现，材质细腻如腕表蓝宝石玻璃与拉丝铝金属",
      ecosystemScene: "笔记本、平板与手机在极简暗影或浅色台面形成优雅弧线排列，一道柔和极细的光弧将设备无缝连接，凸显多端高速同步",
      darkPalette: "深邃午夜玄黑底色，点缀克制翡翠青绿与冷冽银白边缘高光",
      lightPalette: "纯净冰川浅灰白底色，点缀通透薄荷青光学玻璃与拉丝铝银质感",
    };
  }
  return {
    domainName: "旗舰数字效率",
    motif: "精工 CNC 阳极氧化铝几何雕塑、高透光学玻璃与棚拍柔和体积光",
    iconObject: "一枚居中悬浮的极简立体几何雕塑符号，兼具磨砂光学玻璃与精钢倒角质感",
    coverScene: "如苹果与小米旗舰新品发布会主视觉：极具辨识度的极简几何玻璃与金属雕塑居中略偏一侧悬浮，四周大面积纯净留白，棚拍顶侧柔光勾勒精密倒角高光",
    detailScene: "极简无边框数字界面形态优雅悬浮于浅景深棚拍空间，以干净的磨砂卡片层级与克制留白展示核心使用场景，避免细碎文字",
    featureScene: "三枚错落有致的半透明磨砂玻璃功能模块在柔和体积光中悬浮对齐，精准呈现清晰层次、流畅交互与工业级质感",
    ecosystemScene: "智能手机、平板与轻薄笔记本以建筑级精准透视陈列于极简台面，屏幕呈现和谐统一的柔光视觉语言，展现跨端一致体验",
    darkPalette: "深邃哑光黑曜石与深石墨底色，点缀克制香槟钛金或冰川银微光高光",
    lightPalette: "纯净苹果风磨砂雾白与浅银灰底色，点缀柔和冷银与低饱和单色光学折射",
  };
}

function sanitizeVisualPrompt(raw: string): string {
  return raw
    .replace(/HEIKA/gi, "")
    .replace(/黑卡/g, "")
    .replace(/#[0-9A-Fa-f]{3,8}/g, "")
    .replace(/[，,]\s*[，,]+/g, "，")
    .replace(/\s{2,}/g, " ")
    .replace(/[。\s]*背景[。.\s]*$/g, "。")
    .trim();
}

function buildFallbackVisualPrompts(
  name: string,
  tagline: string,
  description: string,
  category: string,
  features: string[],
  styleTone: "dark" | "light",
): VisualPromptRow[] {
  const safeName = name.trim() || "软件应用";
  const safeTag = tagline.trim() || "简洁高效的现代数字工具";
  const feat1 = features[0]?.trim() || safeTag;
  const feat2 = features[1]?.trim() || "极简高效体验";
  const feat3 = features[2]?.trim() || "多端流畅协同";
  const profile = detectVisualDomain(`${safeName} ${safeTag} ${description} ${category} ${features.join(" ")}`);
  const palette = styleTone === "light" ? profile.lightPalette : profile.darkPalette;
  const iconFinish =
    styleTone === "light"
      ? "苹果与小米旗舰发布会画廊级棚拍布光，柔和顶部漫反射自然光，拉丝钛铝与高透磨砂光学玻璃微距质感，大面积纯净留白，8K 产品级渲染，图标内不堆砌杂乱小字与水印"
      : "苹果与小米旗舰新品发布会棚拍级布光，单侧柔和轮廓光与精密倒角高光，CNC 阳极氧化金属与高透磨砂玻璃微距质感，大面积克制留白，8K 产品级渲染，图标内不堆砌杂乱小字与水印";
  const posterFinish =
    styleTone === "light"
      ? "苹果与小米官网旗舰新品宣传海报级质感，采用极简高级中文无衬线大标题与清晰副标题直接融入留白区域排版，字体锐利端正无错别字无乱码，画廊级顶部漫反射自然光，拉丝铝与磨砂光学玻璃微距材质，8K 商业海报直出效果"
      : "苹果与小米旗舰新品发布会官方宣传海报级质感，采用极简高级中文无衬线大标题与克制副标题直接融入画面留白区排版，字形清晰准确无乱码无水印，棚拍级轮廓光与高透磨砂玻璃微距材质，8K 商业海报直出效果";

  return [
    {
      id: "icon",
      label: "应用图标",
      aspectRatio: "1:1",
      usage: "上传至应用图标",
      prompt: `1:1 正方形旗舰应用图标设计，主题契合「${safeName}」（${safeTag}）：${profile.iconObject}，四周预留标准圆角安全边距，视觉重心稳固凝练。配色与材质：${palette}；${iconFinish}。`,
    },
    {
      id: "cover",
      label: "封面头图",
      aspectRatio: "16:9",
      usage: "上传至应用封面",
      prompt: `16:9 横幅旗舰新品宣传主视觉海报（Key Visual），为「${safeName}」打造可直接发布的大图：右侧呈现${profile.coverScene}，左侧大面积纯净留白区域直接清晰排版白色/高对比无衬线主标题「${safeName}」与副标题「${safeTag}」，层级克制高级。配色与材质：${palette}；${posterFinish}。`,
    },
    {
      id: "scene",
      label: "详情轮播 1 · 核心场景",
      aspectRatio: "16:9",
      usage: "上传至详情截图 1",
      prompt: `16:9 横幅产品详情宣传海报，展示「${safeName}」的核心使用体验：画面主体为${profile.detailScene}，上方或左侧留白区直接精准排版极简标题「${feat1}」与辅助短句「${safeTag}」，整体如科技旗舰官网首屏直出。配色与材质：${palette}；${posterFinish}。`,
    },
    {
      id: "feature",
      label: "详情轮播 2 · 功能亮点",
      aspectRatio: "16:9",
      usage: "上传至详情截图 2",
      prompt: `16:9 横幅核心卖点宣传海报，围绕「${safeName}」构建：画面呈现${profile.featureScene}，在对应留白或极简磨砂标签上直接清晰印出核心卖点标题「${feat1}」「${feat2}」「${feat3}」，排版利落对齐、直接可当成品详情图使用。配色与材质：${palette}；${posterFinish}。`,
    },
    {
      id: "ecosystem",
      label: "详情轮播 3 · 多端质感",
      aspectRatio: "16:9",
      usage: "上传至详情截图 3",
      prompt: `16:9 横幅多端体验收官宣传海报，展现「${safeName}」的高端日常氛围：画面呈现${profile.ecosystemScene}，顶部留白区直接排版极简发布会金句主标题「${safeName} · 全端静享」与小字副标「${feat3}」，构图克制大气。配色与材质：${palette}；${posterFinish}。`,
    },
  ];
}

export async function generateVisualPrompts(input: {
  name: string;
  tagline: string;
  description?: string;
  category?: string;
  features?: string[];
  versionName?: string;
  changelog?: string;
  styleTone?: "dark" | "light";
}): Promise<{ prompts: VisualPromptRow[]; styleTone: "dark" | "light"; source: "ai" | "template" }> {
  const styleTone = input.styleTone === "light" ? "light" : "dark";
  const features = Array.isArray(input.features) ? input.features.filter(Boolean).slice(0, 6) : [];
  const description = String(input.description || "").trim().slice(0, 800);
  const category = String(input.category || "").trim().slice(0, 40);
  const versionName = String(input.versionName || "").trim().slice(0, 24);
  const changelog = String(input.changelog || "").trim().slice(0, 400);
  const fallbackAll = buildFallbackVisualPrompts(input.name, input.tagline, description, category, features, styleTone);
  // 精简为 1 套 3 张最核心视觉（图标 + 封面头图 + 核心场景/更新亮点），大幅降低 Token 消耗
  const coreFallback = fallbackAll.filter((r) => r.id === "icon" || r.id === "cover" || r.id === "scene");
  try {
    const toneDesc =
      styleTone === "light"
        ? "浅色纯净画廊风（磨砂雾白/浅银灰底、柔和自然光、拉丝铝与光学玻璃）"
        : "深色旗舰发布会风（深邃黑曜石底、单侧轮廓柔光、CNC 阳极氧化金属与磨砂玻璃）";
    const versionBlock = versionName || changelog
      ? `\n当前版本：${versionName || "未指定"}\n更新亮点：${changelog || "无"}`
      : "";
    const completion = await completeAiChat({
      purpose: "apps_visual_prompts",
      source: "apps_center",
      messages: [
        {
          role: "system",
          content: `你是资深软件品牌视觉总监。请严格依据当前项目的真实领域、核心功能和最新更新内容，生成 1 套精炼的 3 条中文生图提示词（直接复制即可出图，无需后期 P 字）：
1. icon（1:1 应用图标）：纯粹高级的图形徽标，无杂乱小字。
2. cover（16:9 封面主视觉海报）：画面留白区直接排版主标题（应用名）与一句精准副标题。
3. scene（16:9 详情核心海报）：若提供了当前版本/更新亮点，请围绕本次新功能或核心场景提炼一句海报主标题与 2 个短标签。

约束：
- 必须紧扣项目真实内容与最新更新，禁止套用空泛模板；不同项目要有不同的视觉隐喻与点缀配色。
- 封面和详情图需用引号写明要渲染的准确中文短句，字数精炼、无错别字无乱码无水印。
- 基调：${toneDesc}。禁止出现平台名（HEIKA、黑卡）和十六进制色号。
- 每条 80–125 字，只返回合法 JSON 对象：{"icon":"...","cover":"...","scene":"..."}`,
        },
        {
          role: "user",
          content: `应用名称：${input.name}
所属分类：${category || "未指定"}
一句话定位：${input.tagline || "无"}
核心功能：${features.join("、") || "无"}
应用介绍：${description || "无"}${versionBlock}`,
        },
      ],
      temperature: 0.6,
      maxTokens: 760,
      jsonObject: true,
    });
    const rawOut = String(completion?.output || "");
    const m = rawOut.match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]) as Partial<Record<VisualPromptRow["id"], string>>;
      const keys: VisualPromptRow["id"][] = ["icon", "cover", "scene"];
      const validCount = keys.filter((k) => typeof parsed[k] === "string" && parsed[k]!.trim().length >= 20).length;
      if (validCount >= 2) {
        return {
          styleTone,
          source: "ai",
          prompts: coreFallback.map((row) => {
            const candidate = typeof parsed[row.id] === "string" ? sanitizeVisualPrompt(parsed[row.id]!) : "";
            return candidate.length >= 20 ? { ...row, prompt: candidate } : row;
          }),
        };
      }
    }
  } catch {
    // 静默降级为精简领域定制模板
  }
  return { prompts: coreFallback, styleTone, source: "template" };
}

export async function generateColdStartPostDraft(input: {
  name: string;
  tagline: string;
  description?: string;
}): Promise<{ title: string; content: string }> {
  const safeName = input.name.trim() || "新应用";
  const safeTag = input.tagline.trim() || "简洁实用的效率工具";
  const fallbackTitle = `${safeName}：${safeTag.slice(0, 22)}`;
  const fallbackContent = `${safeTag}\n\n目前已在黑卡应用中心上架，欢迎体验并在评论区反馈使用感受。`;
  try {
    const completion = await completeAiChat({
      purpose: "apps_cold_start",
      source: "apps_center",
      messages: [
        {
          role: "system",
          content: '你是黑卡社区编辑。请根据应用信息写一篇克制、自然、无营销腔的社区介绍帖草稿。只返回 JSON：{"title":"...","content":"..."}，标题不超过 26 字，正文 80–160 字。',
        },
        {
          role: "user",
          content: `应用名：${safeName}
简介：${safeTag}
详情：${String(input.description || "").slice(0, 800)}`,
        },
      ],
      temperature: 0.4,
      maxTokens: 360,
      jsonObject: true,
    });
    const m = String(completion?.output || "").match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]) as { title?: string; content?: string };
      if (parsed.title?.trim() && parsed.content?.trim()) {
        return { title: parsed.title.trim().slice(0, 40), content: parsed.content.trim().slice(0, 600) };
      }
    }
  } catch {
    // fallback
  }
  return { title: fallbackTitle, content: fallbackContent };
}
