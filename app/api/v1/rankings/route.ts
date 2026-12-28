import { NextRequest } from "next/server";
import { context, respondCached } from "@/lib/server/api";
import { getRankings, type RankingKey } from "@/lib/server/distribution";
import { canonicalQueryKey } from "@/lib/server/ttl-cache";

export const dynamic = "force-dynamic";

const ALLOWED: RankingKey[] = ["global", "ai", "series", "rising", "long"];
const RANKINGS_QUERY_KEYS = ["keys"];

export async function GET(req: NextRequest) {
  return respondCached(req, async () => {
    const { db } = await context(req, false);
    const raw = (req.nextUrl.searchParams.get("keys") || "global,ai,series,rising,long").split(",");
    const keys = raw.filter((key): key is RankingKey => (ALLOWED as string[]).includes(key));
    const { rankings, computedAt } = await getRankings(db, keys.length ? keys : ALLOWED, {});
    return { rankings, computedAt };
  }, { key: `rankings:${canonicalQueryKey(req.nextUrl.searchParams, RANKINGS_QUERY_KEYS)}`, ttlMs: 30_000, staleMs: 90_000, swr: 90 });
}
