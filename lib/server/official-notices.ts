import { dbError } from "@/lib/server/api";

type OfficialNoticeRow = {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  action_label: string | null;
  action_url: string | null;
  audience: string;
  target_user_id: string | null;
  published_at: string;
};

export type VisibleOfficialNotice = OfficialNoticeRow & {
  delivered_at: string;
  read_at: string | null;
};

const NOTICE_FIELDS = "id,title,body,image_url,action_label,action_url,audience,target_user_id,published_at";

/**
 * 读取某个用户应当看到的官方公告：
 * - target_user_id 为空：全员/档位广播公告（按 audience 过滤，新注册用户也能看到历史公告）
 * - target_user_id 等于当前用户：定向的处置/审核通知
 * 同时对缺失的收件记录做幂等补投，保证已读状态和未读数可追踪。
 */
export async function loadVisibleOfficialNotices(
  admin: ReturnType<typeof import("@/lib/server/admin-client").adminClient>,
  userId: string,
  tier: string | null,
  limit = 100,
): Promise<VisibleOfficialNotice[]> {
  const normalizedTier = (tier || "free").toLowerCase();
  const audiences = [...new Set(["all", normalizedTier])];
  const [broadcast, targeted] = await Promise.all([
    admin
      .from("official_notices")
      .select(NOTICE_FIELDS)
      .is("target_user_id", null)
      .in("audience", audiences)
      .order("published_at", { ascending: false })
      .limit(limit),
    admin
      .from("official_notices")
      .select(NOTICE_FIELDS)
      .eq("target_user_id", userId)
      .order("published_at", { ascending: false })
      .limit(limit),
  ]);
  dbError(broadcast.error);
  dbError(targeted.error);
  const byId = new Map<string, OfficialNoticeRow>();
  for (const row of [...((targeted.data || []) as OfficialNoticeRow[]), ...((broadcast.data || []) as OfficialNoticeRow[])]) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  const notices = [...byId.values()]
    .sort((left, right) => Date.parse(right.published_at) - Date.parse(left.published_at))
    .slice(0, limit);
  if (!notices.length) return [];

  const ids = notices.map((notice) => notice.id);
  const receipts = await admin
    .from("official_notice_recipients")
    .select("notice_id,delivered_at,read_at")
    .eq("user_id", userId)
    .in("notice_id", ids);
  dbError(receipts.error);
  const receiptById = new Map(
    ((receipts.data || []) as Array<{ notice_id: string; delivered_at: string | null; read_at: string | null }>)
      .map((row) => [row.notice_id, row]),
  );

  const missing = notices.filter((notice) => !receiptById.has(notice.id));
  if (missing.length) {
    const rows = missing.map((notice) => ({
      notice_id: notice.id,
      user_id: userId,
      delivered_at: notice.published_at,
    }));
    const inserted = await admin
      .from("official_notice_recipients")
      .upsert(rows, { onConflict: "notice_id,user_id", ignoreDuplicates: true });
    dbError(inserted.error);
  }

  return notices.map((notice) => {
    const receipt = receiptById.get(notice.id);
    return {
      ...notice,
      delivered_at: receipt?.delivered_at || notice.published_at,
      read_at: receipt?.read_at ?? null,
    };
  });
}

/** 把当前用户可见的全部官方公告标记为已读（含缺失收件记录时的补投）。 */
export async function markVisibleOfficialNoticesRead(
  admin: ReturnType<typeof import("@/lib/server/admin-client").adminClient>,
  userId: string,
  tier: string | null,
  now: string,
) {
  const notices = await loadVisibleOfficialNotices(admin, userId, tier, 200);
  if (!notices.length) return 0;
  const ids = notices.map((notice) => notice.id);
  const updated = await admin
    .from("official_notice_recipients")
    .update({ read_at: now })
    .eq("user_id", userId)
    .in("notice_id", ids)
    .is("read_at", null)
    .select("notice_id");
  dbError(updated.error);
  return updated.data?.length || 0;
}

export async function userMembershipTier(
  db: ReturnType<typeof import("@/lib/server/admin-client").adminClient>,
  userId: string,
) {
  const profile = await db.from("profiles").select("membership_tier").eq("id", userId).maybeSingle();
  dbError(profile.error);
  return (profile.data?.membership_tier as string | null) || "free";
}
