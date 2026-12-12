import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

/**
 * 黑卡月度数据卡片（#14）+ 黑卡币任务与开发者激励闭环（#15）
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const admin = adminClient();
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const [acqRes, reviewRes, devRes, recallRes] = await Promise.all([
      admin.from("app_acquisitions").select("id,app_id,created_at").eq("user_id", user!.id).gte("created_at", monthStart),
      admin.from("app_reviews").select("id,rating,created_at").eq("user_id", user!.id).gte("created_at", monthStart),
      admin.from("developers").select("id,display_name,verified").eq("user_id", user!.id).maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", "app_emergency_recalls").maybeSingle(),
    ]);

    const monthlyAcquisitions = (acqRes.data || []).length;
    const monthlyReviews = (reviewRes.data || []).length;
    const isDeveloper = Boolean(devRes.data?.id);

    const tasks = [
      {
        id: "task-review",
        title: "撰写 1 篇结构化应用评测",
        rewardCoins: 15,
        progress: Math.min(1, monthlyReviews),
        target: 1,
        completed: monthlyReviews >= 1,
        href: "/apps/discover",
      },
      {
        id: "task-explore",
        title: "本月体验并获取 3 款精选应用",
        rewardCoins: 20,
        progress: Math.min(3, monthlyAcquisitions),
        target: 3,
        completed: monthlyAcquisitions >= 3,
        href: "/apps",
      },
      {
        id: "task-dev",
        title: isDeveloper ? "维护开源应用并更新版本校验码" : "入驻黑卡开发者中心",
        rewardCoins: 50,
        progress: isDeveloper ? 1 : 0,
        target: 1,
        completed: isDeveloper,
        href: "/apps/developer",
      },
    ];

    const recalls = Array.isArray((recallRes.data?.value as { items?: unknown } | null)?.items)
      ? ((recallRes.data?.value as { items: { appId: string; appName: string; reason: string; createdAt: string }[] }).items).slice(0, 3)
      : [];

    return {
      monthLabel: `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`,
      monthlyAcquisitions,
      monthlyReviews,
      earnedPotentialCoins: tasks.filter((t) => t.completed).reduce((s, t) => s + t.rewardCoins, 0),
      totalRewardCoins: tasks.reduce((s, t) => s + t.rewardCoins, 0),
      tasks,
      activeRecalls: recalls,
    };
  });
}
