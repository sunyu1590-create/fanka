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
