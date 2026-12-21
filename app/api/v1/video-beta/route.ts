import { NextRequest } from "next/server";
import { ApiError, context, jsonBody, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { getVideoBetaAccess, hashVideoBetaCode } from "@/lib/server/video-beta";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const access = await getVideoBetaAccess(user!.id);
    return {
      allowed: access.allowed,
      source: access.source,
      maxUploadBytes: 200 * 1024 * 1024,
      maxCompressedBytes: 40 * 1024 * 1024,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const rawCode = textField(body.code, "邀请码", 4, 64).trim().toUpperCase();
    const codeHash = hashVideoBetaCode(rawCode);

    const admin = adminClient();
    const { data, error } = await admin.rpc("redeem_video_beta_code", {
      p_code_hash: codeHash,
      p_user_id: user!.id,
    });
    if (error) throw new ApiError(500, "邀请码核销失败，请稍后重试");
    const result = (data || {}) as { ok?: boolean; error?: string; label?: string };
    if (!result.ok) throw new ApiError(400, result.error || "邀请码无效");

    try {
      await admin.from("app_notifications").insert({
        recipient_id: user!.id,
        notification_type: "system",
        entity_id: `video-beta-${user!.id}`,
        title: "已开通视频发布 Beta 权限",
        body: "现在可上传最大 200 MB 视频（自动压制至 40 MB 内）并进入沉浸视频模式",
        link_url: "/?video=1",
      });
    } catch {
      // best-effort notification
    }

    return { allowed: true, source: "invite" as const, label: result.label || "视频 Beta 邀请码" };
  });
}
