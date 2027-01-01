import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { CREATOR_PERKS } from "@/lib/server/creator-incentives";
import { BOOST_CARD_VALIDITY_DAYS, grantBoostCard } from "@/lib/server/boost-cards";
import {
  deterministicNotificationEntityId,
  insertAppNotificationIdempotent,
} from "@/lib/server/creator-notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|schema cache/i.test(String(error.message || ""))
  );
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const admin = adminClient();
    const userId = user!.id;

    const body = await jsonBody(req);
    const perkKey = typeof body.perkKey === "string" ? body.perkKey.trim() : "";
    const perk = CREATOR_PERKS.find((item) => item.key === perkKey);
    if (!perk) {
      throw new ApiError(400, "激励权益无效");
    }

    // Recompute authoritative active pool from ledger
    const ledgerRes = await admin
      .from("creator_incentive_ledger")
      .select("total_points")
      .eq("creator_id", userId)
      .eq("status", "active")
      .limit(5000);
    if (isMissingTableError(ledgerRes.error)) {
      throw new ApiError(503, "流量激励台账尚未启用，请先完成数据库迁移");
    }
    dbError(ledgerRes.error);

    const totalPool = (ledgerRes.data || []).reduce(
      (sum, row) => sum + Math.max(0, Number(row.total_points) || 0),
      0,
    );

    // Idempotent check for prior claim before checking threshold
    const existingRes = await admin
      .from("creator_incentive_perks_claims")
      .select("perk_key,reward_type,reward_exp,threshold_points,claimed_at")
      .eq("creator_id", userId)
      .eq("perk_key", perk.key)
      .maybeSingle();
    if (isMissingTableError(existingRes.error)) {
      throw new ApiError(503, "激励权益功能尚未启用，请先完成数据库迁移");
    }
    dbError(existingRes.error);

    if (existingRes.data) {
      return {
        ok: true,
        alreadyClaimed: true,
        perkKey: perk.key,
        title: perk.title,
        rewardType: String(existingRes.data.reward_type || perk.rewardType),
        rewardExp: Number(existingRes.data.reward_exp ?? perk.rewardExp),
        thresholdPoints: Number(existingRes.data.threshold_points ?? perk.thresholdPoints),
        claimedAt: String(existingRes.data.claimed_at),
        grantedCards: 0,
        totalPool,
      };
    }

    if (totalPool < perk.thresholdPoints) {
      throw new ApiError(
        400,
        `激励池需达到 ${perk.thresholdPoints.toLocaleString("zh-CN")} 分方可领取（当前 ${totalPool.toLocaleString("zh-CN")} 分）`,
      );
    }

    const insertRes = await admin
      .from("creator_incentive_perks_claims")
      .insert({
        creator_id: userId,
        perk_key: perk.key,
        threshold_points: perk.thresholdPoints,
        reward_type: perk.rewardType,
        reward_exp: perk.rewardExp,
      })
      .select("perk_key,reward_type,reward_exp,threshold_points,claimed_at")
      .single();

    if (insertRes.error) {
      if (insertRes.error.code === "23505") {
        const retryRes = await admin
          .from("creator_incentive_perks_claims")
          .select("perk_key,reward_type,reward_exp,threshold_points,claimed_at")
          .eq("creator_id", userId)
          .eq("perk_key", perk.key)
          .maybeSingle();
        return {
          ok: true,
          alreadyClaimed: true,
          perkKey: perk.key,
          title: perk.title,
          rewardType: String(retryRes.data?.reward_type || perk.rewardType),
          rewardExp: Number(retryRes.data?.reward_exp ?? perk.rewardExp),
          thresholdPoints: Number(retryRes.data?.threshold_points ?? perk.thresholdPoints),
          claimedAt: retryRes.data?.claimed_at ? String(retryRes.data.claimed_at) : null,
          grantedCards: 0,
          totalPool,
        };
      }
      dbError(insertRes.error);
    }

    // Best-effort reward EXP write into experience_events.
    // Current DB schema restricts event_type to ('flip','rating') and requires post_id NOT NULL,
    // so constraint rejections are ignored safely; analytics/route.ts also reflects claimed reward_exp.
    if (perk.rewardExp > 0) {
      try {
        const latestPostRes = await admin
          .from("posts")
          .select("id")
          .eq("author_id", userId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const postId = latestPostRes.data?.id ? String(latestPostRes.data.id) : null;
        await admin.from("experience_events").insert({
          user_id: userId,
          event_key: `perk_claim:${perk.key}`,
          event_type: "perk_claim",
          post_id: postId,
          points: perk.rewardExp,
        });
      } catch {
        // Safely ignore unsupported schema constraint errors on experience_events.
      }
    }

    // Grant real boost cards idempotently for speed/exposure perks.
    let grantedCards = 0;
    if (perk.key === "perk_10k_boost") {
      const g = await grantBoostCard({
        admin,
        ownerId: userId,
        cardType: "speed_7d",
        title: "流量卡（10k 权益）",
        durationDays: 7,
        boostWeight: 1.5,
        sourceType: "perk_10k",
        sourceRef: "perk_10k_boost_1",
        validityDays: BOOST_CARD_VALIDITY_DAYS,
      });
      if (g.granted) grantedCards += 1;
    } else if (perk.key === "perk_50k_master") {
      for (const ref of ["perk_50k_master_1", "perk_50k_master_2"] as const) {
        const g = await grantBoostCard({
          admin,
          ownerId: userId,
          cardType: "speed_7d",
          title: "常青大师流量卡",
          durationDays: 7,
          boostWeight: 1.5,
          sourceType: "perk_50k",
          sourceRef: ref,
          validityDays: BOOST_CARD_VALIDITY_DAYS,
        });
        if (g.granted) grantedCards += 1;
      }
      const exp = await grantBoostCard({
        admin,
        ownerId: userId,
        cardType: "exposure_pack",
        title: "常青大师曝光卡（+3,000 曝光）",
        durationDays: 14,
        boostWeight: 1.5,
        targetImpressions: 3000,
        sourceType: "perk_50k",
        sourceRef: "perk_50k_master_exp_1",
        validityDays: BOOST_CARD_VALIDITY_DAYS,
      });
      if (exp.granted) grantedCards += 1;
    }

    // Best-effort unified notification (creator_incentive)
    try {
      const entityId = deterministicNotificationEntityId(`creator_perk_claim:${userId}:${perk.key}`);
      const cardNote = perk.key === "perk_50k_master" && grantedCards > 0
        ? ` · 已发 流量卡×2 + 曝光卡(+3,000)×1`
        : grantedCards > 0
          ? ` · 已发 ${grantedCards} 张加速卡`
          : "";
      await insertAppNotificationIdempotent(admin, {
        recipientId: userId,
        notificationType: "creator_incentive",
        entityId,
        postId: null,
        title: `已领取里程碑权益「${perk.title}」${perk.rewardExp > 0 ? `（+${perk.rewardExp} 经验）` : ""}${cardNote}`,
      });
    } catch {
      // Notification failure must never block perk claims.
    }

    return {
      ok: true,
      alreadyClaimed: false,
      perkKey: perk.key,
      title: perk.title,
      rewardType: String(insertRes.data?.reward_type || perk.rewardType),
      rewardExp: Number(insertRes.data?.reward_exp ?? perk.rewardExp),
      thresholdPoints: Number(insertRes.data?.threshold_points ?? perk.thresholdPoints),
      claimedAt: String(insertRes.data?.claimed_at || new Date().toISOString()),
      grantedCards,
      totalPool,
    };
  });
}
