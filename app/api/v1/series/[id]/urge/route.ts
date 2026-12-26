import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { bjDateString } from "@/lib/growth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await context(req, false);
    const seriesId = uuid((await params).id, "合集");
    const admin = adminClient();

    const { data: series, error: seriesErr } = await admin
      .from("post_series")
      .select("id,creator_id,title,is_public,review_status")
      .eq("id", seriesId)
      .maybeSingle();
    dbError(seriesErr);
    if (!series) throw new ApiError(404, "合集不存在");

    const isOwner = Boolean(user && user.id === series.creator_id);
    if (!isOwner && (!series.is_public || series.review_status !== "approved")) {
      throw new ApiError(404, "合集暂不可见");
    }

    const today = bjDateString();
    const recentSince = new Date(Date.now() - 7 * 86400 * 1000).toISOString();

    const [totalRes, recentRes, todayRes] = await Promise.all([
      admin.from("series_urges").select("id", { count: "exact", head: true }).eq("series_id", seriesId),
      admin.from("series_urges").select("id", { count: "exact", head: true }).eq("series_id", seriesId).gte("created_at", recentSince),
      user
        ? admin.from("series_urges").select("id").eq("series_id", seriesId).eq("user_id", user.id).eq("urge_date", today).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    // Gracefully fall back to 0 if the migration has not rolled out yet.
    if (totalRes.error && ["42P01", "PGRST205"].includes(totalRes.error.code || "")) {
      return { totalUrges: 0, recentUrges: 0, urgedToday: false, isOwner, seriesTitle: series.title };
    }
    dbError(totalRes.error);
    return {
      totalUrges: Number(totalRes.count || 0),
      recentUrges: Number(recentRes.count || 0),
      urgedToday: Boolean(todayRes.data?.id),
      isOwner,
      seriesTitle: series.title,
    };
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await context(req, true);
    const seriesId = uuid((await params).id, "合集");
    const admin = adminClient();

    const { data: series, error: seriesErr } = await admin
      .from("post_series")
      .select("id,creator_id,title,is_public,review_status")
      .eq("id", seriesId)
      .maybeSingle();
    dbError(seriesErr);
    if (!series) throw new ApiError(404, "合集不存在");
    if (series.creator_id === user!.id) {
      throw new ApiError(400, "不能催更自己的合集哦");
    }
    if (!series.is_public || series.review_status !== "approved") {
      throw new ApiError(404, "合集暂不可见");
    }

    const today = bjDateString();
    const { error: insErr } = await admin.from("series_urges").insert({
      series_id: seriesId,
      user_id: user!.id,
      urge_date: today,
    });

    let alreadyUrged = false;
    if (insErr) {
      if (insErr.code === "23505") {
        alreadyUrged = true;
      } else {
        dbError(insErr);
      }
    } else if (series.creator_id) {
      // Send a deduplicated notification to the series creator (at most 1 per sender per series per day).
      const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data: existingNotice } = await admin
        .from("app_notifications")
        .select("id")
        .eq("recipient_id", series.creator_id)
        .eq("actor_id", user!.id)
        .eq("notification_type", "series_urge")
        .eq("entity_id", seriesId)
        .gte("created_at", since24h)
        .limit(1)
        .maybeSingle();

      if (!existingNotice) {
        await admin.from("app_notifications").insert({
          recipient_id: series.creator_id,
          actor_id: user!.id,
          notification_type: "series_urge",
          entity_id: seriesId,
          title: `催更了你的合集「${String(series.title || "合集").slice(0, 30)}」`,
        });
      }
    }

    const { count: totalUrges } = await admin
      .from("series_urges")
      .select("id", { count: "exact", head: true })
      .eq("series_id", seriesId);

    return {
      alreadyUrged,
      urgedToday: true,
      totalUrges: Number(totalUrges || 0),
    };
  });
}
