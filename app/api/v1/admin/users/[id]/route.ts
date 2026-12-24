import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { requireAdmin } from "@/lib/server/require-admin";
import { adminClient } from "@/lib/server/admin-client";
import { resolveUserEntitlements } from "@/lib/server/entitlements";
import { shanghaiDayStartIso } from "@/lib/server/email-stats";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";

type AdminAuthProfile = {
  email?: string | null;
  phone?: string | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
  email_confirmed_at?: string | null;
  password_configured?: boolean;
  password_algorithm?: string | null;
  password_hash_prefix?: string | null;
  password_hash_length?: number | null;
  updated_at?: string | null;
};

function maskEmail(email: string) {
  if (!email) return "";
  const [local, domain] = email.split("@");
  if (!domain) return email.slice(0, 2) + "***";
  const visible = local.length <= 2 ? local[0] || "*" : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db } = await requireAdmin(req);
    const id = uuid((await params).id);
    const admin = adminClient();

    const [
      profileRes,
      authRes,
      authProfileRes,
      phoneRes,
      membershipRes,
      entitlements,
      communityRestrRes,
      abilityRestrRes,
      postsRes,
      reviewsRes,
      storeAccountRes,
      auditRes,
      membershipEventsRes,
    ] = await Promise.all([
      admin.from("profiles").select("id,nickname,bio,avatar_url,role,membership_tier,timezone,created_at,role_updated_at").eq("id", id).maybeSingle(),
      admin.auth.admin.getUserById(id),
      admin.rpc("admin_user_auth_profile", { p_uid: id }),
      admin.from("account_phones").select("phone,created_at,updated_at").eq("user_id", id).maybeSingle(),
      admin.from("user_memberships").select("user_id,tier,starts_at,expires_at,is_permanent,pending_tier,pending_days,source,updated_at,updated_by").eq("user_id", id).maybeSingle(),
      resolveUserEntitlements(db, id),
      admin.from("community_restrictions").select("user_id,active,restricted_until,reason,updated_at").eq("user_id", id).maybeSingle(),
      admin.from("account_ability_restrictions").select("id,ability,active,until,reason,created_at").eq("user_id", id).eq("active", true),
      admin.from("posts").select("id,client_id,title,channel,status,created_at").eq("author_id", id).eq("is_demo", false).order("created_at", { ascending: false }).limit(15),
      admin.from("ai_revision_reviews").select("id,post_id,status,reason,created_at").eq("author_id", id).order("created_at", { ascending: false }).limit(10),
      admin.from("store_creator_accounts").select("user_id,status,available_cents,pending_cents,total_earned_cents").eq("user_id", id).maybeSingle(),
      admin.from("moderation_audit_logs").select("id,actor_id,action,reason,details,created_at").eq("target_id", id).order("created_at", { ascending: false }).limit(20),
      admin.from("membership_events").select("id,actor_id,event_type,tier,source,details,created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20),
    ]);

    dbError(profileRes.error);
    if (!profileRes.data) throw new ApiError(404, "用户不存在");

    const rawEmail = (authRes.error ? "" : authRes.data.user?.email || "") ||
      (authProfileRes.data as AdminAuthProfile | null)?.email || "";
    const authProfile = (authProfileRes.data && typeof authProfileRes.data === "object"
      ? authProfileRes.data
      : null) as AdminAuthProfile | null;

    const dayStart = shanghaiDayStartIso();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const [todayEmailsRes, weekEmailsRes, recentEmailLogsRes] = rawEmail
      ? await Promise.all([
          admin.from("email_verification_codes").select("id", { count: "exact", head: true }).eq("email", rawEmail.toLowerCase()).gte("created_at", dayStart),
          admin.from("email_verification_codes").select("id", { count: "exact", head: true }).eq("email", rawEmail.toLowerCase()).gte("created_at", weekAgo),
          admin.from("email_send_logs").select("id,purpose,status,error,created_at").eq("email", rawEmail.toLowerCase()).order("created_at", { ascending: false }).limit(10),
        ])
      : [{ count: 0, error: null }, { count: 0, error: null }, { data: [], error: null }];
    dbError(todayEmailsRes.error);
    dbError(weekEmailsRes.error);
    dbError(recentEmailLogsRes.error);
    const recentEmailLogs = recentEmailLogsRes.data || [];
    const lastSentLog = recentEmailLogs.find((item) => item.status === "sent");

    return {
      profile: {
        ...profileRes.data,
        email_masked: maskEmail(rawEmail),
      },
      account: {
        email: rawEmail || null,
        phone: (phoneRes.data as { phone?: string } | null)?.phone || authProfile?.phone || null,
        phone_updated_at: (phoneRes.data as { updated_at?: string } | null)?.updated_at || null,
        created_at: authProfile?.created_at || null,
        last_sign_in_at: authProfile?.last_sign_in_at || null,
        email_confirmed_at: authProfile?.email_confirmed_at || null,
      },
      password: {
        configured: Boolean(authProfile?.password_configured),
        algorithm: authProfile?.password_algorithm || null,
        hash_prefix: authProfile?.password_hash_prefix || null,
        hash_length: authProfile?.password_hash_length ?? null,
        updated_at: authProfile?.updated_at || null,
      },
      emails: {
        today: todayEmailsRes.count || 0,
        last_7d: weekEmailsRes.count || 0,
        last_sent_at: lastSentLog?.created_at || null,
        recent: recentEmailLogs,
      },
      membership: membershipRes.data || null,
      entitlements,
      community_restriction: communityRestrRes.data || null,
      ability_restrictions: abilityRestrRes.data || [],
      recent_posts: postsRes.data || [],
      recent_reviews: reviewsRes.data || [],
      store_account: storeAccountRes.data || null,
      audit_logs: auditRes.data || [],
      membership_events: membershipEventsRes.data || [],
    };
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const body = await jsonBody(req);
    const id = uuid((await params).id);
    const values: Record<string, string | null> = {};
    if (body.role !== undefined) {
      if (!["member", "admin", "content_manager", "reviewer"].includes(String(body.role))) throw new ApiError(400, "账号角色无效");
      if (id === user.id && body.role !== "admin") throw new ApiError(400, "不能移除自己的管理员权限");
      values.role = String(body.role);
    }
    if (body.membership_tier !== undefined && !["free", "plus", "pro"].includes(String(body.membership_tier))) {
      throw new ApiError(400, "会员等级无效");
    }
    const hasRestriction = body.community_restriction !== undefined;
    const hasPunishment = body.punishment !== undefined;
    if (!Object.keys(values).length && body.membership_tier === undefined && !hasRestriction && !hasPunishment) throw new ApiError(400, "没有可更新的账号设置");

    let resultProfile: Record<string, unknown> | null = null;
    if (Object.keys(values).length) {
      const reason = typeof body.reason === "string" && body.reason.trim().length >= 3 ? body.reason.trim() : `管理角色设为 ${String(body.role)}`;
      const result = await db.from("profiles").update(values).eq("id", id).select("id,nickname,role,membership_tier,role_updated_at").single();
      if (result.error?.message.includes("last administrator")) throw new ApiError(409, "系统至少需要保留一位超级管理员");
      dbError(result.error);
      resultProfile = result.data;
      await recordModerationAudit(db, { actorId: user.id, action: body.role === "member" ? "staff_role_removed" : "staff_role_assigned", targetType: "user", targetId: id, reason });
    }

    if (body.membership_tier !== undefined) {
      const result = await db.rpc("set_membership_tier", { p_profile_id: id, p_membership_tier: String(body.membership_tier) });
      dbError(result.error);
      await recordModerationAudit(db, { actorId: user.id, action: "membership_tier_changed", targetType: "user", targetId: id, reason: `会员等级设为 ${String(body.membership_tier)}` });
    }

    let restriction: Record<string, unknown> | null = null;
    if (hasRestriction) {
      const input = body.community_restriction;
      if (!input || typeof input !== "object" || typeof (input as Record<string, unknown>).active !== "boolean") throw new ApiError(400, "账号限制设置无效");
      const active = (input as Record<string, unknown>).active as boolean;
      const target = await db.from("profiles").select("role,nickname").eq("id", id).single();
      dbError(target.error);
      if (!target.data) throw new ApiError(404, "用户不存在");
      if (target.data.role === "admin") throw new ApiError(400, "超级管理员账号不支持社区发言限制");
      if (active) {
        const rawUntil = (input as Record<string, unknown>).restricted_until;
        let restrictedUntil: string | null = null;
        if (rawUntil !== null && rawUntil !== undefined) {
          if (typeof rawUntil !== "string" || !Number.isFinite(Date.parse(rawUntil))) throw new ApiError(400, "限制时长无效");
          const end = new Date(rawUntil);
          const maxEnd = Date.now() + 31 * 24 * 60 * 60 * 1000;
          if (end.getTime() <= Date.now() || end.getTime() > maxEnd) throw new ApiError(400, "限制时长需在现在到 30 天内");
          restrictedUntil = end.toISOString();
        }
        const reason = textField((input as Record<string, unknown>).reason, "限制原因", 3, 500);
        const { data, error } = await db.from("community_restrictions").upsert({
          user_id: id, active: true, restricted_until: restrictedUntil, reason, set_by: user.id, updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" }).select("user_id,active,restricted_until,reason,updated_at").single();
        dbError(error);
        restriction = data;
        await recordModerationAudit(db, { actorId: user.id, action: "community_restriction_set", targetType: "user", targetId: id, reason, details: { restrictedUntil, permanent: restrictedUntil === null } });
        await dispatchUserInboxNotice(adminClient(), {
          userId: id,
          actorId: user.id,
          title: "账号禁言/发言受限通知",
          body: `你的账号已被管理员限制社区发言（${restrictedUntil ? `至 ${new Date(restrictedUntil).toLocaleString("zh-CN")}` : "永久生效"}）。\n\n原因：${reason}\n\n如有异议，可在「设置 · 帮助与反馈」中提交申诉。`,
          actionLabel: "去申诉",
          actionUrl: "/?settings=feedback",
        });
      } else {
        const { data, error } = await db.from("community_restrictions").delete().eq("user_id", id).select("user_id").maybeSingle();
        dbError(error);
        await recordModerationAudit(db, { actorId: user.id, action: "community_restriction_removed", targetType: "user", targetId: id, reason: "解除社区发言限制" });
        await dispatchUserInboxNotice(adminClient(), {
          userId: id,
          actorId: user.id,
          title: "账号发言限制已解除",
          body: "你的社区发言限制已由管理员解除，现已恢复正常使用。",
        });
        restriction = null;
        void data;
      }
    }

    let punishmentResult: Record<string, unknown> | null = null;
    if (hasPunishment) {
      const p = body.punishment as Record<string, unknown> | null;
      const pType = String(p?.type || "");
      const allowedTypes = new Set(["mute", "ban_publish", "ban_account", "ban_works", "unban_all"]);
      if (!p || !allowedTypes.has(pType)) throw new ApiError(400, "处罚类型无效");

      const admin = adminClient();
      const target = await admin.from("profiles").select("role,nickname").eq("id", id).maybeSingle();
      if (!target.data) throw new ApiError(404, "用户不存在");
      if (target.data.role === "admin") throw new ApiError(400, "超级管理员账号受保护，不可执行处罚");

      const reason = pType === "unban_all"
        ? (typeof p.reason === "string" && p.reason.trim() ? p.reason.trim().slice(0, 300) : "管理员解除全部处罚")
        : textField(p.reason, "处罚原因", 3, 500);

      const durationHours: Record<string, number | null> = {
        "1h": 1,
        "24h": 24,
        "3d": 72,
        "7d": 168,
        "30d": 720,
        permanent: null,
      };
      const durKey = String(p.duration || "7d");
      const hours = durKey in durationHours ? durationHours[durKey] : 168;
      const untilIso = hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null;
      const durationText = untilIso ? `至 ${new Date(untilIso).toLocaleString("zh-CN")}` : "永久生效";
      const hideWorks = p.hideExistingWorks === true || pType === "ban_works";
      let hiddenWorksCount = 0;

      if (pType === "unban_all") {
        await Promise.all([
          admin.from("community_restrictions").delete().eq("user_id", id),
          admin.from("account_ability_restrictions").update({ active: false }).eq("user_id", id).eq("active", true),
        ]);
        await recordModerationAudit(admin, {
          actorId: user.id,
          action: "user_punishment_cleared",
          targetType: "user",
          targetId: id,
          reason,
        });
        await dispatchUserInboxNotice(admin, {
          userId: id,
          actorId: user.id,
          title: "账号处罚已全部解除",
          body: `管理员已解除你账号的禁言、发布限制与封禁状态。\n\n说明：${reason}`,
        });
        punishmentResult = { type: pType, cleared: true };
      } else {
        const abilityMap: Record<string, string[]> = {
          mute: ["comment", "dm"],
          ban_publish: ["publish", "upload"],
          ban_works: ["publish", "upload"],
          ban_account: ["login", "browse", "publish", "comment", "dm", "upload"],
        };
        const abilities = abilityMap[pType] || [];
        if (abilities.length) {
          const rows = abilities.map((ability) => ({
            user_id: id,
            ability,
            until: untilIso,
            reason,
            created_by: user.id,
            active: true,
          }));
          const { error: abErr } = await admin.from("account_ability_restrictions").upsert(rows, { onConflict: "user_id,ability" });
          dbError(abErr);
        }
        if (pType === "mute" || pType === "ban_account") {
          const { error: crErr } = await admin.from("community_restrictions").upsert({
            user_id: id,
            active: true,
            restricted_until: untilIso,
            reason,
            set_by: user.id,
            updated_at: new Date().toISOString(),
          }, { onConflict: "user_id" });
          dbError(crErr);
        }
        if (hideWorks) {
          const { data: hiddenRows, error: hideErr } = await admin
            .from("posts")
            .update({ status: "hidden", updated_at: new Date().toISOString() })
            .eq("author_id", id)
            .in("status", ["published", "pending_review"])
            .select("id");
          dbError(hideErr);
          hiddenWorksCount = (hiddenRows || []).length;
        }

        const labelMap: Record<string, string> = {
          mute: "禁言（禁止评论与私信）",
          ban_publish: "禁止发布内容与上传",
          ban_works: "封禁全部作品并禁止发布",
          ban_account: "封禁账号",
        };
        await recordModerationAudit(admin, {
          actorId: user.id,
          action: `user_punishment_${pType}`,
          targetType: "user",
          targetId: id,
          reason,
          details: { duration: durKey, until: untilIso, abilities, hiddenWorksCount },
        });
        await dispatchUserInboxNotice(admin, {
          userId: id,
          actorId: user.id,
          title: `账号处罚通知：${labelMap[pType]}`,
          body: `你的账号已被管理员执行「${labelMap[pType]}」处罚（${durationText}）。${hiddenWorksCount > 0 ? `\n同步下架历史作品：${hiddenWorksCount} 篇。` : ""}\n\n处罚原因：${reason}\n\n如有异议，可在「设置 · 帮助与反馈」中提交申诉。`,
          actionLabel: "去申诉",
          actionUrl: "/?settings=feedback",
        });
        punishmentResult = { type: pType, until: untilIso, abilities, hiddenWorksCount };
      }
    }

    if (!resultProfile) {
      const profile = await db.from("profiles").select("id,nickname,role,membership_tier,role_updated_at").eq("id", id).single();
      dbError(profile.error);
      resultProfile = profile.data;
    }
    return {
      ...resultProfile,
      ...(hasRestriction ? { community_restriction: restriction } : {}),
      ...(hasPunishment ? { punishment: punishmentResult } : {}),
    };
  });
}

/** 删除账号：清理私信、限制记录与其作品后移除 auth 用户。 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { db, user } = await requireAdmin(req);
    const id = uuid((await params).id);
    if (id === user.id) throw new ApiError(400, "不能删除自己的账号");
    const target = await db.from("profiles").select("nickname,role").eq("id", id).maybeSingle();
    if (!target.data) throw new ApiError(404, "账号不存在或已被删除");
    if (target.data.role === "admin") throw new ApiError(400, "不能删除超级管理员账号，请先转移其管理身份");

    const admin = adminClient();
    const { data: result, error } = await admin.rpc("admin_delete_user", { p_user: id, p_actor: user.id });
    if (error) {
      const message = error.message.includes("付费订单") ? "该账号存在付费订单，需先处理财务记录" : error.message;
      throw new ApiError(409, message);
    }
    await recordModerationAudit(db, {
      actorId: user.id,
      action: "user_account_deleted",
      targetType: "user",
      targetId: id,
      reason: `删除账号 ${target.data.nickname || id}`,
      details: result && typeof result === "object" ? (result as Record<string, unknown>) : {},
    });
    return result ?? { id };
  });
}
