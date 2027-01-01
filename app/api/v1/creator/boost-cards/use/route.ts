import { NextRequest } from "next/server";
import { context, jsonBody, respond } from "@/lib/server/api";
import { activateBoostCard } from "@/lib/server/boost-cards";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const body = await jsonBody(req);
    return activateBoostCard(user!.id, body.cardId, body.postId);
  });
}
