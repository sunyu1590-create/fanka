import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await requirePermission(req, "reports.manage");
    const body = await jsonBody(req);
    if (body.status !== "resolved" && body.status !== "dismissed") throw new ApiError(400, "处理状态无效");
    const reviewNote = textField(body.review_note, "处理说明", 3, 500);
    const { data, error } = await db.from("reports").update({
      status: body.status,
      review_note: reviewNote,
      reviewed_at: new Date().toISOString(),
      reviewed_by: user.id,
    }).eq("id", uuid((await params).id)).select("id,status,review_note,reviewed_at,reporter_id,target_type").single();
    dbError(error);
    if (!data) throw new ApiError(404, "举报不存在或已处理");
    await recordModerationAudit(db, { actorId: user.id, action: body.status === "resolved" ? "report_resolved" : "report_dismissed", targetType: "report", targetId: data.id, reason: reviewNote });
    if (data.reporter_id) {
      await dispatchUserInboxNotice(adminClient(), {
        userId: String(data.reporter_id),
        actorId: user.id,
        title: `举报处理结果通知（${body.status === "resolved" ? "已核实处理" : "已核查驳回"}）`,
        body: `你提交的社区内容举报已完成核查。\n\n处理结果：${body.status === "resolved" ? "举报成立并已对违规内容采取处置措施" : "经核查暂未发现明确违规"}\n处理说明：${reviewNote}`,
      });
    }
    return data;
  });
}
