import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond } from "@/lib/server/api";
import { createAlipayMembershipOrder } from "@/lib/server/alipay-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function inferRequestOrigin(req: NextRequest): string | null {
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.headers.get("host")?.trim();
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
    || req.nextUrl.protocol.replace(/:$/, "")
    || "http";
  if (host) return `${proto}://${host}`;
  return req.nextUrl.origin || null;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const tier = body.tier;
    if (tier !== "plus" && tier !== "pro") {
      throw new ApiError(400, "请选择有效的付费会员方案（Plus 或 Pro）");
    }
    return createAlipayMembershipOrder({
      userId: user!.id,
      tier,
      requestOrigin: inferRequestOrigin(req),
    });
  });
}
