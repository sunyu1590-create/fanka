import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requirePermission } from "@/lib/server/require-permission";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { isMissingColumnError } from "@/lib/server/comment-ai-screen";

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

type FeedbackRow = {
  id: string;
  user_id: string | null;
  category: string;
  message: string;
  status: string;
  review_note: string | null;
  attachment_path: string | null;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
  tags?: string[] | null;
  linked_version?: string | null;
  resolved_notice_sent_at?: string | null;
  reply_history?: unknown;
};

function parseCursor(raw: string | null): { createdAt: string; id: string } | null {
  if (!raw) return null;
  const idx = raw.indexOf("|");
  if (idx <= 0) return null;
  const createdAt = raw.slice(0, idx).trim();
  const id = raw.slice(idx + 1).trim();
  if (!createdAt || !UUID_RE.test(id)) return null;
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return null;
  return { createdAt: new Date(ts).toISOString(), id };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requirePermission(req, "reports.manage");
    const admin = adminClient();
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "open";
    if (!["open", "in_progress", "resolved", "dismissed", "all"].includes(status)) {
      throw new ApiError(400, "筛选状态无效");
    }
    const rawQ = (params.get("q") || "").trim().slice(0, 100);
    const tag = (params.get("tag") || "").trim().slice(0, 40);
    const cursor = parseCursor(params.get("cursor"));
    const page = Math.max(1, Math.min(10000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 20));

    const richFields = "id,user_id,category,message,status,review_note,attachment_path,handled_by,handled_at,created_at,tags,linked_version,resolved_notice_sent_at,reply_history";
    const legacyFields = "id,user_id,category,message,status,review_note,attachment_path,handled_by,handled_at,created_at";
    const needTotal = !cursor;

    const buildQuery = (fields: string, withTag: boolean) => {
      let query = admin
        .from("user_feedback")
        .select(fields, needTotal ? { count: "exact" } : undefined)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      if (status !== "all") query = query.eq("status", status);
      if (withTag && tag) query = query.contains("tags", [tag]);
      if (rawQ) {
        if (UUID_RE.test(rawQ) && rawQ.trim() === rawQ.match(UUID_RE)![0]) {
          query = query.or(`id.eq.${rawQ.match(UUID_RE)![0]},user_id.eq.${rawQ.match(UUID_RE)![0]}`);
        } else {
          const safeQ = rawQ.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").slice(0, 80);
          if (safeQ) query = query.or(`message.ilike.%${safeQ}%,review_note.ilike.%${safeQ}%`);
        }
      }
      if (cursor) {
        query = query.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`);
        query = query.limit(limit + 1);
      } else if (page > 1) {
        query = query.range((page - 1) * limit, page * limit);
      } else {
        query = query.limit(limit + 1);
      }
      return query;
    };

    const [primaryRes, openCnt, inProgCnt, resCnt, disCnt, tagsSampleRes] = await Promise.all([
      buildQuery(richFields, true),
      admin.from("user_feedback").select("id", { count: "exact", head: true }).eq("status", "open"),
      admin.from("user_feedback").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
      admin.from("user_feedback").select("id", { count: "exact", head: true }).eq("status", "resolved"),
      admin.from("user_feedback").select("id", { count: "exact", head: true }).eq("status", "dismissed"),
      admin.from("user_feedback").select("tags").limit(500),
    ]);

    let result = primaryRes;
    if (result.error && isMissingColumnError(result.error)) {
      if (tag) {
        return {
          items: [],
          counts: {
            open: openCnt.count || 0,
            in_progress: inProgCnt.count || 0,
            resolved: resCnt.count || 0,
            dismissed: disCnt.count || 0,
            all: (openCnt.count || 0) + (inProgCnt.count || 0) + (resCnt.count || 0) + (disCnt.count || 0),
          },
          next_cursor: null,
          has_more: false,
          total: 0,
          all_tags: [],
          page,
          limit,
        };
      }
      result = await buildQuery(legacyFields, false);
    }
    dbError(result.error);

    const rawRows = (result.data || []) as unknown as FeedbackRow[];
    const hasMore = rawRows.length > limit;
    const rows = hasMore ? rawRows.slice(0, limit) : rawRows;
    const last = rows[rows.length - 1];
    const nextCursor = hasMore && last ? `${last.created_at}|${last.id}` : null;

    const paths = rows.flatMap((item) => (item.attachment_path ? [item.attachment_path] : []));
    const profileIds = [...new Set(rows.flatMap((item) => [item.user_id, item.handled_by].filter((x): x is string => Boolean(x))))];

    const [signed, profilesRes] = await Promise.all([
      paths.length ? admin.storage.from("user-feedback").createSignedUrls(paths, 3600) : Promise.resolve({ data: [], error: null }),
      profileIds.length ? admin.from("profiles").select("id,nickname,avatar_url").in("id", profileIds) : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(signed.error);
    const urls = new Map((signed.data || []).flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])));
    const profileMap = new Map(
      (profilesRes.data || []).map((p) => [p.id, { nickname: p.nickname || "用户", avatar_url: p.avatar_url || null }]),
    );

    const tagSet = new Set<string>();
    if (!tagsSampleRes.error) {
      for (const r of (tagsSampleRes.data || []) as Array<{ tags?: string[] | null }>) {
        if (Array.isArray(r.tags)) {
          for (const t of r.tags) {
            const clean = String(t || "").trim();
            if (clean) tagSet.add(clean);
          }
        }
      }
    }

    const counts = {
      open: openCnt.count || 0,
      in_progress: inProgCnt.count || 0,
      resolved: resCnt.count || 0,
      dismissed: disCnt.count || 0,
      all: (openCnt.count || 0) + (inProgCnt.count || 0) + (resCnt.count || 0) + (disCnt.count || 0),
    };

    return {
      items: rows.map((item) => {
        const author = item.user_id ? profileMap.get(item.user_id) : undefined;
        const handler = item.handled_by ? profileMap.get(item.handled_by) : undefined;
        return {
          ...item,
          attachment_url: item.attachment_path ? urls.get(item.attachment_path) || null : null,
          author_nickname: author?.nickname || "匿名用户",
          author_avatar_url: author?.avatar_url || null,
          handler_nickname: handler?.nickname || null,
          tags: Array.isArray(item.tags) ? item.tags : [],
          linked_version: item.linked_version || null,
          resolved_notice_sent_at: item.resolved_notice_sent_at || null,
          reply_history: Array.isArray(item.reply_history) ? item.reply_history : [],
        };
      }),
      counts,
      next_cursor: nextCursor,
      has_more: hasMore,
      total: needTotal ? (result.count || 0) : null,
      all_tags: [...tagSet].sort(),
      page,
      limit,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requirePermission(req, "reports.manage");
    const admin = adminClient();
    const body = await jsonBody(req);
    if (String(body.action || "") !== "batch_notify_version") {
      throw new ApiError(400, "不支持的反馈批量操作");
    }
    const version = textField(body.version, "版本号", 1, 40);
    const customMsg = typeof body.message === "string" && body.message.trim().length > 0
      ? body.message.trim().slice(0, 800)
      : `感谢你的反馈！你反馈的问题已在 ${version} 版本中修复或优化，欢迎更新体验。`;

    const { data: rows, error } = await admin
      .from("user_feedback")
      .select("id,user_id,status,linked_version,resolved_notice_sent_at")
      .eq("linked_version", version)
      .is("resolved_notice_sent_at", null)
      .limit(500);
    if (error && isMissingColumnError(error)) {
      throw new ApiError(503, "数据库尚未迁移反馈关联版本字段");
    }
    dbError(error);
    const targets = rows || [];
    if (!targets.length) return { notified: 0, version };

    const nowIso = new Date().toISOString();
    const ids = targets.map((t) => String(t.id));
    const { error: updErr } = await admin
      .from("user_feedback")
      .update({
        status: "resolved",
        resolved_notice_sent_at: nowIso,
        handled_by: user.id,
        handled_at: nowIso,
      })
      .in("id", ids);
    dbError(updErr);

    const userIds = [...new Set(targets.map((t) => t.user_id).filter((x): x is string => Boolean(x)))];
    await Promise.all(
      userIds.map((uid) =>
        dispatchUserInboxNotice(admin, {
          userId: uid,
          actorId: user.id,
          title: `反馈已在 ${version} 版本解决`,
          body: customMsg,
          actionLabel: "查看反馈",
          actionUrl: "/?settings=feedback",
        }),
      ),
    );

    await recordModerationAudit(admin, {
      actorId: user.id,
      action: "user_feedback_batch_notify_version",
      targetType: "user_feedback",
      targetId: version,
      reason: `批量通知 ${version} 版本关联反馈用户（${targets.length} 条）`,
      details: { version, count: targets.length, notified_users: userIds.length },
    });

    return { notified: targets.length, users: userIds.length, version };
  });
}
