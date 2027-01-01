import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import {
  disconnectUserGithubConnection,
  getGithubSearchQuotaStatus,
} from "@/lib/server/github-live";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    return getGithubSearchQuotaStatus(req, user?.id || null);
  });
}

export async function DELETE(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    await disconnectUserGithubConnection(user!.id);
    return { disconnected: true };
  });
}
