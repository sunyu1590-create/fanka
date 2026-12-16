import { NextRequest } from "next/server";
import { context, dbError, respondCached, ApiError } from "@/lib/server/api";

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const channel = params.get("channel") || "community";
  const kind = params.get("kind") || "";
  const queryText = (params.get("q") || "").trim().replace(/[%,_()."\\*]/g, "").slice(0, 24);
  return respondCached(req, async () => {
    if (channel !== "community" && channel !== "ai") throw new ApiError(400, "频道无效");
    const { db } = await context(req, false);
    let query = db.from("interest_tags")
      .select("id,name,channel,parent_id,kind,sort_order,description,is_featured,aliases")
      .eq("channel", channel).eq("active", true).is("merged_into_id", null)
      .eq("moderation_status", "approved")
      .order("sort_order").order("id");
    if (kind === "category" || kind === "tag") query = query.eq("kind", kind);
    if (queryText) query = query.ilike("name", `%${queryText}%`);
    const { data, error } = await query;
    dbError(error);
    return { items: data || [] };
  }, { key: `categories:${channel}:${kind}:${queryText}`, ttlMs: 60_000, staleMs: 180_000, swr: 180 });
}
