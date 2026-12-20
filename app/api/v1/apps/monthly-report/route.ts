import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { normalizeCampaignConfig } from "@/lib/apps-monthly-campaign";

export const dynamic = "force-dynamic";

/**
 * 黑卡月度数据卡片（#14）+ 管理员可配置黑卡生态激励活动（#15）
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const admin = adminClient();
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const [acqRes, reviewRes, devRes, recallRes, campaignRes] = await Promise.all([
      admin.from("app_acquisitions").select("id,app_id,created_at").eq("user_id", user!.id).gte("created_at", monthStart),
      admin.from("app_reviews").select("id,rating,created_at").eq("user_id", user!.id).gte("created_at", monthStart),
      admin.from("developers").select("id,display_name,verified").eq("user_id", user!.id).maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", "app_emergency_recalls").maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", "apps_monthly_campaign").maybeSingle(),
    ]);

    const monthlyAcquisitions = (acqRes.data || []).length;
    const monthlyReviews = (reviewRes.data || []).length;
    const isDeveloper = Boolean(devRes.data?.id);
    const campaign = normalizeCampaignConfig(campaignRes.data?.value, now);

    const tasks = campaign.tasks.map((cfg) => {
      const rawVal =
        cfg.metric === "reviews"
          ? monthlyReviews
          : cfg.metric === "developer"
            ? (isDeveloper ? 1 : 0)
            : monthlyAcquisitions;
      const progress = Math.min(cfg.target, rawVal);
      const displayTitle =
        cfg.metric === "developer" && isDeveloper && cfg.title === "入驻黑卡开发者中心"
          ? "维护开源应用并更新版本校验码"
          : cfg.title;
      return {
        id: cfg.id,
        title: displayTitle,
        rewardCoins: cfg.rewardCoins,
        progress,
        target: cfg.target,
        completed: rawVal >= cfg.target,
        href: cfg.href,
      };
    });

    const recalls = Array.isArray((recallRes.data?.value as { items?: unknown } | null)?.items)
      ? ((recallRes.data?.value as { items: { appId: string; appName: string; reason: string; createdAt: string }[] }).items).slice(0, 3)
      : [];

    return {
      enabled: campaign.enabled,
      campaignId: campaign.campaignId,
      monthLabel: campaign.monthLabel,
      title: campaign.title,
      subtitle: campaign.subtitle,
      monthlyAcquisitions,
      monthlyReviews,
      earnedPotentialCoins: tasks.filter((t) => t.completed).reduce((s, t) => s + t.rewardCoins, 0),
      totalRewardCoins: tasks.reduce((s, t) => s + t.rewardCoins, 0),
      tasks,
      activeRecalls: recalls,
    };
  });
}
