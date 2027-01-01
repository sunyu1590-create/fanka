import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { getBoostCardsOverview } from "@/lib/server/boost-cards";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    return getBoostCardsOverview(user!.id);
  });
}
