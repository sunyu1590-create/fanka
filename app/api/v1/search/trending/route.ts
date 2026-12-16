import { NextRequest } from "next/server";
import { context, respondCached } from "@/lib/server/api";
import { getTrendingSearches } from "@/lib/server/search";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respondCached(req, async () => {
    const { db } = await context(req, false);
    return getTrendingSearches(db);
  }, { key: "search:trending", ttlMs: 60_000, staleMs: 180_000, swr: 180 });
}
