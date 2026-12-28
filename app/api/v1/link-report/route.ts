import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { clientIp } from "@/lib/server/client-ip";

export const dynamic = "force-dynamic";

const LINK_REPORT_LIMIT = 10;
const LINK_REPORT_WINDOW_MS = 60_000;
const rateHolder = globalThis as unknown as { __heikaLinkReportRate?: Map<string, { at: number; count: number }> };
if (!rateHolder.__heikaLinkReportRate) rateHolder.__heikaLinkReportRate = new Map();

function enforceLinkReportRate(req: NextRequest) {
  const ip = clientIp(req) || "unknown";
  const map = rateHolder.__heikaLinkReportRate!;
  const now = Date.now();
  let entry = map.get(ip);
  if (!entry || now - entry.at >= LINK_REPORT_WINDOW_MS) {
    entry = { at: now, count: 0 };
    map.set(ip, entry);
    if (map.size > 5000) {
      for (const [k, v] of map) if (now - v.at >= LINK_REPORT_WINDOW_MS) map.delete(k);
      if (map.size > 5000) map.clear();
    }
  }
  entry.count += 1;
  if (entry.count > LINK_REPORT_LIMIT) {
    throw new ApiError(429, "举报提交过于频繁，请稍后再试", {
      code: "rate_limit_exceeded",
      details: { limitType: "link_report", retryAfterSeconds: 60 },
      headers: { "Retry-After": "60" },
    });
  }
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    enforceLinkReportRate(req);
    const { user } = await context(req);
    const body = await jsonBody(req);
    const rawUrl = textField(body.url, "链接地址", 4, 1000);
    const reason = textField(body.reason, "举报原因", 2, 400);
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new ApiError(400, "链接格式无效");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new ApiError(400, "仅支持举报 HTTP/HTTPS 网页链接");
    }
    const admin = adminClient();
    const { error } = await admin.from("app_audit_events").insert({
      actor_id: user!.id,
      target_type: "external_link_report",
      target_id: parsed.hostname.slice(0, 120),
      action: "link_reported",
      reason: `${reason} | ${rawUrl}`.slice(0, 500),
      details: { url: rawUrl, host: parsed.hostname, reason },
    });
    if (error) throw new ApiError(500, "举报提交失败，请稍后重试");
    return { submitted: true };
  });
}
