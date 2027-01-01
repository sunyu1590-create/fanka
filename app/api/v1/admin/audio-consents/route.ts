import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requireAdmin(req);
    const admin = adminClient();
    const status = req.nextUrl.searchParams.get("status") || "";
    let query = admin
      .from("audio_copyright_consents")
      .select("id,user_id,post_id,storage_path,original_filename,duration_sec,original_bytes,compressed_bytes,consent_text,terms_version,status,takedown_reason,handled_at,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (status === "active" || status === "taken_down") {
      query = query.eq("status", status);
    }
    const { data, error } = await query;
    dbError(error);
    const rows = (data || []) as Array<{
      id: string; user_id: string; post_id: string | null; storage_path: string;
      original_filename: string | null; duration_sec: number | null;
      original_bytes: number | null; compressed_bytes: number | null;
      consent_text: string; terms_version: string; status: string;
      takedown_reason: string | null; handled_at: string | null; created_at: string;
    }>;

    const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
    const postIds = [...new Set(rows.map((r) => r.post_id).filter((x): x is string => Boolean(x)))];
    const [profRes, postRes] = await Promise.all([
      userIds.length ? admin.from("profiles").select("id,nickname").in("id", userIds) : Promise.resolve({ data: [] }),
      postIds.length ? admin.from("posts").select("id,client_id,title,bgm_disabled").in("id", postIds) : Promise.resolve({ data: [] }),
    ]);
    const profMap = new Map(((profRes.data || []) as { id: string; nickname: string | null }[]).map((p) => [p.id, p.nickname || "用户"]));
    const postMap = new Map(((postRes.data || []) as { id: string; client_id: number; title: string; bgm_disabled: boolean }[]).map((p) => [p.id, p]));

    return {
      items: rows.map((r) => {
        const post = r.post_id ? postMap.get(r.post_id) : undefined;
        return {
          ...r,
          authorName: profMap.get(r.user_id) || "用户",
          postTitle: post?.title || null,
          postClientId: post?.client_id || null,
          bgmDisabled: Boolean(post?.bgm_disabled),
          audioUrl: `/api/v1/media?path=${encodeURIComponent(r.storage_path)}&redirect=1`,
        };
      }),
    };
  });
}

export async function PATCH(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const id = uuid(body.id, "记录编号");
    const action = body.action === "restore" ? "restore" : "takedown";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
    const admin = adminClient();

    const { data: row, error: fetchErr } = await admin
      .from("audio_copyright_consents")
      .select("id,post_id,storage_path")
      .eq("id", id)
      .maybeSingle();
    dbError(fetchErr);
    if (!row) throw new ApiError(404, "未找到该音频记录");

    const nowIso = new Date().toISOString();
    const isTakedown = action === "takedown";
    const reasonText = isTakedown ? (reason || "版权投诉或管理员下架") : null;
    const [blobUpd, consentUpd, postUpd] = await Promise.all([
      admin
        .from("audio_blobs")
        .update({
          status: isTakedown ? "taken_down" : "active",
          takedown_reason: reasonText,
        })
        .eq("storage_path", row.storage_path),
      admin
        .from("audio_copyright_consents")
        .update({
          status: isTakedown ? "taken_down" : "active",
          takedown_reason: reasonText,
          handled_by: user.id,
          handled_at: nowIso,
        })
        .eq("storage_path", row.storage_path),
      // 仅禁用/恢复背景音乐，绝不删除文章正文，并同步所有引用该音频的文章
      admin
        .from("posts")
        .update({
          bgm_disabled: isTakedown,
          bgm_disabled_reason: isTakedown ? (reason || "音乐已下架") : null,
        })
        .eq("bgm_path", row.storage_path),
    ]);
    dbError(blobUpd.error);
    dbError(consentUpd.error);
    dbError(postUpd.error);

    await admin.from("admin_action_logs").insert({
      actor_id: user.id,
      action: isTakedown ? "audio.takedown" : "audio.restore",
      target: id,
      detail: { storage_path: row.storage_path, post_id: row.post_id, reason },
    });

    return { ok: true, id, status: isTakedown ? "taken_down" : "active" };
  });
}
