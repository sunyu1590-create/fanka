import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
    const admin = adminClient();

    const [followingRes, followersRes] = await Promise.all([
      admin.from("creator_follows").select("creator_id").eq("follower_id", user!.id).limit(300),
      admin.from("creator_follows").select("follower_id").eq("creator_id", user!.id).limit(300),
    ]);
    const followingIds = new Set(((followingRes.data || []) as { creator_id: string }[]).map((r) => String(r.creator_id)));
    const followerIds = new Set(((followersRes.data || []) as { follower_id: string }[]).map((r) => String(r.follower_id)));
    const allIds = [...new Set([...followingIds, ...followerIds])].filter((id) => id !== user!.id);
    if (!allIds.length) return { items: [] };

    const { data: profiles } = await admin
      .from("profiles")
      .select("id,nickname,avatar_url")
      .in("id", allIds);

    const items = ((profiles || []) as { id: string; nickname: string | null; avatar_url: string | null }[])
      .map((p) => ({
        id: p.id,
        nickname: p.nickname || "黑卡用户",
        avatarUrl: p.avatar_url || null,
        isMutual: followingIds.has(p.id) && followerIds.has(p.id),
      }))
      .filter((p) => !q || p.nickname.toLowerCase().includes(q) || p.id.toLowerCase().startsWith(q))
      .sort((a, b) => Number(b.isMutual) - Number(a.isMutual) || a.nickname.localeCompare(b.nickname, "zh-CN"))
      .slice(0, 80);

    return { items };
  });
}
