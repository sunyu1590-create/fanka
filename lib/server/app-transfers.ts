import { ApiError, dbError } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { invalidateCachePrefix } from "@/lib/server/ttl-cache";

type AdminDb = ReturnType<typeof adminClient>;

function buildDeveloperSlug(userId: string) {
  return `dev-${userId.slice(0, 8)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Ensure a target user has an active developer profile so transferred apps can be managed immediately. */
export async function ensureDeveloperProfileForUser(admin: AdminDb, userId: string) {
  const { data: existing, error: findErr } = await admin
    .from("developers")
    .select("*")
    .eq("owner_user_id", userId)
    .maybeSingle();
  dbError(findErr);
  if (existing) {
    await admin
      .from("developer_members")
      .upsert({ developer_id: existing.id, user_id: userId, role: "owner", revoked_at: null }, { onConflict: "developer_id,user_id" });
    return existing;
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("nickname,avatar_url")
    .eq("id", userId)
    .maybeSingle();
  const rawName = String(profile?.nickname || "").trim();
  const displayName = rawName.length >= 2 ? rawName.slice(0, 60) : `开发者-${userId.slice(0, 6)}`;

  const { data: created, error: createErr } = await admin
    .from("developers")
    .insert({
      owner_user_id: userId,
      display_name: displayName,
      slug: buildDeveloperSlug(userId),
      bio: "",
      avatar_url: profile?.avatar_url || null,
    })
    .select("*")
    .single();
  dbError(createErr);

  await admin
    .from("developer_members")
    .upsert({ developer_id: created.id, user_id: userId, role: "owner", revoked_at: null }, { onConflict: "developer_id,user_id" });

  return created;
}

/** Reject self-service transfer if the app is actively linked to on-sale store products. */
export async function checkAppTransferEligibility(admin: AdminDb, appId: string) {
  const { data: links } = await admin
    .from("app_product_links")
    .select("product_id")
    .eq("app_id", appId)
    .eq("active", true);
  const productIds = (links || []).map((l) => String(l.product_id || "")).filter(Boolean);
  if (!productIds.length) return;
  const { data: products } = await admin
    .from("store_products")
    .select("id,status")
    .in("id", productIds);
  if ((products || []).some((p) => p.status === "on_sale")) {
    throw new ApiError(409, "该应用当前关联了在售付费商品，请先在工作台解绑或下架商品后再进行转让");
  }
}

export async function notifyTransferEvent(
  admin: AdminDb,
  recipientId: string,
  actorId: string,
  entityId: string,
  title: string,
) {
  try {
    await admin.from("app_notifications").insert({
      recipient_id: recipientId,
      actor_id: actorId,
      notification_type: "moderation",
      entity_id: entityId,
      title: title.slice(0, 180),
    });
  } catch {
    // Best-effort notification: never block ownership transfer on notification failure.
  }
}

export async function notifyAppSubscribers(
  admin: AdminDb,
  params: {
    appId: string;
    slug: string;
    appName: string;
    actorId: string;
    excludeUserId?: string | null;
    customNote?: string | null;
  },
) {
  try {
    const { data: rows } = await admin
      .from("app_platform_settings")
      .select("key,value")
      .like("key", "app_update_subs:%")
      .limit(500);
    const recipients: string[] = [];
    for (const row of rows || []) {
      const uid = String(row.key || "").replace(/^app_update_subs:/, "");
      if (!uid || uid === params.actorId || uid === params.excludeUserId) continue;
      const val = (row.value || {}) as { slugs?: unknown };
      if (Array.isArray(val.slugs) && val.slugs.includes(params.slug)) {
        recipients.push(uid);
      }
    }
    if (!recipients.length) return 0;
    const noteSuffix = params.customNote?.trim() ? `：${params.customNote.trim().slice(0, 72)}` : "，点击前往应用中心查看";
    const title = `订阅更新 ·《${params.appName}》发布了新动态${noteSuffix}`.slice(0, 180);
    await admin.from("app_notifications").insert(
      recipients.map((uid) => ({
        recipient_id: uid,
        actor_id: params.actorId,
        notification_type: "moderation",
        entity_id: params.appId,
        title,
      })),
    );
    return recipients.length;
  } catch {
    return 0;
  }
}

export async function completeAppTransfer(
  admin: AdminDb,
  transferRow: {
    id: string;
    app_id: string;
    direction: string;
    status: string;
    from_user_id: string;
    to_user_id: string;
  },
  actorUserId: string,
  options?: { isAdmin?: boolean; note?: string | null },
) {
  const now = new Date().toISOString();
  const targetDev = await ensureDeveloperProfileForUser(admin, transferRow.to_user_id);

  const { data: locked, error: lockErr } = await admin
    .from("app_transfer_requests")
    .update({
      status: "completed",
      to_developer_id: targetDev.id,
      reviewed_by: actorUserId,
      reviewed_at: now,
      response_note: options?.note ?? null,
      updated_at: now,
    })
    .eq("id", transferRow.id)
    .in("status", ["pending_recipient", "pending_owner", "pending_admin"])
    .select("*")
    .maybeSingle();
  dbError(lockErr);
  if (!locked) {
    throw new ApiError(409, "该转让/认领单已被处理或已失效");
  }

  const { data: appRow } = await admin
    .from("apps")
    .select("id,slug,source_type")
    .eq("id", transferRow.app_id)
    .maybeSingle();

  const appPatch: Record<string, unknown> = {
    owner_user_id: transferRow.to_user_id,
    developer_id: targetDev.id,
    updated_at: now,
  };
  if (transferRow.direction === "author_claim" && appRow?.source_type === "repost") {
    appPatch.source_type = "original";
  }

  const { error: appErr } = await admin
    .from("apps")
    .update(appPatch)
    .eq("id", transferRow.app_id);
  dbError(appErr);

  await admin.from("app_audit_events").insert({
    actor_id: actorUserId,
    target_type: "app",
    target_id: transferRow.app_id,
    action: options?.isAdmin ? "app_transfer_admin_completed" : "app_transfer_completed",
    reason: options?.note || (transferRow.direction === "author_claim" ? "原作者认领完成过户" : "应用所有权转让完成"),
  });

  const { data: revRow } = await admin
    .from("app_revisions")
    .select("name")
    .eq("app_id", transferRow.app_id)
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const appName = String(revRow?.name || appRow?.slug || "应用");

  await Promise.all([
    notifyTransferEvent(
      admin,
      transferRow.to_user_id,
      actorUserId,
      transferRow.app_id,
      `应用《${appName}》已成功过户至你的开发者工作台`,
    ),
    notifyTransferEvent(
      admin,
      transferRow.from_user_id,
      actorUserId,
      transferRow.app_id,
      `应用《${appName}》已完成所有权移交`,
    ),
  ]);

  invalidateCachePrefix("unified_search:");
  return { completed: true, transferId: transferRow.id, appId: transferRow.app_id, newDeveloperId: targetDev.id };
}
