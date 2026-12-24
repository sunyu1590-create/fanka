import type { adminClient } from "@/lib/server/admin-client";

export type InboxNoticeInput = {
  userId: string | null | undefined;
  title: string;
  body: string;
  actionLabel?: string | null;
  actionUrl?: string | null;
  actorId?: string | null;
  imageUrl?: string | null;
};

/**
 * 统一向用户私聊页「系统通知 / 官方通知中心」投递定向通知：
 * 写入 official_notices(target_user_id) + official_notice_recipients，
 * 网页端与原生 Android 端私聊页顶部的「系统通知」入口与未读红点会自动一体化展示。
 */
export async function dispatchUserInboxNotice(
  admin: ReturnType<typeof adminClient>,
  input: InboxNoticeInput,
): Promise<string | null> {
  const userId = String(input.userId || "").trim();
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const title = String(input.title || "").trim().slice(0, 120);
  const body = String(input.body || "").trim().slice(0, 1800);
  if (!title || !body) return null;

  try {
    const { data: notice, error } = await admin
      .from("official_notices")
      .insert({
        title,
        body,
        image_url: input.imageUrl ?? null,
        action_label: input.actionLabel ? String(input.actionLabel).trim().slice(0, 28) : null,
        action_url: input.actionUrl ? String(input.actionUrl).trim().slice(0, 300) : null,
        audience: "all",
        target_user_id: userId,
        created_by: input.actorId && /^[0-9a-f-]{36}$/i.test(input.actorId) ? input.actorId : null,
      })
      .select("id")
      .single();
    if (error || !notice?.id) {
      console.warn("[inbox-notices] insert official_notices failed", error?.message);
      return null;
    }
    const { error: recErr } = await admin
      .from("official_notice_recipients")
      .insert({ notice_id: notice.id, user_id: userId });
    if (recErr) {
      console.warn("[inbox-notices] insert recipient failed", recErr.message);
    }
    return String(notice.id);
  } catch (err) {
    console.warn("[inbox-notices] dispatch skipped", err instanceof Error ? err.message : err);
    return null;
  }
}
