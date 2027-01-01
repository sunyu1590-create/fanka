import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { getBoostCardsOverview, recordDailyCheckin } from "@/lib/server/boost-cards";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const checkin = await recordDailyCheckin(user!.id);
    const overview = await getBoostCardsOverview(user!.id);
    return {
      ...checkin,
      overview,
    };
  });
}
