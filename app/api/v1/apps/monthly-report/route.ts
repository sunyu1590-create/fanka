import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { normalizeCampaignConfig } from "@/lib/apps-monthly-campaign";
import { grantGiftCoins } from "@/lib/server/welfare";

export const dynamic = "force-dynamic";

async function loadMonthlyState(userId: string) {
  const admin = adminClient();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const [acqRes, reviewRes, devRes, recallRes, campaignRes, claimsRes, walletRes] = await Promise.all([
    admin.from("app_acquisitions").select("id,app_id,created_at").eq("user_id", userId).gte("created_at", monthStart),
    admin.from("app_reviews").select("id,rating,created_at").eq("user_id", userId).gte("created_at", monthStart),
    admin.from("developers").select("id,display_name,verified").eq("user_id", userId).maybeSingle(),
    admin.from("app_platform_settings").select("value").eq("key", "app_emergency_recalls").maybeSingle(),
    admin.from("app_platform_settings").select("value").eq("key", "apps_monthly_campaign").maybeSingle(),
    admin.from("welfare_claims").select("period_key,reward_coins,created_at").eq("user_id", userId).eq("claim_type", "apps_campaign_task"),
    admin.from("store_wallet_accounts").select("paid_points,gift_points").eq("user_id", userId).maybeSingle(),
  ]);

  const monthlyAcquisitions = (acqRes.data || []).length;
  const monthlyReviews = (reviewRes.data || []).length;
  const isDeveloper = Boolean(devRes.data?.id);
  const campaign = normalizeCampaignConfig(campaignRes.data?.value, now);
  const claimedSet = new Set((claimsRes.data || []).map((r) => String(r.period_key)));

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
    const periodKey = `${campaign.campaignId}:${cfg.id}`;
    const completed = rawVal >= cfg.target;
    const claimed = claimedSet.has(periodKey);
    return {
      id: cfg.id,
      periodKey,
      title: displayTitle,
      rewardCoins: cfg.rewardCoins,
      progress,
      target: cfg.target,
      completed,
      claimed,
      href: cfg.href,
    };
  });

  const recalls = Array.isArray((recallRes.data?.value as { items?: unknown } | null)?.items)
    ? ((recallRes.data?.value as { items: { appId: string; appName: string; reason: string; createdAt: string }[] }).items).slice(0, 3)
    : [];

  const paidPoints = Number(walletRes.data?.paid_points || 0);
  const giftPoints = Number(walletRes.data?.gift_points || 0);

  return {
    enabled: campaign.enabled,
    campaignId: campaign.campaignId,
    monthLabel: campaign.monthLabel,
    title: campaign.title,
    subtitle: campaign.subtitle,
    monthlyAcquisitions,
    monthlyReviews,
    earnedPotentialCoins: tasks.filter((t) => t.completed).reduce((s, t) => s + t.rewardCoins, 0),
    claimedCoins: tasks.filter((t) => t.claimed).reduce((s, t) => s + t.rewardCoins, 0),
    unclaimedCoins: tasks.filter((t) => t.completed && !t.claimed).reduce((s, t) => s + t.rewardCoins, 0),
    totalRewardCoins: tasks.reduce((s, t) => s + t.rewardCoins, 0),
    wallet: {
      paidPoints,
      giftPoints,
      totalPoints: paidPoints + giftPoints,
    },
    tasks,
    activeRecalls: recalls,
  };
}

/**
 * 黑卡月度数据卡片（#14）+ 管理员可配置黑卡生态激励活动（#15）
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    return loadMonthlyState(user!.id);
  });
}

/**
 * 真实领取已达成的月度生态任务黑卡币奖励，写入 store_wallet_accounts.gift_points 与 store_ledger 流水。
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const taskId = typeof body.taskId === "string" ? body.taskId.trim() : "";
    const claimAll = Boolean(body.claimAll);

    const state = await loadMonthlyState(user!.id);
    if (!state.enabled) throw new ApiError(400, "当前月度激励活动暂未开启");

    const targets = claimAll
      ? state.tasks.filter((t) => t.completed && !t.claimed && t.rewardCoins > 0)
      : state.tasks.filter((t) => t.id === taskId);

    if (!targets.length) {
      throw new ApiError(400, claimAll ? "暂无待领取的已达成任务奖励" : "未找到对应的激励任务");
    }

    const admin = adminClient();
    let totalGranted = 0;
    const claimedIds: string[] = [];

    for (const task of targets) {
      if (!task.completed) {
        if (!claimAll) throw new ApiError(400, "该任务尚未达成，完成后即可领取");
        continue;
      }
      if (task.claimed) {
        if (!claimAll) throw new ApiError(409, "该任务奖励已入账，请勿重复领取");
        continue;
      }
      if (task.rewardCoins <= 0) continue;

      const { error: insErr } = await admin.from("welfare_claims").insert({
        user_id: user!.id,
        claim_type: "apps_campaign_task",
        period_key: task.periodKey,
        reward_coins: task.rewardCoins,
        reward_pro_days: 0,
        meta: { campaignId: state.campaignId, taskId: task.id, title: task.title },
      });
      if (insErr) {
        if (insErr.code === "23505") continue;
        dbError(insErr);
      }

      await grantGiftCoins({
        userId: user!.id,
        coins: task.rewardCoins,
        kind: "apps_campaign_reward",
        refType: "apps_campaign",
        refId: task.periodKey,
        idempotencyKey: `apps_camp:${user!.id}:${task.periodKey}`,
        note: `应用中心激励 · ${task.title}`,
      });
      totalGranted += task.rewardCoins;
      claimedIds.push(task.id);
    }

    const updated = await loadMonthlyState(user!.id);
    return {
      grantedCoins: totalGranted,
      claimedIds,
      report: updated,
    };
  });
}
