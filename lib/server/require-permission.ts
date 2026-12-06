import type { NextRequest } from "next/server";
import { ApiError, context, dbError } from "@/lib/server/api";

export type StaffRole = "admin" | "content_manager" | "reviewer";
export type StaffPermission =
  | "content.read" | "content.review" | "content.manage"
  | "ai.read" | "ai.review" | "ai.manage" | "category.manage"
  | "reports.manage" | "appeals.manage" | "accounts.manage" | "comments.manage" | "keywords.manage" | "audit.read"
  // 控制中心 3.0：监控、网络、服务器、资源与安全权限彼此独立，按需授予。
  | "monitor.read" | "network.read" | "network.manage" | "server.read" | "server.manage"
  | "resources.manage" | "logs.read" | "security.manage" | "policy.manage"
  // 商城 2.0：经营、资金与审计权限分离，查看/审核/入账互不继承。
  | "store.read" | "store.manage" | "store.funds" | "store.audit"
  // HEIKA APPS：应用审核、运营管理与系统配置权限分离。
  | "apps.read" | "apps.review" | "apps.manage" | "apps.config";

const permissions: Record<StaffRole, ReadonlySet<StaffPermission>> = {
  admin: new Set([
    "content.read", "content.review", "content.manage", "ai.read", "ai.review", "ai.manage",
    "category.manage", "reports.manage", "appeals.manage", "accounts.manage", "comments.manage", "keywords.manage", "audit.read",
    "monitor.read", "network.read", "network.manage", "server.read", "server.manage",
    "resources.manage", "logs.read", "security.manage", "policy.manage",
    "store.read", "store.manage", "store.funds", "store.audit",
    "apps.read", "apps.review", "apps.manage", "apps.config",
  ]),
  content_manager: new Set([
    "content.read", "content.review", "content.manage", "ai.read", "ai.review", "ai.manage",
    "category.manage", "reports.manage", "appeals.manage", "comments.manage", "keywords.manage", "audit.read",
    "monitor.read", "network.read", "logs.read", "store.read",
    "apps.read", "apps.review", "apps.manage",
  ]),
  reviewer: new Set(["content.read", "content.review", "ai.read", "ai.review", "reports.manage", "appeals.manage", "comments.manage", "audit.read", "apps.read", "apps.review"]),
};

export function isStaffRole(role: unknown): role is StaffRole {
  return role === "admin" || role === "content_manager" || role === "reviewer";
}

export function roleHasPermission(role: unknown, permission: StaffPermission) {
  return isStaffRole(role) && permissions[role].has(permission);
}

export async function requirePermission(req: NextRequest, permission: StaffPermission) {
  const { db, user } = await context(req);
  const { data: profile, error } = await db.from("profiles").select("id,role,nickname").eq("id", user!.id).single();
  dbError(error);
  if (!profile || !roleHasPermission(profile.role, permission)) throw new ApiError(403, "没有执行此管理操作的权限");
  return { db, user: user!, profile: profile as { id: string; role: StaffRole; nickname: string } };
}
