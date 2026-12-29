import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  shanghaiDateKey,
  shanghaiMonthKey,
  shiftShanghaiDateKey,
} from "@/lib/server/creator-incentives";
import { shanghaiDayBoundsIso } from "@/lib/server/creator-notifications";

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

    const now = new Date();
    const todayKey = shanghaiDateKey(now);
    const monthKey = shanghaiMonthKey(now);
    const yesterdayKey = shiftShanghaiDateKey(todayKey, -1);
    const dayBeforeYesterdayKey = shiftShanghaiDateKey(todayKey, -2);

    const existingRes = await admin
      .from("creator_streak_protections")
      .select("id,protected_date")
      .eq("creator_id", userId)
      .eq("month_key", monthKey)
      .maybeSingle();

    if (isMissingTableError(existingRes.error)) {
      throw new ApiError(503, "连更保护卡功能尚未启用，请先完成数据库迁移");
    }
    dbError(existingRes.error);

    if (existingRes.data) {
      throw new ApiError(409, "本月连更保护卡已使用");
    }

    const dbyBounds = shanghaiDayBoundsIso(dayBeforeYesterdayKey);
    const yBounds = shanghaiDayBoundsIso(yesterdayKey);

    const postsRes = await admin
      .from("posts")
      .select("created_at")
      .eq("author_id", userId)
      .eq("status", "published")
      .gte("created_at", dbyBounds.startIso)
      .lt("created_at", yBounds.endIso)
      .limit(100);
    dbError(postsRes.error);

    let yesterdayCount = 0;
    let dayBeforeCount = 0;
    for (const row of postsRes.data || []) {
      const dk = shanghaiDateKey(String(row.created_at));
      if (dk === yesterdayKey) yesterdayCount += 1;
      else if (dk === dayBeforeYesterdayKey) dayBeforeCount += 1;
    }

    if (yesterdayCount > 0 || dayBeforeCount <= 0) {
      throw new ApiError(400, "当前无需使用连更保护卡");
    }

    const insertRes = await admin
      .from("creator_streak_protections")
      .insert({
        creator_id: userId,
        month_key: monthKey,
        protected_date: yesterdayKey,
      })
      .select("protected_date,month_key")
      .single();

    if (insertRes.error) {
      if (insertRes.error.code === "23505") {
        throw new ApiError(409, "本月连更保护卡已使用");
      }
      if (isMissingTableError(insertRes.error)) {
        throw new ApiError(503, "连更保护卡功能尚未启用，请先完成数据库迁移");
      }
      dbError(insertRes.error);
    }

    return {
      ok: true,
      protectedDate: String(insertRes.data?.protected_date || yesterdayKey),
      monthKey: String(insertRes.data?.month_key || monthKey),
    };
  });
}
