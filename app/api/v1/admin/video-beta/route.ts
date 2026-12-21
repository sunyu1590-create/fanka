import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { generateVideoBetaCode, hashVideoBetaCode } from "@/lib/server/video-beta";

export const dynamic = "force-dynamic";

async function requireAdmin(req: NextRequest) {
  const { user } = await context(req);
  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user!.id).maybeSingle();
  const role = String(profile?.role || "").toLowerCase();
  if (role !== "admin" && role !== "super_admin") {
    throw new ApiError(403, "仅管理员可管理视频 Beta 权限");
  }
  return { user: user!, admin };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { admin } = await requireAdmin(req);
    const [grantsRes, codesRes] = await Promise.all([
      admin
        .from("video_beta_grants")
        .select("user_id,source,note,revoked_at,created_at,updated_at")
        .order("updated_at", { ascending: false })
        .limit(100),
      admin
        .from("video_beta_codes")
        .select("id,label,status,redeemed_by,redeemed_at,expires_at,created_at")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    const rawGrants = grantsRes.data || [];
    const userIds = [...new Set([
      ...rawGrants.map((g) => String(g.user_id || "")),
      ...(codesRes.data || []).map((c) => String(c.redeemed_by || "")),
    ].filter(Boolean))];
    const profilesMap = new Map<string, { nickname: string; role: string }>();
    if (userIds.length) {
      const { data: profs } = await admin
        .from("profiles")
        .select("id,nickname,role")
        .in("id", userIds);
      for (const p of profs || []) {
        profilesMap.set(String(p.id), {
          nickname: String(p.nickname || "未命名用户"),
          role: String(p.role || "member"),
        });
      }
    }
    return {
      grants: rawGrants.map((g) => ({
        ...g,
        nickname: profilesMap.get(String(g.user_id))?.nickname || null,
        role: profilesMap.get(String(g.user_id))?.role || null,
      })),
      codes: (codesRes.data || []).map((c) => ({
        ...c,
        redeemed_by_name: c.redeemed_by ? profilesMap.get(String(c.redeemed_by))?.nickname || null : null,
      })),
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user, admin } = await requireAdmin(req);
    const body = await jsonBody(req);
    const action = String(body.action || "").trim();

    if (action === "grant") {
      const targetUserId = uuid(body.userId, "用户 ID");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 80) : "后台手动开通";
      const { error } = await admin.from("video_beta_grants").upsert(
        {
          user_id: targetUserId,
          source: "manual",
          granted_by: user.id,
          note,
          revoked_at: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
      dbError(error);
      try {
        await admin.from("app_notifications").insert({
          recipient_id: targetUserId,
          notification_type: "system",
          entity_id: `video-beta-grant-${targetUserId}`,
          title: "已获得视频发布 Beta 权限",
          body: "管理员已为你开通视频发布权限，点击前往体验",
          link_url: "/?video=1",
        });
      } catch {
        // best-effort
      }
      return { ok: true, granted: true, userId: targetUserId };
    }

    if (action === "revoke") {
      const targetUserId = uuid(body.userId, "用户 ID");
      const { error } = await admin
        .from("video_beta_grants")
        .update({ revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("user_id", targetUserId);
      dbError(error);
      return { ok: true, granted: false, userId: targetUserId };
    }

    if (action === "generate_codes") {
      const count = Math.max(1, Math.min(50, Math.floor(Number(body.count) || 5)));
      const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 60) : "视频 Beta 邀请码";
      const expiresDays = Number(body.expiresDays) > 0 ? Math.min(365, Math.floor(Number(body.expiresDays))) : null;
      const expiresAt = expiresDays ? new Date(Date.now() + expiresDays * 86_400_000).toISOString() : null;

      const plainCodes: string[] = [];
      const rows = Array.from({ length: count }, () => {
        const plain = generateVideoBetaCode();
        plainCodes.push(plain);
        return {
          code_hash: hashVideoBetaCode(plain),
          label,
          status: "unused",
          created_by: user.id,
          expires_at: expiresAt,
        };
      });
      const { error } = await admin.from("video_beta_codes").insert(rows);
      dbError(error);
      return { ok: true, codes: plainCodes, expiresAt };
    }

    if (action === "disable_code") {
      const id = uuid(body.id, "邀请码 ID");
      const { error } = await admin
        .from("video_beta_codes")
        .update({ status: "disabled" })
        .eq("id", id)
        .eq("status", "unused");
      dbError(error);
      return { ok: true };
    }

    throw new ApiError(400, "未知操作类型");
  });
}
