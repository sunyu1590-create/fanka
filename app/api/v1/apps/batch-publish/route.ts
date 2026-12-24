import { NextRequest } from "next/server";
import { POST as internalBatchPublish } from "@/app/api/v1/internal/batch-publish/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return internalBatchPublish(req);
}
