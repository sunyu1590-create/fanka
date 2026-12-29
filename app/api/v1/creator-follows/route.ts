import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { maybeNotifyFanMilestone } from "@/lib/server/creator-notifications";

const ALLOWED_FOLLOW_SOURCES = new Set([
  "home",
  "discover",
  "video_feed",
  "search",
  "profile",
  "detail",
  "topic",
  "series",
  "share",
  "other",
]);

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const creatorId = req.nextUrl.searchParams.get("creator");
    if (creatorId) {
      uuid(creatorId, "创作者");
      const [count, followingCountRes, following] = await Promise.all([
        db.from("creator_follows").select("follower_id", { count: "exact", head: true }).eq("creator_id", creatorId),
        db.from("creator_follows").select("creator_id", { count: "exact", head: true }).eq("follower_id", creatorId),
        user ? db.from("creator_follows").select("follower_id").eq("creator_id", creatorId).eq("follower_id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      dbError(count.error); dbError(followingCountRes.error); dbError(following.error);
      return { followerCount: count.count || 0, followingCount: followingCountRes.count || 0, following: Boolean(following.data) };
    }
    if (!user) return { creators: [] };
    const { data, error } = await db.from("creator_follows").select("creator_id,profiles!creator_follows_creator_id_fkey(nickname,avatar_url,bio)").eq("follower_id", user.id).order("created_at", { ascending: false });
    dbError(error);
    return { creators: data || [] };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const creatorId = uuid(body.creatorId, "创作者");
    if (creatorId === user!.id) throw new ApiError(400, "不能关注自己");
    const { data: existing, error: readError } = await db.from("creator_follows").select("follower_id").eq("follower_id", user!.id).eq("creator_id", creatorId).maybeSingle();
    dbError(readError);
    if (existing) {
      const { error } = await db.from("creator_follows").delete().eq("follower_id", user!.id).eq("creator_id", creatorId);
      dbError(error);
    } else {
      const rawSource = typeof body.source === "string" ? body.source.trim().toLowerCase() : "";
      const source = ALLOWED_FOLLOW_SOURCES.has(rawSource) ? rawSource : null;
      const { error } = await db.from("creator_follows").insert({ follower_id: user!.id, creator_id: creatorId });
      dbError(error);
      if (source) {
        try {
          const admin = adminClient();
          const { data: latestEvent } = await admin
            .from("creator_follow_events")
            .select("id")
            .eq("creator_id", creatorId)
            .eq("follower_id", user!.id)
            .eq("event_type", "follow")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (latestEvent?.id) {
            await admin
              .from("creator_follow_events")
              .update({ source })
              .eq("id", latestEvent.id);
          }
        } catch {
          // Gracefully skip if creator_follow_events migration is not applied yet.
        }
      }
    }
    const [followerCountRes, followingCountRes] = await Promise.all([
      db.from("creator_follows").select("follower_id", { count: "exact", head: true }).eq("creator_id", creatorId),
      db.from("creator_follows").select("creator_id", { count: "exact", head: true }).eq("follower_id", creatorId),
    ]);
    dbError(followerCountRes.error); dbError(followingCountRes.error);
    const followerCount = followerCountRes.count || 0;
    const followingCount = followingCountRes.count || 0;
    if (!existing) {
      try {
        await maybeNotifyFanMilestone({ admin: adminClient(), creatorId, followerCount });
      } catch {
        // Notification failure must never break follow action.
      }
    }
    return { following: !existing, followerCount, followingCount };
  });
}
