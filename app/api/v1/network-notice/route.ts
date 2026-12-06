import { NextRequest, NextResponse } from "next/server";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, respond } from "@/lib/server/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_CONFIG = {
  enabled: false,
  region: "本站",
  message: "此项检测只测量黑卡本站接口的应用层响应，不代表纯网络 RTT。",
  version: 1,
  cooldown_days: 7,
  latency_threshold_ms: 1800,
  sample_count: 3,
  sample_interval_ms: 250,
  timeout_ms: 3500,
};

/**
 * Returns only the public notice configuration. The probe path is deliberately
 * database-free: clients measure this site's application response, not raw RTT.
 */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("probe") === "1") {
    return NextResponse.json({ data: { ok: true, at: Date.now() } }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  return respond(async () => {
    const { data, error } = await adminClient()
      .from("network_notice_settings")
      .select("enabled,region,message,version,cooldown_days,latency_threshold_ms,sample_count,sample_interval_ms,timeout_ms")
      .eq("id", "global")
      .maybeSingle();
    if (error) throw new ApiError(503, "网络提示配置暂不可用");
    return data ?? DEFAULT_CONFIG;
  });
}
