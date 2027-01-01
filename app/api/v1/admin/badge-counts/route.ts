import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { isStaffRole, roleHasPermission } from "@/lib/server/require-permission";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data: profile, error } = await db.from("profiles").select("role").eq("id", user!.id).single();
    dbError(error);
    const role = profile?.role;
    if (!isStaffRole(role)) throw new ApiError(403, "没有管理端访问权限");

    const admin = adminClient();
    const canReports = roleHasPermission(role, "reports.manage");
    const canContent = roleHasPermission(role, "content.read");
    const canComments = roleHasPermission(role, "comments.manage");

    const [reportsRes, dmRes, feedbackRes, postsRes, revRes, aiCommentsRes] = await Promise.all([
      canReports
        ? admin.from("reports").select("id", { count: "exact", head: true }).eq("status", "open")
        : Promise.resolve({ count: 0, error: null }),
      canReports
        ? admin.from("dm_reports").select("id", { count: "exact", head: true }).eq("status", "open")
        : Promise.resolve({ count: 0, error: null }),
      canReports
        ? admin.from("user_feedback").select("id", { count: "exact", head: true }).eq("status", "open")
        : Promise.resolve({ count: 0, error: null }),
      canContent
        ? admin.from("posts").select("id", { count: "exact", head: true }).eq("channel", "community").eq("status", "pending_review")
        : Promise.resolve({ count: 0, error: null }),
      canContent
        ? admin.from("post_revisions").select("id", { count: "exact", head: true }).eq("status", "pending")
        : Promise.resolve({ count: 0, error: null }),
      canComments
        ? admin
            .from("comments")
            .select("id", { count: "exact", head: true })
            .not("ai_flag", "is", null)
            .neq("ai_flag", "safe")
            .is("deleted_at", null)
            .eq("status", "visible")
        : Promise.resolve({ count: 0, error: null }),
    ]);

    const reports = reportsRes.error ? 0 : (reportsRes.count || 0);
    const messageReports = dmRes.error ? 0 : (dmRes.count || 0);
    const feedback = feedbackRes.error ? 0 : (feedbackRes.count || 0);
    const submissions = (postsRes.error ? 0 : (postsRes.count || 0)) + (revRes.error ? 0 : (revRes.count || 0));
    const aiFlaggedComments = aiCommentsRes.error
      ? (isMissingColumnError(aiCommentsRes.error) ? 0 : 0)
      : (aiCommentsRes.count || 0);
    const total = reports + messageReports + feedback + submissions + aiFlaggedComments;

    return { reports, messageReports, feedback, submissions, aiFlaggedComments, total };
  });
}
