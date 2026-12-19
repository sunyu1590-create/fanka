import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export type MonthlyCampaignTaskConfig = {
  id: string;
  metric: "reviews" | "acquisitions" | "developer";
  title: string;
  target: number;
  rewardCoins: number;
  href: string;
};

export type MonthlyCampaignConfig = {
  enabled: boolean;
  campaignId: string;
  monthLabel: string;
  title: string;
  subtitle: string;
  tasks: MonthlyCampaignTaskConfig[];
};

export function defaultMonthlyCampaign(now = new Date()): MonthlyCampaignConfig {
  const monthLabel = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`;
  const campaignId = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return {
    enabled: true,
    campaignId,
    monthLabel,
    title: `${monthLabel} · 黑卡生态足迹与激励`,
    subtitle: "完成本月生态互动任务，解锁黑卡币激励",
    tasks: [
      {
        id: "task-review",
        metric: "reviews",
        title: "撰写 1 篇结构化应用评测",
        target: 1,
        rewardCoins: 15,
        href: "/apps/discover",
      },
      {
        id: "task-explore",
        metric: "acquisitions",
        title: "本月体验并获取 3 款精选应用",
        target: 3,
        rewardCoins: 20,
        href: "/apps",
      },
      {
        id: "task-dev",
        metric: "developer",
        title: "入驻黑卡开发者中心",
        target: 1,
        rewardCoins: 50,
        href: "/apps/developer",
      },
    ],
  };
}

export function normalizeCampaignConfig(raw: unknown, now = new Date()): MonthlyCampaignConfig {
  const def = defaultMonthlyCampaign(now);
  if (!raw || typeof raw !== "object") return def;
  const obj = raw as Record<string, unknown>;
  const enabled = obj.enabled === undefined ? true : Boolean(obj.enabled);
  const campaignId = String(obj.campaignId || def.campaignId).trim().slice(0, 40) || def.campaignId;
  const monthLabel = String(obj.monthLabel || def.monthLabel).trim().slice(0, 32) || def.monthLabel;
  const title = String(obj.title || `${monthLabel} · 黑卡生态足迹与激励`).trim().slice(0, 80) || def.title;
  const subtitle = String(obj.subtitle ?? def.subtitle).trim().slice(0, 140);
  const rawTasks = Array.isArray(obj.tasks) ? obj.tasks : def.tasks;
  const tasks: MonthlyCampaignTaskConfig[] = rawTasks
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .slice(0, 8)
    .map((t, idx) => {
      const m = String(t.metric || "acquisitions");
      const metric: "reviews" | "acquisitions" | "developer" =
        m === "reviews" || m === "developer" ? m : "acquisitions";
      const safeHref = String(t.href || (metric === "reviews" ? "/apps/discover" : metric === "developer" ? "/apps/developer" : "/apps")).trim();
      return {
        id: String(t.id || `task-${idx + 1}`).trim().slice(0, 40) || `task-${idx + 1}`,
        metric,
        title: String(t.title || "完成生态任务").trim().slice(0, 60) || "完成生态任务",
        target: Math.max(1, Math.min(999, Math.floor(Number(t.target || 1)))),
        rewardCoins: Math.max(0, Math.min(99999, Math.floor(Number(t.rewardCoins || 0)))),
        href: safeHref.startsWith("/") ? safeHref : "/apps",
      };
    });
  return {
    enabled,
    campaignId,
    monthLabel,
    title,
    subtitle,
    tasks: tasks.length > 0 ? tasks : def.tasks,
  };
}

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
