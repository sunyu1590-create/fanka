import { NextRequest } from "next/server";
import { dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import {
  getBjIsoWeekKey,
  getWelfareConfig,
  normalizeWelfareConfig,
  WELFARE_SETTINGS_KEY,
} from "@/lib/server/welfare";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "reports.manage");
    const admin = adminClient();
    const weekKey = getBjIsoWeekKey();
    const [config, weekCheckinsRes, newbieRes, referralRes] = await Promise.all([
      getWelfareConfig(),
      admin
        .from("welfare_claims")
        .select("reward_coins")
        .eq("claim_type", "weekly_checkin")
        .eq("period_key", weekKey),
      admin
        .from("welfare_claims")
        .select("id", { count: "exact", head: true })
        .eq("claim_type", "newbie_pro"),
      admin
        .from("user_invite_referrals")
        .select("id", { count: "exact", head: true }),
    ]);

    const weekCheckins = weekCheckinsRes.data || [];
    return {
      config,
      weekKey,
      stats: {
        weeklyCheckinUsers: weekCheckins.length,
        weeklyCheckinCoins: weekCheckins.reduce((s, r) => s + Number(r.reward_coins || 0), 0),
        totalNewbieProGrants: newbieRes.count || 0,
        totalReferrals: referralRes.count || 0,
      },
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "reports.manage");
    const body = await jsonBody(req);
    const nextConfig = normalizeWelfareConfig(body.config ?? body);
    const admin = adminClient();
    const { error } = await admin
      .from("app_platform_settings")
      .upsert(
        {
          key: WELFARE_SETTINGS_KEY,
          value: nextConfig,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );
    dbError(error);
    return { config: nextConfig };
  });
}
