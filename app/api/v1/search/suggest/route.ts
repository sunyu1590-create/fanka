import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { queryUnifiedSuggestions } from "@/lib/server/unified-search";
import { enforceGuestRate } from "@/lib/server/guest-rate";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    if (!user) enforceGuestRate(req, "search");
    const q = req.nextUrl.searchParams.get("q") || "";
    const scope = req.nextUrl.searchParams.get("scope") || "all";
    return queryUnifiedSuggestions(db, q, scope);
  });
}
