import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return respond(async () => {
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
