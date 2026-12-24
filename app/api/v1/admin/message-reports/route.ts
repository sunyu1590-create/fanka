import { NextRequest } from "next/server";
import { dbError, jsonBody, respond, ApiError, textField, uuid } from "@/lib/server/api";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requirePermission } from "@/lib/server/require-permission";
import { adminClient } from "@/lib/server/admin-client";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db } = await requirePermission(req, "reports.manage");
    const { data, error: read } = await db
      .from("dm_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);
    dbError(read);
    return data;
  });
}
export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await requirePermission(req, "reports.manage");
    const b = await jsonBody(req);
    if (!["resolved", "dismissed"].includes(String(b.status)))
      throw new ApiError(400, "处理状态无效");
    const reviewNote = textField(b.review_note, "处理说明", 3, 500);
    const { data, error: write } = await db
      .from("dm_reports")
      .update({ status: b.status, review_note: reviewNote, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq("id", uuid(b.id))
      .select()
      .single();
    dbError(write);
    await recordModerationAudit(db, { actorId: user.id, action: b.status === "resolved" ? "dm_report_resolved" : "dm_report_dismissed", targetType: "report", targetId: data.id, reason: reviewNote });
    if (data?.reporter_id) {
      await dispatchUserInboxNotice(adminClient(), {
        userId: String(data.reporter_id),
        actorId: user.id,
        title: `私信举报处理结果（${b.status === "resolved" ? "已核实处理" : "已核查驳回"}）`,
        body: `你提交的私信违规举报已完成核查。\n\n处理结果：${b.status === "resolved" ? "已核实并采取相应风控措施" : "经核查暂未发现明确违规"}\n处理说明：${reviewNote}`,
      });
    }
    return data;
  });
}
