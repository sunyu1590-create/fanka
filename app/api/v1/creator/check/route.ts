import { NextRequest } from "next/server";
import { context, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { readUserMfaConfigVersioned } from "@/lib/server/security-center";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type CheckStatus = "pass" | "warn" | "fail";

type CheckItem = {
  id: string;
  category: string;
  title: string;
  status: CheckStatus;
  detail: string;
  actionLabel?: string;
  actionHref?: string;
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const admin = adminClient();
    const checks: CheckItem[] = [];
    let score = 100;

    const since30d = new Date(Date.now() - 30 * 86400 * 1000).toISOString();

    const [profileRes, restrictionsRes, hiddenPostsRes, recentPublishedRes, badgesRes] = await Promise.all([
      admin
        .from("profiles")
        .select("nickname,bio,avatar_url")
        .eq("id", user!.id)
        .maybeSingle(),
      admin
        .from("account_ability_restrictions")
        .select("ability,reason,until")
        .eq("user_id", user!.id)
        .eq("active", true),
      admin
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", user!.id)
        .eq("status", "hidden")
        .gte("updated_at", since30d),
      admin
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", user!.id)
        .eq("status", "published")
        .gte("created_at", since30d),
      admin
        .from("user_badge_awards")
        .select("id,revoked_at,profile_badge_types(slug,label)")
        .eq("user_id", user!.id)
        .is("revoked_at", null),
    ]);

    // 1. Account restrictions
    const activeRestrictions = (!restrictionsRes.error && restrictionsRes.data)
      ? restrictionsRes.data.filter((r) => !r.until || Date.parse(String(r.until)) > Date.now())
      : [];

    if (activeRestrictions.length > 0) {
      const hasHard = activeRestrictions.some((r) => r.ability === "login" || r.ability === "publish");
      score -= hasHard ? 35 : 20;
      checks.push({
        id: "account_restrictions",
        category: "账号安全",
        title: "账号能力状态",
        status: hasHard ? "fail" : "warn",
        detail: `当前存在 ${activeRestrictions.length} 项生效中的能力限制：${activeRestrictions.map((r) => r.ability).join("、")}`,
        actionLabel: "前往申诉/帮助",
        actionHref: "/settings",
      });
    } else {
      checks.push({
        id: "account_restrictions",
        category: "账号安全",
        title: "账号能力状态",
        status: "pass",
        detail: "账号无封禁或限制记录，可正常投稿与互动",
      });
    }

    // 2. Recent hidden/rejected posts
    const hiddenCount = (!hiddenPostsRes.error && typeof hiddenPostsRes.count === "number") ? hiddenPostsRes.count : 0;
    if (hiddenCount > 0) {
      score -= Math.min(20, hiddenCount * 8);
      checks.push({
        id: "recent_rejections",
        category: "内容合规",
        title: "近 30 天下架/退回作品",
        status: hiddenCount >= 2 ? "fail" : "warn",
        detail: `近 30 天有 ${hiddenCount} 篇内容被隐藏或退回，请检查内容规范`,
        actionLabel: "查看作品管理",
        actionHref: "/creator?tab=works",
      });
    } else {
      checks.push({
        id: "recent_rejections",
        category: "内容合规",
        title: "近 30 天下架/退回作品",
        status: "pass",
        detail: "近 30 天无下架或退回作品，合规表现良好",
      });
    }

    // 3. MFA status
    let mfaEnabled = false;
    try {
      const { config } = await readUserMfaConfigVersioned(user!.id);
      mfaEnabled = Boolean(config.methods.totp && config.totpSecret);
    } catch {
      mfaEnabled = false;
    }

    if (mfaEnabled) {
      checks.push({
        id: "mfa_status",
        category: "账号安全",
        title: "双重验证 (MFA)",
        status: "pass",
        detail: "已开启认证器动态码保护",
      });
    } else {
      score -= 10;
      checks.push({
        id: "mfa_status",
        category: "账号安全",
        title: "双重验证 (MFA)",
        status: "warn",
        detail: "建议开启认证器双重验证以保护创作账号",
        actionLabel: "去开启",
        actionHref: "/settings?tab=security",
      });
    }

    // 4. Certification badge
    let certLabel: string | null = null;
    if (!badgesRes.error && badgesRes.data) {
      for (const row of badgesRes.data) {
        const badge = row.profile_badge_types as { slug?: string; label?: string } | { slug?: string; label?: string }[] | null;
        const b = Array.isArray(badge) ? badge[0] : badge;
        if (b?.label && (b.slug?.includes("certified") || b.slug?.includes("official"))) {
          certLabel = b.label;
          break;
        }
      }
    }

    if (certLabel) {
      checks.push({
        id: "certification",
        category: "创作者身份",
        title: "创作者认证",
        status: "pass",
        detail: `已获得「${certLabel}」标识`,
      });
    } else {
      score -= 5;
      checks.push({
        id: "certification",
        category: "创作者身份",
        title: "创作者认证",
        status: "warn",
        detail: "尚未获得认证标识，持续高质量创作可提升获得概率",
      });
    }

    // 5. Profile completeness
    const profile = profileRes.data as { nickname?: string; bio?: string; avatar_url?: string } | null;
    const hasAvatar = Boolean(profile?.avatar_url?.trim());
    const hasBio = Boolean(profile?.bio?.trim() && profile.bio.trim().length >= 8);
    if (hasAvatar && hasBio) {
      checks.push({
        id: "profile_completeness",
        category: "创作者身份",
        title: "资料完整度",
        status: "pass",
        detail: "头像与个人简介均已完善",
      });
    } else {
      score -= 10;
      const missing: string[] = [];
      if (!hasAvatar) missing.push("头像");
      if (!hasBio) missing.push("个人简介（建议不少于 8 字）");
      checks.push({
        id: "profile_completeness",
        category: "创作者身份",
        title: "资料完整度",
        status: "warn",
        detail: `缺少：${missing.join("、")}`,
        actionLabel: "完善资料",
        actionHref: "/settings?tab=profile",
      });
    }

    // 6. Recent publish cadence
    const published30d = (!recentPublishedRes.error && typeof recentPublishedRes.count === "number")
      ? recentPublishedRes.count
      : 0;
    if (published30d >= 2) {
      checks.push({
        id: "publish_cadence",
        category: "内容活跃度",
        title: "近期发布频率",
        status: "pass",
        detail: `近 30 天已发布 ${published30d} 篇作品，节奏稳定`,
      });
    } else if (published30d === 1) {
      checks.push({
        id: "publish_cadence",
        category: "内容活跃度",
        title: "近期发布频率",
        status: "warn",
        detail: "近 30 天仅发布 1 篇作品，保持双周更新有助于粉丝留存",
        actionLabel: "去发布",
        actionHref: "/publish",
      });
    } else {
      score -= 5;
      checks.push({
        id: "publish_cadence",
        category: "内容活跃度",
        title: "近期发布频率",
        status: "warn",
        detail: "近 30 天尚未发布新作品",
        actionLabel: "去创作",
        actionHref: "/publish",
      });
    }

    score = Math.max(0, Math.min(100, score));
    const status: CheckStatus = score >= 85 ? "pass" : score >= 60 ? "warn" : "fail";
    const summary =
      status === "pass"
        ? "账号状态健康，可安心持续创作"
        : status === "warn"
          ? "存在少量待优化项，完善后有助于提升账号安全与分发表现"
          : "存在需优先处理的风险项，请及时排查";

    return { score, status, summary, checks };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    await context(req, true);
    const body = await jsonBody(req);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const content = typeof body.body === "string" ? body.body.trim() : "";
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      : [];
    const hasCover = Boolean(body.hasCover);
    const isVideo = Boolean(body.isVideo);

    const checks: CheckItem[] = [];
    let score = 100;

    // 1. Title length (ideal 6-40)
    const titleLen = [...title].length;
    if (titleLen === 0) {
      score -= 25;
      checks.push({
        id: "title_length",
        category: "标题",
        title: "标题长度",
        status: "fail",
        detail: "请填写标题，建议 6–40 字",
      });
    } else if (titleLen < 6 || titleLen > 40) {
      score -= 10;
      checks.push({
        id: "title_length",
        category: "标题",
        title: "标题长度",
        status: "warn",
        detail: `当前 ${titleLen} 字，建议控制在 6–40 字以提升信息密度与点击率`,
      });
    } else {
      checks.push({
        id: "title_length",
        category: "标题",
        title: "标题长度",
        status: "pass",
        detail: `当前 ${titleLen} 字，长度适中`,
      });
    }

    // 2. Body depth
    const bodyLen = [...content].length;
    if (bodyLen === 0) {
      score -= 20;
      checks.push({
        id: "body_depth",
        category: "正文",
        title: "正文内容深度",
        status: "fail",
        detail: "正文为空，请补充核心观点或背景说明",
      });
    } else if (bodyLen < 40) {
      score -= 10;
      checks.push({
        id: "body_depth",
        category: "正文",
        title: "正文内容深度",
        status: "warn",
        detail: `当前 ${bodyLen} 字，适当补充细节更容易获得收藏与讨论`,
      });
    } else {
      checks.push({
        id: "body_depth",
        category: "正文",
        title: "正文内容深度",
        status: "pass",
        detail: `当前 ${bodyLen} 字，信息量充足`,
      });
    }

    // 3. Tag count (ideal 2-5)
    if (tags.length === 0) {
      score -= 15;
      checks.push({
        id: "tag_count",
        category: "标签",
        title: "话题标签数量",
        status: "warn",
        detail: "尚未添加标签，建议添加 2–5 个相关标签帮助精准分发",
      });
    } else if (tags.length === 1 || tags.length > 5) {
      score -= 5;
      checks.push({
        id: "tag_count",
        category: "标签",
        title: "话题标签数量",
        status: "warn",
        detail: `当前 ${tags.length} 个标签，建议 2–5 个效果最佳`,
      });
    } else {
      checks.push({
        id: "tag_count",
        category: "标签",
        title: "话题标签数量",
        status: "pass",
        detail: `当前 ${tags.length} 个标签，配置合理`,
      });
    }

    // 4. Cover presence
    if (!hasCover) {
      score -= 15;
      checks.push({
        id: "cover",
        category: "视觉",
        title: "封面图片",
        status: "warn",
        detail: "未检测到封面图，清晰的封面能显著提升卡片打开率",
      });
    } else {
      checks.push({
        id: "cover",
        category: "视觉",
        title: "封面图片",
        status: "pass",
        detail: "已配置封面图片",
      });
    }

    // 5. Video hint
    if (isVideo) {
      checks.push({
        id: "video_hint",
        category: "视觉",
        title: "视频内容提示",
        status: "pass",
        detail: "建议前 3 秒直接切入主题，并保持画面清晰以提升完播率",
      });
    }

    // 6. Spam / prohibited heuristics
    const combined = `${title}\n${content}`;
    const hasRepeatPunct = /[!?！？。，,.]{4,}/.test(combined);
    const hasExternalLink = /https?:\/\/\S+/i.test(combined);
    if (hasRepeatPunct) {
      score -= 10;
      checks.push({
        id: "punctuation_spam",
        category: "合规",
        title: "重复标点检测",
        status: "warn",
        detail: "检测到连续重复标点，建议精简表达以提升阅读质感",
      });
    }
    if (hasExternalLink) {
      score -= 5;
      checks.push({
        id: "external_link",
        category: "合规",
        title: "外链提示",
        status: "warn",
        detail: "正文中包含外部链接，请确认链接安全且符合社区规范",
      });
    }
    if (!hasRepeatPunct && !hasExternalLink) {
      checks.push({
        id: "spam_patterns",
        category: "合规",
        title: "表达与链接规范",
        status: "pass",
        detail: "未检测到异常重复标点或外链风险",
      });
    }

    score = Math.max(0, Math.min(100, score));
    const level: CheckStatus = score >= 85 ? "pass" : score >= 60 ? "warn" : "fail";
    return { score, level, checks };
  });
}
