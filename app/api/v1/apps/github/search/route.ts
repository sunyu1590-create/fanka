import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { searchGithubLive } from "@/lib/server/github-live";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "search");
    }
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    return searchGithubLive(req, user?.id || null, q);
  });
}
