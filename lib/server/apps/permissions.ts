import { ApiError } from "@/lib/server/api";
import { roleHasPermission } from "@/lib/server/require-permission";
import { appsAdminDb } from "./db";

export type DeveloperRole = "owner" | "admin" | "editor" | "viewer";

export async function getUserStaffRole(userId: string): Promise<string | null> {
  const db = appsAdminDb();
  const { data } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
  return (data?.role as string | undefined) || null;
}

export async function getDeveloperMembership(
  userId: string,
  appId: string,
): Promise<{ isOwner: boolean; memberRole: DeveloperRole | null; isStaff: boolean; staffRole: string | null }> {
  const db = appsAdminDb();
  const [{ data: app }, staffRole] = await Promise.all([
    db.from("apps").select("id,owner_user_id,developer_id,deleted_at").eq("id", appId).maybeSingle(),
    getUserStaffRole(userId),
  ]);

  if (!app || app.deleted_at) {
    throw new ApiError(404, "应用不存在");
  }

  const isStaff = roleHasPermission(staffRole, "apps.read");
  if (app.owner_user_id === userId) {
    return { isOwner: true, memberRole: "owner", isStaff, staffRole };
  }

  const { data: member } = await db
    .from("app_developer_members")
    .select("role,status")
    .eq("developer_id", app.developer_id)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();

  const memberRole = (member?.role as DeveloperRole | undefined) || null;
  return { isOwner: false, memberRole, isStaff, staffRole };
}

export async function requireAppEditorAccess(userId: string, appId: string) {
  const access = await getDeveloperMembership(userId, appId);
  const canEdit =
    access.isOwner ||
    access.memberRole === "owner" ||
    access.memberRole === "admin" ||
    access.memberRole === "editor";
  if (!canEdit) {
    throw new ApiError(403, "没有修改该应用的权限");
  }
  return access;
}

export async function ensureCanViewApp(app: { status: string; deleted_at?: string | null; owner_user_id: string; developer_id: string }, userId: string | null) {
  if (app.deleted_at) throw new ApiError(404, "应用不存在");
  if (app.status === "published") return;
  if (!userId) throw new ApiError(404, "应用不存在或未上架");

  if (app.owner_user_id === userId) return;
  const db = appsAdminDb();
  const [{ data: member }, staffRole] = await Promise.all([
    db
      .from("app_developer_members")
      .select("id")
      .eq("developer_id", app.developer_id)
      .eq("user_id", userId)
      .eq("status", "active")
      .maybeSingle(),
    getUserStaffRole(userId),
  ]);
  if (member || roleHasPermission(staffRole, "apps.read")) return;
  throw new ApiError(404, "应用不存在或未上架");
}
