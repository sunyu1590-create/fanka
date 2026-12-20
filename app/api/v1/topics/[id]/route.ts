import { NextRequest } from "next/server";
import { ApiError, context, respond } from "@/lib/server/api";
import { loadTopicDetail } from "@/lib/server/topics";
import type { TopicChannelFilter, TopicSort } from "@/lib/topics";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const rawKey = (await params).id;
    if (!rawKey || !rawKey.trim()) throw new ApiError(400, "话题无效");

    const page = Math.max(1, Math.min(10000, Number(req.nextUrl.searchParams.get("page")) || 1));
    const limit = Math.max(1, Math.min(24, Number(req.nextUrl.searchParams.get("limit")) || 12));
    const rawSort = req.nextUrl.searchParams.get("sort");
    const sort: TopicSort =
      rawSort === "hot" || rawSort === "featured" ? rawSort : "latest";
    const rawChannel = req.nextUrl.searchParams.get("channel");
    const channel: TopicChannelFilter =
      rawChannel === "community" || rawChannel === "ai" ? rawChannel : "all";

    const detail = await loadTopicDetail(db, rawKey, {
      userId: user?.id || null,
      page,
      limit,
      sort,
      channel,
    });
    if (!detail) throw new ApiError(404, "话题不存在");
    return detail;
  });
}
