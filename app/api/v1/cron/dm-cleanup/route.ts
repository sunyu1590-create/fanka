import { NextRequest, NextResponse } from "next/server";
import { cleanupExpiredDmMedia } from "@/lib/server/dm-retention";

export const runtime = "nodejs";

/** 定时清理入口：需携带 x-cron-secret（与 CRON_SECRET / HEIKA_CRON_SECRET 一致）。 */
export async function POST(req: NextRequest) {
  const expected = process.env.CRON_SECRET || process.env.HEIKA_CRON_SECRET || "";
  if (expected && req.headers.get("x-cron-secret") !== expected) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const result = await cleanupExpiredDmMedia({ limit: 500 });
  return NextResponse.json({ data: result });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
