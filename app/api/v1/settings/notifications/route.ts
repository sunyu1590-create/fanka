import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  evaluateCreatorDailyAutoEligibility,
  isCreatorDailyMode,
  loadCreatorNotificationPrefs,
} from "@/lib/server/creator-notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const admin = adminClient();
    const [prefs, eligibility] = await Promise.all([
      loadCreatorNotificationPrefs(admin, user!.id),
      evaluateCreatorDailyAutoEligibility(admin, user!.id),
    ]);
    return {
      commentsEnabled: prefs.commentsEnabled,
      creatorIncentiveEnabled: prefs.creatorIncentiveEnabled,
      creatorMilestoneEnabled: prefs.creatorMilestoneEnabled,
      creatorDailyMode: prefs.creatorDailyMode,
      dailyAutoEligible: eligibility.dailyAutoEligible,
      daily30dViews: eligibility.daily30dViews,
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const update: Record<string, unknown> = { user_id: user!.id };
    let hasNewColumn = false;
    let fieldCount = 0;

    if (body.commentsEnabled !== undefined) {
      if (typeof body.commentsEnabled !== "boolean") throw new ApiError(400, "通知设置无效");
      update.notification_comments_enabled = body.commentsEnabled;
      fieldCount += 1;
    }
    if (body.creatorIncentiveEnabled !== undefined) {
      if (typeof body.creatorIncentiveEnabled !== "boolean") throw new ApiError(400, "激励通知设置无效");
      update.notification_creator_incentive = body.creatorIncentiveEnabled;
      hasNewColumn = true;
      fieldCount += 1;
    }
    if (body.creatorMilestoneEnabled !== undefined) {
      if (typeof body.creatorMilestoneEnabled !== "boolean") throw new ApiError(400, "里程碑通知设置无效");
      update.notification_creator_milestone = body.creatorMilestoneEnabled;
      hasNewColumn = true;
      fieldCount += 1;
    }
    if (body.creatorDailyMode !== undefined) {
      if (!isCreatorDailyMode(body.creatorDailyMode)) throw new ApiError(400, "日报提醒模式无效");
      update.notification_creator_daily_mode = body.creatorDailyMode;
      hasNewColumn = true;
      fieldCount += 1;
    }

    if (fieldCount === 0) throw new ApiError(400, "通知设置无效");

    const { error } = await db.from("browsing_preferences").upsert(update);
    if (error) {
      const missingCol = error.code === "42703" || error.code === "PGRST204";
      if (missingCol && hasNewColumn) {
        throw new ApiError(503, "创作者通知偏好尚未完成数据库升级，请稍后再试");
      }
      dbError(error);
    }

    const admin = adminClient();
    const [prefs, eligibility] = await Promise.all([
      loadCreatorNotificationPrefs(admin, user!.id),
      evaluateCreatorDailyAutoEligibility(admin, user!.id),
    ]);
    return {
      commentsEnabled: prefs.commentsEnabled,
      creatorIncentiveEnabled: prefs.creatorIncentiveEnabled,
      creatorMilestoneEnabled: prefs.creatorMilestoneEnabled,
      creatorDailyMode: prefs.creatorDailyMode,
      dailyAutoEligible: eligibility.dailyAutoEligible,
      daily30dViews: eligibility.daily30dViews,
    };
  });
}
