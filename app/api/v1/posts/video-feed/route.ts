import { NextRequest, NextResponse } from "next/server";
import { context, errorResponse, rewriteStorage } from "@/lib/server/api";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { loadVideoFeed, type VideoFeedItem, type VideoFeedMediaItem, type VideoLinkedApp } from "@/lib/server/video-feed-loader";

export const dynamic = "force-dynamic";

export type { VideoFeedItem, VideoFeedMediaItem, VideoLinkedApp };

export async function GET(req: NextRequest) {
  try {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "feed");
    }
    const requestedLimit = Number(req.nextUrl.searchParams.get("limit")) || 18;
    const startId = (req.nextUrl.searchParams.get("startId") || "").trim();
    const rawMode = (req.nextUrl.searchParams.get("mode") || "video").trim();
    const mode: "video" | "article" | "mixed" = rawMode === "article" ? "article" : rawMode === "mixed" ? "mixed" : "video";
    const videoRatioParam = req.nextUrl.searchParams.get("videoRatio");
    const videoRatio = videoRatioParam === null ? undefined : Number(videoRatioParam);

    const payload = await loadVideoFeed({
      viewerId: user?.id || null,
      limit: requestedLimit,
      startId: startId || undefined,
      mode,
      videoRatio,
    });

    return NextResponse.json(
      { data: rewriteStorage(payload) },
      {
        headers: {
          "Cache-Control": user
            ? "private, no-store"
            : "public, max-age=0, s-maxage=15, stale-while-revalidate=60",
          Vary: "Authorization",
        },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
