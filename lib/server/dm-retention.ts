import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/server/admin-client";
import { resolveUserEntitlements } from "@/lib/server/entitlements";
import { dmExpiresAt, dmFileLimitBytes, dmRetentionDays, normalizeDmTier, type DmMembershipTier } from "@/lib/dm-files";

const CHAT_BUCKET = "heika-chat";
const LEGACY_ATTACHMENT_BUCKET = "post-attachments";

export type DmSenderPolicy = {
  tier: DmMembershipTier;
  days: number;
  maxBytes: number;
  expiresAt: string;
};

/** 按发送者当前有效会员等级计算私聊媒体上限与保留期。 */
export async function resolveDmSenderPolicy(userId: string): Promise<DmSenderPolicy> {
  const admin = adminClient();
  const entitlements = await resolveUserEntitlements(admin, userId);
  const tier = normalizeDmTier(entitlements.membership.tier);
  return {
    tier,
    days: dmRetentionDays(tier),
    maxBytes: dmFileLimitBytes(tier),
    expiresAt: dmExpiresAt(tier),
  };
}

type ExpiredRow = {
  id: string;
  conversation_id: string;
  media_path: string | null;
  media_kind: string | null;
  metadata: Record<string, unknown> | null;
};

async function collectStorageTargets(db: SupabaseClient, row: ExpiredRow) {
  const targets: Array<{ bucket: string; path: string }> = [];
  if (row.media_path) targets.push({ bucket: CHAT_BUCKET, path: row.media_path });
  const file = row.metadata && typeof row.metadata === "object"
    ? (row.metadata as { file?: { path?: string; bucket?: string } }).file
    : undefined;
  if (file?.path) {
    targets.push({ bucket: file.bucket || (file.path.startsWith("heika-chat:") ? CHAT_BUCKET : LEGACY_ATTACHMENT_BUCKET), path: file.path });
  }
  return targets;
}

/**
 * 清理到期私聊媒体：物理删除存储文件，消息行改为“已过期”占位。
 * 所有类型（图片、PDF、Word 及其他私聊文件）统一按到期时间清理，没有例外。
 */
export async function cleanupExpiredDmMedia(options: { limit?: number } = {}) {
  const db = adminClient();
  const limit = Math.max(1, Math.min(500, options.limit ?? 200));
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("dm_messages")
    .select("id,conversation_id,media_path,media_kind,metadata")
    .lte("media_expires_at", now)
    .is("media_expired_at", null)
    .order("media_expires_at", { ascending: true })
    .limit(limit);
  if (error || !data?.length) return { scanned: 0, cleaned: 0, removedFiles: 0 };

  let cleaned = 0;
  let removedFiles = 0;
  for (const raw of data as unknown as ExpiredRow[]) {
    const targets = await collectStorageTargets(db, raw);
    // 按桶分组删除；桶内对象不存在时也继续把消息标记为已过期，避免死循环重试。
    const byBucket = new Map<string, string[]>();
    for (const target of targets) {
      const list = byBucket.get(target.bucket) || [];
      list.push(target.path);
      byBucket.set(target.bucket, list);
    }
    let removed = 0;
    for (const [bucket, paths] of byBucket) {
      const { error: removeError } = await db.storage.from(bucket).remove(paths);
      if (!removeError) removed += paths.length;
    }
    const meta = raw.metadata && typeof raw.metadata === "object" ? { ...(raw.metadata as Record<string, unknown>) } : {};
    if (meta.file && typeof meta.file === "object") {
      const file = { ...(meta.file as Record<string, unknown>), expired: true, path: null };
      meta.file = file;
    }
    meta.expired_at = now;
    const { error: updateError } = await db.from("dm_messages").update({
      media_path: null,
      media_expired_at: now,
      media_expires_at: null,
      metadata: meta,
    }).eq("id", raw.id);
    if (!updateError) {
      cleaned += 1;
      removedFiles += removed;
    }
  }
  return { scanned: data.length, cleaned, removedFiles };
}

let lastCleanupAt = 0;
/** 在消息接口里低频顺带触发清理，保证没有外部 cron 时也会按时释放存储。 */
export async function maybeCleanupExpiredDmMedia() {
  const now = Date.now();
  if (now - lastCleanupAt < 5 * 60 * 1000) return;
  lastCleanupAt = now;
  try {
    await cleanupExpiredDmMedia({ limit: 100 });
  } catch {
    /* 清理失败不阻塞消息读取，下次请求再试 */
  }
}
