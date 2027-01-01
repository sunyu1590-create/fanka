import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { isStaffRole, roleHasPermission } from "@/lib/server/require-permission";

export const dynamic = "force-dynamic";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const KNOWN_SERVICES = [
  { key: "web", label: "Web 服务", container: "fanka" },
  { key: "api", label: "业务 API", container: "fanka" },
  { key: "ai-worker", label: "AI 任务服务", container: "fanka-ai-worker" },
  { key: "metrics", label: "监控采集", container: "fanka-metrics" },
  { key: "database", label: "数据库", container: "supabase-db" },
  { key: "storage", label: "媒体存储", container: "supabase-storage" },
  { key: "auth", label: "认证服务", container: "supabase-auth" },
  { key: "rest", label: "数据 API", container: "supabase-rest" },
  { key: "realtime", label: "实时服务", container: "realtime-dev.supabase-realtime" },
  { key: "caddy", label: "反向代理", container: "caddy" },
];

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data: profile, error } = await db.from("profiles").select("role").eq("id", user!.id).single();
    dbError(error);
    const role = profile?.role;
    if (!isStaffRole(role)) throw new ApiError(403, "没有管理端访问权限");

    const rawQ = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
    if (!rawQ) {
      return { q: "", posts: [], comments: [], users: [], feedback: [], services: [] };
    }

    const admin = adminClient();
    const uuidMatch = rawQ.match(UUID_RE);
    const clientMatch = rawQ.match(/(?:\/p\/|[?&](?:post|postId|v)=)(\d{1,12})(?:[/?#&]|$)/i) || (/^\d{1,12}$/.test(rawQ) ? [rawQ, rawQ] : null);
    const safeQ = rawQ.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").slice(0, 80);
    const qLower = rawQ.toLowerCase();

    const canContent = roleHasPermission(role, "content.read");
    const canComments = roleHasPermission(role, "comments.manage");
    const canUsers = roleHasPermission(role, "accounts.manage") || roleHasPermission(role, "reports.manage");
    const canFeedback = roleHasPermission(role, "reports.manage");
    const canServer = roleHasPermission(role, "server.read");

    const [postsRes, commentsRes, usersRes, feedbackRes] = await Promise.all([
      canContent
        ? (() => {
            let pq = admin.from("posts").select("id,client_id,title,status,created_at").limit(6);
            if (uuidMatch) pq = pq.eq("id", uuidMatch[0]);
            else if (clientMatch) pq = pq.eq("client_id", Number(clientMatch[1]));
            else if (safeQ) pq = pq.ilike("title", `%${safeQ}%`);
            else return Promise.resolve({ data: [] });
            return pq;
          })()
        : Promise.resolve({ data: [] }),
      canComments
        ? (() => {
            let cq = admin.from("comments").select("id,post_id,author_id,body,status,deleted_at,created_at").limit(6);
            if (uuidMatch) cq = cq.eq("id", uuidMatch[0]);
            else if (safeQ) cq = cq.ilike("body", `%${safeQ}%`);
            else return Promise.resolve({ data: [] });
            return cq;
          })()
        : Promise.resolve({ data: [] }),
      canUsers
        ? (() => {
            let uq = admin.from("profiles").select("id,nickname,avatar_url,role").limit(6);
            if (uuidMatch) uq = uq.eq("id", uuidMatch[0]);
            else if (safeQ) uq = uq.ilike("nickname", `%${safeQ}%`);
            else return Promise.resolve({ data: [] });
            return uq;
          })()
        : Promise.resolve({ data: [] }),
      canFeedback
        ? (() => {
            let fq = admin.from("user_feedback").select("id,user_id,category,message,status,created_at").limit(6);
            if (uuidMatch) fq = fq.eq("id", uuidMatch[0]);
            else if (safeQ) fq = fq.ilike("message", `%${safeQ}%`);
            else return Promise.resolve({ data: [] });
            return fq;
          })()
        : Promise.resolve({ data: [] }),
    ]);

    const services = canServer
      ? KNOWN_SERVICES.filter(
          (svc) =>
            svc.key.toLowerCase().includes(qLower) ||
            svc.label.toLowerCase().includes(qLower) ||
            svc.container.toLowerCase().includes(qLower),
        )
      : [];

    return {
      q: rawQ,
      posts: postsRes.data || [],
      comments: commentsRes.data || [],
      users: usersRes.data || [],
      feedback: feedbackRes.data || [],
      services,
    };
  });
}
