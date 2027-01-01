import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { hydrateGithubRepo } from "@/lib/server/github-live";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "detail");
    }
    const body = (await req.json().catch(() => ({}))) as {
      repo?: string;
      owner?: string;
      repoName?: string;
      forceRefresh?: boolean;
    };
    return hydrateGithubRepo(req, user?.id || null, body);
  });
}
