import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  ensureReferralCode,
  getBjIsoWeekKey,
  getRecentBjWeekKeys,
  getWelfareConfig,
  grantGiftCoins,
  grantProDays,
} from "@/lib/server/welfare";
import { normalizeCampaignConfig } from "@/lib/apps-monthly-campaign";
import { resolveMemberBenefits } from "@/lib/server/member-benefits";
import { getTrafficCardCheckinState } from "@/lib/server/boost-cards";

export const dynamic = "force-dynamic";

function bjTodayString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function bjMonthString() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
}

async function buildWelfareSnapshot(userId: string | null) {
  const admin = adminClient();
  const now = new Date();
  const weekKey = getBjIsoWeekKey(now);
  const cfg = await getWelfareConfig();
  const effectiveWeeklyCoins = cfg.doubleEventEnabled
    ? cfg.weeklyCheckinCoins * 2
    : cfg.weeklyCheckinCoins;

  if (!userId) {
    return {
      signedIn: false,
      config: cfg,
      weekKey,
      wallet: { paidPoints: 0, giftPoints: 0, totalPoints: 0 },
      weeklyCheckin: {
        enabled: cfg.weeklyCheckinEnabled,
        weekKey,
        baseCoins: cfg.weeklyCheckinCoins,
        effectiveCoins: effectiveWeeklyCoins,
        isDoubleActive: cfg.doubleEventEnabled,
        doubleLabel: cfg.doubleEventLabel,
        claimedThisWeek: false,
        streakWeeks: 0,
        milestoneEnabled: cfg.streakMilestoneEnabled,
        milestoneTarget: cfg.streakMilestoneWeeks,
        milestoneCoins: cfg.streakMilestoneCoins,
        milestoneProDays: cfg.streakMilestoneProDays,
        milestoneClaimed: false,
        milestoneReady: false,
      },
      newbiePro: {
        enabled: cfg.newbieProEnabled,
        days: cfg.newbieProDays,
        claimed: false,
        membershipTier: "free",
        membershipUntil: null,
      },
      student: {
        verified: false,
        status: null,
        attemptsUsed: 0,
        attemptsLeft: 3,
        maxAttempts: 3,
        proDays: 90,
      },
      memberBenefits: {
        tier: "free",
        membershipUntil: null,
        flipBoostAvailable: false,
        flipBoostUsedToday: false,
        aiRemaining: 0,
        aiQuota: 0,
      },
      invite: {
        enabled: cfg.inviteRewardEnabled,
        referralCode: null,
        invitedCount: 0,
        maxCount: cfg.inviteRewardMaxCount,
        rewardCoins: cfg.inviteRewardCoins,
        rewardProDays: cfg.inviteRewardProDays,
        totalRewardCoins: 0,
        totalRewardProDays: 0,
        boundInviter: false,
        boundInviterInfo: null,
        records: [],
      },
      campaignTasks: [],
      dailyMissions: [],
    };
  }

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const today = bjTodayString();
  const period = bjMonthString();
  const recentWeeks = getRecentBjWeekKeys(Math.max(cfg.streakMilestoneWeeks + 2, 12), now);

  const [
    profileRes,
    membershipRes,
    walletRes,
    claimsRes,
    studentVerRes,
    studentAttemptsRes,
    boostRes,
    aiUsageRes,
    referralsRes,
    boundRefRes,
    acqRes,
    reviewRes,
    devRes,
    campaignRes,
    referralCode,
    trafficCheckin,
  ] = await Promise.all([
    admin.from("profiles").select("id,membership_tier").eq("id", userId).maybeSingle(),
    admin.from("user_memberships").select("tier,expires_at,is_permanent").eq("user_id", userId).maybeSingle(),
    admin.from("store_wallet_accounts").select("paid_points,gift_points").eq("user_id", userId).maybeSingle(),
    admin.from("welfare_claims").select("claim_type,period_key,reward_coins,reward_pro_days,created_at").eq("user_id", userId),
    admin.from("student_verifications").select("status,pro_days,membership_until").eq("user_id", userId).maybeSingle(),
    admin.from("student_quiz_attempts").select("id").eq("user_id", userId),
    admin.from("member_flip_boosts").select("used").eq("user_id", userId).eq("local_date", today).maybeSingle(),
    resolveMemberBenefits(admin, userId),
    admin
      .from("user_invite_referrals")
      .select("id,invitee_id,referral_code,inviter_rewarded_at,created_at")
      .eq("inviter_id", userId)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("user_invite_referrals")
      .select("id,inviter_id,referral_code,invitee_rewarded_at,created_at")
      .eq("invitee_id", userId)
      .maybeSingle(),
    admin.from("app_acquisitions").select("id").eq("user_id", userId).gte("created_at", monthStart),
    admin.from("app_reviews").select("id").eq("user_id", userId).gte("created_at", monthStart),
    admin.from("developers").select("id").eq("user_id", userId).maybeSingle(),
    admin.from("app_platform_settings").select("value").eq("key", "apps_monthly_campaign").maybeSingle(),
    ensureReferralCode(userId),
    getTrafficCardCheckinState(admin, userId, now),
  ]);

  const mRow = membershipRes.data as { tier?: string | null; expires_at?: string | null; is_permanent?: boolean | null } | null;
  const rawTier = String(mRow?.tier || (profileRes.data as { membership_tier?: string } | null)?.membership_tier || "free");
  const untilStr = mRow?.is_permanent ? null : (mRow?.expires_at || null);
  const activeTier =
    (rawTier === "pro" || rawTier === "plus") && (mRow?.is_permanent || !untilStr || Date.parse(untilStr) > Date.now())
      ? rawTier
      : "free";

  // 关联拉取邀请记录好友信息与已绑定的邀请人信息
  const referralRows = (referralsRes.data || []) as Array<{
    id: string;
    invitee_id: string;
    referral_code: string;
    inviter_rewarded_at: string | null;
    created_at: string;
  }>;
  const boundRow = boundRefRes.data as {
    id: string;
    inviter_id: string;
    referral_code: string;
    invitee_rewarded_at: string | null;
    created_at: string;
  } | null;

  const relatedProfileIds = Array.from(
    new Set([
      ...referralRows.map((r) => r.invitee_id).filter(Boolean),
      ...(boundRow?.inviter_id ? [boundRow.inviter_id] : []),
    ]),
  );
  const relatedProfilesMap = new Map<string, { nickname: string; avatarUrl: string | null }>();
  if (relatedProfileIds.length > 0) {
    const { data: relProfiles } = await admin
      .from("profiles")
      .select("id,nickname,avatar_url")
      .in("id", relatedProfileIds);
    for (const p of (relProfiles || []) as Array<{ id: string; nickname?: string | null; avatar_url?: string | null }>) {
      relatedProfilesMap.set(p.id, {
        nickname: p.nickname || "黑卡好友",
        avatarUrl: p.avatar_url || null,
      });
    }
  }
  const inviteRecords = referralRows.map((r) => {
    const prof = relatedProfilesMap.get(r.invitee_id);
    return {
      id: r.id,
      inviteeNickname: prof?.nickname || "黑卡好友",
      inviteeAvatar: prof?.avatarUrl || null,
      createdAt: r.created_at,
      rewardCoins: cfg.inviteRewardCoins,
      rewardProDays: cfg.inviteRewardProDays,
      status: r.inviter_rewarded_at ? "已到账" : "处理中",
    };
  });
  const boundInviterInfo = boundRow
    ? {
        nickname: relatedProfilesMap.get(boundRow.inviter_id)?.nickname || "黑卡好友",
        avatarUrl: relatedProfilesMap.get(boundRow.inviter_id)?.avatarUrl || null,
        referralCode: boundRow.referral_code,
        boundAt: boundRow.created_at,
      }
    : null;

  const paidPoints = Number(walletRes.data?.paid_points || 0);
  const giftPoints = Number(walletRes.data?.gift_points || 0);

  const claims = claimsRes.data || [];
  const weeklyClaimKeys = new Set(
    claims.filter((c) => c.claim_type === "weekly_checkin").map((c) => String(c.period_key)),
  );
  const claimedThisWeek = weeklyClaimKeys.has(weekKey);

  // 计算连续周签周数（若本周未签则从上周起算，保持连签感知）
  let streakWeeks = 0;
  const startIdx = claimedThisWeek ? 0 : 1;
  for (let i = startIdx; i < recentWeeks.length; i += 1) {
    if (weeklyClaimKeys.has(recentWeeks[i])) streakWeeks += 1;
    else break;
  }

  const milestoneKey = `cycle-${Math.floor(Math.max(streakWeeks, 1) / Math.max(1, cfg.streakMilestoneWeeks)) || 1}-${cfg.streakMilestoneWeeks}w`;
  const milestoneClaimed = claims.some(
    (c) => c.claim_type === "streak_milestone" && c.period_key === milestoneKey,
  );
  const milestoneReady =
    cfg.streakMilestoneEnabled &&
    streakWeeks >= cfg.streakMilestoneWeeks &&
    !milestoneClaimed;

  const newbieClaimed = claims.some((c) => c.claim_type === "newbie_pro");
  const studentAttempts = (studentAttemptsRes.data || []).length;
  const flipBoostUsedToday = Boolean((boostRes.data as { used?: boolean } | null)?.used);
  const flipBoostAvailable = activeTier === "pro" && !flipBoostUsedToday;
  const aiQuota = aiUsageRes.aiCredits.total;
  const aiUsed = aiUsageRes.aiCredits.used;

  // 应用中心月度任务整合
  const campaign = normalizeCampaignConfig(campaignRes.data?.value, now);
  const campaignClaimed = new Set(
    claims.filter((c) => c.claim_type === "apps_campaign_task").map((c) => String(c.period_key)),
  );
  const monthlyAcq = (acqRes.data || []).length;
  const monthlyRev = (reviewRes.data || []).length;
  const isDev = Boolean(devRes.data?.id);
  const campaignTasks = campaign.enabled
    ? campaign.tasks.map((t) => {
        const rawVal = t.metric === "reviews" ? monthlyRev : t.metric === "developer" ? (isDev ? 1 : 0) : monthlyAcq;
        const pKey = `${campaign.campaignId}:${t.id}`;
        return {
          id: t.id,
          title: t.title,
          rewardCoins: t.rewardCoins,
          progress: Math.min(t.target, rawVal),
          target: t.target,
          completed: rawVal >= t.target,
          claimed: campaignClaimed.has(pKey),
          href: t.href,
        };
      })
    : [];

  return {
    signedIn: true,
    config: cfg,
    weekKey,
    wallet: {
      paidPoints,
      giftPoints,
      totalPoints: paidPoints + giftPoints,
    },
    weeklyCheckin: {
      enabled: cfg.weeklyCheckinEnabled,
      weekKey,
      baseCoins: cfg.weeklyCheckinCoins,
      effectiveCoins: effectiveWeeklyCoins,
      isDoubleActive: cfg.doubleEventEnabled,
      doubleLabel: cfg.doubleEventLabel,
      claimedThisWeek,
      streakWeeks,
      milestoneEnabled: cfg.streakMilestoneEnabled,
      milestoneTarget: cfg.streakMilestoneWeeks,
      milestoneCoins: cfg.streakMilestoneCoins,
      milestoneProDays: cfg.streakMilestoneProDays,
      milestoneClaimed,
      milestoneReady,
    },
    newbiePro: {
      enabled: cfg.newbieProEnabled,
      days: cfg.newbieProDays,
      claimed: newbieClaimed,
      membershipTier: activeTier,
      membershipUntil: untilStr,
    },
    student: {
      verified: Boolean(studentVerRes.data),
      status: (studentVerRes.data as { status?: string } | null)?.status || null,
      attemptsUsed: studentAttempts,
      attemptsLeft: Math.max(0, 3 - studentAttempts),
      maxAttempts: 3,
      proDays: 90,
    },
    memberBenefits: {
      tier: activeTier,
      membershipUntil: untilStr,
      flipBoostAvailable,
      flipBoostUsedToday,
      aiRemaining: Math.max(0, aiQuota - aiUsed),
      aiQuota,
    },
    invite: {
      enabled: cfg.inviteRewardEnabled,
      referralCode,
      invitedCount: referralRows.length,
      maxCount: cfg.inviteRewardMaxCount,
      rewardCoins: cfg.inviteRewardCoins,
      rewardProDays: cfg.inviteRewardProDays,
      totalRewardCoins: referralRows.length * cfg.inviteRewardCoins,
      totalRewardProDays: referralRows.length * cfg.inviteRewardProDays,
      boundInviter: Boolean(boundRow),
      boundInviterInfo,
      records: inviteRecords,
    },
    campaignTasks,
    ...(trafficCheckin.available
      ? {
          trafficCardCheckin: {
            streakDays: trafficCheckin.streakDays,
            cycleProgress: trafficCheckin.cycleProgress,
            checkedInToday: trafficCheckin.checkedInToday,
            daysUntilNextCard: trafficCheckin.daysUntilNextCard,
          },
        }
      : {}),
  };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    return buildWelfareSnapshot(user?.id || null);
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();
    const cfg = await getWelfareConfig();
    const now = new Date();
    const weekKey = getBjIsoWeekKey(now);

    if (action === "weekly_checkin") {
      if (!cfg.weeklyCheckinEnabled || cfg.weeklyCheckinCoins <= 0) {
        throw new ApiError(400, "每周签到领黑卡币活动暂未开启");
      }
      const rewardCoins = cfg.doubleEventEnabled
        ? cfg.weeklyCheckinCoins * 2
        : cfg.weeklyCheckinCoins;

      const { error: insErr } = await admin.from("welfare_claims").insert({
        user_id: user!.id,
        claim_type: "weekly_checkin",
        period_key: weekKey,
        reward_coins: rewardCoins,
        reward_pro_days: 0,
        meta: { doubleEvent: cfg.doubleEventEnabled, baseCoins: cfg.weeklyCheckinCoins },
      });
      if (insErr) {
        if (insErr.code === "23505") throw new ApiError(409, "本周已经签到领取过黑卡币啦，下周一再来");
        dbError(insErr);
      }

      try {
        await grantGiftCoins({
          userId: user!.id,
          coins: rewardCoins,
          kind: "welfare_weekly_checkin",
          refType: "welfare_checkin",
          refId: weekKey,
          idempotencyKey: `welfare_week:${user!.id}:${weekKey}`,
          note: cfg.doubleEventEnabled
            ? `福利中心 · ${weekKey} 签到应用黑卡币（${cfg.doubleEventLabel}双倍）`
            : `福利中心 · ${weekKey} 每周签到应用黑卡币`,
        });
      } catch (err) {
        await admin
          .from("welfare_claims")
          .delete()
          .eq("user_id", user!.id)
          .eq("claim_type", "weekly_checkin")
          .eq("period_key", weekKey);
        throw err;
      }

      const snapshot = await buildWelfareSnapshot(user!.id);
      return {
        grantedCoins: rewardCoins,
        doubleApplied: cfg.doubleEventEnabled,
        snapshot,
      };
    }

    if (action === "claim_newbie_pro") {
      if (!cfg.newbieProEnabled || cfg.newbieProDays <= 0) {
        throw new ApiError(400, "新用户 Pro 福利暂未开启");
      }
      const maxNewbieAgeDays = Math.max(
        1,
        Math.min(365, Number(process.env.HEIKA_NEWBIE_PRO_MAX_AGE_DAYS || 30)),
      );
      const createdAtMs = user?.created_at ? Date.parse(user.created_at) : NaN;
      if (Number.isFinite(createdAtMs) && Date.now() - createdAtMs > maxNewbieAgeDays * 86400 * 1000) {
        throw new ApiError(403, `仅限注册 ${maxNewbieAgeDays} 天内的新用户领取该福利`);
      }
      const { data: activeMem } = await admin
        .from("user_memberships")
        .select("tier,expires_at,is_permanent")
        .eq("user_id", user!.id)
        .maybeSingle();
      const memRow = activeMem as { tier?: string | null; expires_at?: string | null; is_permanent?: boolean | null } | null;
      if (
        memRow?.is_permanent ||
        ((memRow?.tier === "pro" || memRow?.tier === "plus") &&
          (!memRow.expires_at || Date.parse(memRow.expires_at) > Date.now()))
      ) {
        throw new ApiError(409, "你当前已拥有有效会员权益，无需重复领取新手体验");
      }
      const { error: insErr } = await admin.from("welfare_claims").insert({
        user_id: user!.id,
        claim_type: "newbie_pro",
        period_key: "once",
        reward_coins: 0,
        reward_pro_days: cfg.newbieProDays,
        meta: { source: "manual_claim" },
      });
      if (insErr) {
        if (insErr.code === "23505") throw new ApiError(409, "你已经领取过新用户 Pro 福利啦");
        dbError(insErr);
      }

      let until: string | null = null;
      try {
        until = await grantProDays(user!.id, cfg.newbieProDays);
      } catch (err) {
        // 发放失败时自动回滚占位记录，避免用户被误判为「已领取」
        await admin
          .from("welfare_claims")
          .delete()
          .eq("user_id", user!.id)
          .eq("claim_type", "newbie_pro")
          .eq("period_key", "once");
        throw err;
      }
      const snapshot = await buildWelfareSnapshot(user!.id);
      return {
        grantedProDays: cfg.newbieProDays,
        membershipUntil: until,
        snapshot,
      };
    }

    if (action === "claim_streak_milestone") {
      if (!cfg.streakMilestoneEnabled) throw new ApiError(400, "连签里程碑活动暂未开启");
      const snapBefore = await buildWelfareSnapshot(user!.id);
      if (!snapBefore.weeklyCheckin.milestoneReady) {
        throw new ApiError(400, `还需连续签到满 ${cfg.streakMilestoneWeeks} 周才可领取该里程碑礼`);
      }
      const milestoneKey = `cycle-${Math.floor(Math.max(snapBefore.weeklyCheckin.streakWeeks, 1) / Math.max(1, cfg.streakMilestoneWeeks)) || 1}-${cfg.streakMilestoneWeeks}w`;
      const { error: insErr } = await admin.from("welfare_claims").insert({
        user_id: user!.id,
        claim_type: "streak_milestone",
        period_key: milestoneKey,
        reward_coins: cfg.streakMilestoneCoins,
        reward_pro_days: cfg.streakMilestoneProDays,
        meta: { streakWeeks: snapBefore.weeklyCheckin.streakWeeks },
      });
      if (insErr) {
        if (insErr.code === "23505") throw new ApiError(409, "本周期连签里程碑奖励已领取");
        dbError(insErr);
      }

      try {
        if (cfg.streakMilestoneCoins > 0) {
          await grantGiftCoins({
            userId: user!.id,
            coins: cfg.streakMilestoneCoins,
            kind: "welfare_streak_bonus",
            refType: "welfare_streak",
            refId: milestoneKey,
            idempotencyKey: `welfare_streak:${user!.id}:${milestoneKey}`,
            note: `福利中心 · 连续签到 ${cfg.streakMilestoneWeeks} 周里程碑奖励`,
          });
        }
        if (cfg.streakMilestoneProDays > 0) {
          await grantProDays(user!.id, cfg.streakMilestoneProDays);
        }
      } catch (err) {
        await admin
          .from("welfare_claims")
          .delete()
          .eq("user_id", user!.id)
          .eq("claim_type", "streak_milestone")
          .eq("period_key", milestoneKey);
        throw err;
      }

      const snapshot = await buildWelfareSnapshot(user!.id);
      return {
        grantedCoins: cfg.streakMilestoneCoins,
        grantedProDays: cfg.streakMilestoneProDays,
        snapshot,
      };
    }

    if (action === "bind_referral") {
      if (!cfg.inviteRewardEnabled) throw new ApiError(400, "邀请好友双赢活动暂未开启");
      const rawCode = String(body.referralCode || "").trim().toUpperCase();
      if (!/^HK[A-Z0-9]{4,10}$/.test(rawCode)) {
        throw new ApiError(400, "邀请码格式不正确（形如 HKXXXXXX）");
      }

      const { data: inviter } = await admin
        .from("profiles")
        .select("id,nickname")
        .eq("referral_code", rawCode)
        .maybeSingle();
      if (!inviter) throw new ApiError(404, "未找到该好友邀请码，请核对后重试");
      if (inviter.id === user!.id) throw new ApiError(400, "不能填写自己的邀请码");

      if (!user?.email_confirmed_at) {
        throw new ApiError(403, "请先完成邮箱验证后再绑定好友邀请码");
      }

      const refRpc = await admin.rpc("bind_welfare_referral", {
        p_inviter_id: inviter.id,
        p_invitee_id: user!.id,
        p_referral_code: rawCode,
        p_max_count: cfg.inviteRewardMaxCount,
      });
      if (refRpc.error) {
        const msg = String(refRpc.error.message || "");
        if (msg.includes("REFERRAL_ALREADY_BOUND") || refRpc.error.code === "23505") {
          throw new ApiError(409, "你已经绑定过好友邀请码，无法重复领取");
        }
        if (msg.includes("REFERRAL_MAX_REACHED")) {
          throw new ApiError(409, "该好友的邀请奖励名额已满");
        }
        if (msg.includes("REFERRAL_SELF")) {
          throw new ApiError(400, "不能填写自己的邀请码");
        }
        dbError(refRpc.error);
      }

      // 双方同时发奖
      const rewardUsers = [
        { uid: user!.id, role: "invitee", note: `福利中心 · 接受好友邀请奖励（${rawCode}）` },
        { uid: inviter.id, role: "inviter", note: `福利中心 · 成功邀请好友奖励` },
      ];
      for (const target of rewardUsers) {
        if (cfg.inviteRewardCoins > 0) {
          await grantGiftCoins({
            userId: target.uid,
            coins: cfg.inviteRewardCoins,
            kind: "welfare_invite_bonus",
            refType: "welfare_invite",
            refId: `${inviter.id}:${user!.id}`,
            idempotencyKey: `welfare_inv:${target.role}:${inviter.id}:${user!.id}`,
            note: target.note,
          });
        }
        if (cfg.inviteRewardProDays > 0) {
          await grantProDays(target.uid, cfg.inviteRewardProDays);
        }
      }

      const snapshot = await buildWelfareSnapshot(user!.id);
      return {
        grantedCoins: cfg.inviteRewardCoins,
        grantedProDays: cfg.inviteRewardProDays,
        inviterNickname: inviter.nickname || "黑卡好友",
        snapshot,
      };
    }

    throw new ApiError(400, "未知的福利操作");
  });
}
