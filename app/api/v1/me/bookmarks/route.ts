import { NextRequest } from "next/server";
import { context, jsonBody, uuid, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { maybeNotifyPostMilestones } from "@/lib/server/creator-notifications";

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const postId = uuid(body.post_id);
    const { data, error } = await db
      .from("bookmarks")
      .upsert({ user_id: user!.id, post_id: postId }, { onConflict: "user_id,post_id" })
      .select()
      .single();
    dbError(error);
    try {
      await maybeNotifyPostMilestones({ admin: adminClient(), postId, metric: "save" });
    } catch {
      // Milestone check failure must never break bookmarking.
    }
    return data;
  });
}

export async function DELETE(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const id = uuid(req.nextUrl.searchParams.get("post_id"));
    const { error } = await db.from("bookmarks").delete().eq("user_id", user!.id).eq("post_id", id);
    dbError(error);
    return { removed: true };
  });
}
