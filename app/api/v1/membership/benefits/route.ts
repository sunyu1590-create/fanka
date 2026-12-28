import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { resolveMemberBenefits, type MemberBenefits } from "@/lib/server/member-benefits";

export const dynamic = "force-dynamic";

/**
 * 会员权益中心接口。
 *
 * - GET  ?mode=summary  权益清单与实时余量
 * - POST action=...      行使权益（翻倍卡、主页固定、草稿版本、导出申请、合集协作）
 */

type Mode = "summary" | "pins" | "drafts" | "series" | "exports" | "flags";

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const mode = (req.nextUrl.searchParams.get("mode") || "summary") as Mode;
    const admin = adminClient();

    if (!user) {
      // 未登录：只展示权益清单本身，不含任何账号余量。
      const { data } = await admin
        .from("member_benefits")
        .select("key,title,summary,tier,category,limit_value,unit,sort_order")
        .eq("active", true)
        .order("sort_order");
      return {
        signedIn: false,
        tier: "free",
        benefits: (data || []).map((row) => ({
          key: String(row.key),
          title: String(row.title),
          summary: String(row.summary),
          category: String(row.category),
          tier: String(row.tier),
          unit: row.unit == null ? null : String(row.unit),
          included: false,
          unlocked: false,
          remaining: null,
          limit: row.limit_value == null ? null : Number(row.limit_value),
        })),
        aiCredits: { total: 0, used: 0, remaining: 0, period: "" },
        flipBoost: { available: false, usedToday: false },
        featureFlags: [],
        pinnedPostIds: [],
        priorityDmEnabled: false,
      };
    }

    const benefits = await resolveMemberBenefits(db, user.id);

    if (mode === "pins") {
      const { data } = await admin.from("posts").select("id,title").eq("author_id", user.id).eq("status", "published").order("created_at", { ascending: false }).limit(50);
      return { pinnedPostIds: benefits.pinnedPostIds, candidates: data || [] };
    }

    if (mode === "drafts") {
      const { data } = await admin
        .from("post_draft_versions")
        .select("id,post_id,title,body,version_no,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      return { items: data || [] };
    }

    if (mode === "series") {
      const { data } = await admin
        .from("post_series")
        .select("id,title,description,creator_id,member_limit,allows_collaborators")
        .eq("creator_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
      return { items: data || [], memberLimit: benefits.benefits.find((item) => item.key === "collection_limit")?.limit ?? 100 };
    }

    if (mode === "exports") {
      const { data } = await admin
        .from("data_export_requests")
        .select("id,kind,status,note,created_at,updated_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20);
      return { items: data || [] };
    }

    if (mode === "flags") {
      return { featureFlags: benefits.featureFlags, earlyAccess: benefits.unlockedKeys.has("early_access") };
    }

    return { signedIn: true, ...serialize(benefits) };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, true);
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();
    const benefits = await resolveMemberBenefits(db, user!.id);

    if (action === "flip_boost") {
      if (!benefits.flipBoost.available) {
        throw new ApiError(409, benefits.flipBoost.usedToday ? "今天的翻倍卡已经用过了" : "翻倍卡是 Pro 会员权益");
      }
      const { error } = await admin
        .from("member_flip_boosts")
        .upsert({ user_id: user!.id, local_date: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10), used: true }, { onConflict: "user_id,local_date" });
      dbError(error);
      return { ok: true };
    }

    if (action === "pins.save") {
      const pinBenefit = benefits.benefits.find((item) => item.key === "pinned_works");
      const limit = pinBenefit?.unlocked ? (pinBenefit.limit ?? 3) : 0;
      if (limit <= 0) throw new ApiError(403, "主页作品固定是 Pro 会员权益");
      const ids = Array.isArray(body.postIds) ? body.postIds.map((item: unknown) => String(item)).filter(Boolean) : [];
      if (ids.length > limit) throw new ApiError(400, `最多固定 ${limit} 篇作品`);
      // 只能固定自己的公开作品
      if (ids.length) {
        const { data } = await admin.from("posts").select("id").eq("author_id", user!.id).eq("status", "published").in("id", ids);
        const owned = new Set((data || []).map((row) => String(row.id)));
        const invalid = ids.filter((id: string) => !owned.has(id));
        if (invalid.length) throw new ApiError(400, "只能固定自己的公开作品");
      }
      const { error } = await admin.from("profiles").update({ pinned_post_ids: ids }).eq("id", user!.id);
      dbError(error);
      return { ok: true, pinnedPostIds: ids };
    }

    if (action === "draft.save") {
      const limit = benefits.benefits.find((item) => item.key === "draft_history")?.limit ?? 0;
      if (limit <= 0) throw new ApiError(403, "草稿版本历史是 Pro 会员权益");
      const title = String(body.title || "").trim();
      const content = String(body.body || "").trim();
      if (!title) throw new ApiError(400, "标题不能为空");
      const postId = body.postId ? String(body.postId) : null;
      const { data: latest } = await admin
        .from("post_draft_versions")
        .select("version_no")
        .eq("user_id", user!.id)
        .order("version_no", { ascending: false })
        .limit(1);
      const versionNo = Number(latest?.[0]?.version_no || 0) + 1;
      const { data, error } = await admin
        .from("post_draft_versions")
        .insert({ user_id: user!.id, post_id: postId, title, body: content, version_no: versionNo })
        .select("id,title,version_no,created_at")
        .single();
      dbError(error);
      // 只保留最近 N 个版本
      const { data: allVersions } = await admin
        .from("post_draft_versions")
        .select("id")
        .eq("user_id", user!.id)
        .order("version_no", { ascending: false });
      const stale = (allVersions || []).slice(limit);
      if (stale.length) {
        await admin.from("post_draft_versions").delete().in("id", stale.map((row: { id: unknown }) => String(row.id)));
      }
      return { version: data };
    }

    if (action === "draft.delete") {
      const id = String(body.id || "");
      if (!id) throw new ApiError(400, "缺少版本 ID");
      const { error } = await admin.from("post_draft_versions").delete().eq("id", id).eq("user_id", user!.id);
      dbError(error);
      return { ok: true };
    }

    if (action === "series.collaborator.add") {
      const seriesId = String(body.seriesId || "");
      const targetUser = String(body.userId || "");
      if (!seriesId || !targetUser) throw new ApiError(400, "缺少合集或用户");
      const { data: series } = await admin.from("post_series").select("id,creator_id,allows_collaborators").eq("id", seriesId).maybeSingle();
      if (!series || series.creator_id !== user!.id) throw new ApiError(403, "只有合集作者可以添加协作者");
      if (!series.allows_collaborators) {
        const allowed = benefits.benefits.find((item) => item.key === "collection_limit")?.unlocked;
        if (!allowed) throw new ApiError(403, "多人协作编辑是 Pro 会员权益");
        await admin.from("post_series").update({ allows_collaborators: true }).eq("id", seriesId);
      }
      const { error } = await admin
        .from("post_series_collaborators")
        .upsert({ series_id: seriesId, user_id: targetUser, role: "editor" }, { onConflict: "series_id,user_id" });
      dbError(error);
      return { ok: true };
    }

    if (action === "series.collaborator.remove") {
      const seriesId = String(body.seriesId || "");
      const targetUser = String(body.userId || "");
      if (!seriesId || !targetUser) throw new ApiError(400, "缺少合集或用户");
      const { data: series } = await admin
        .from("post_series")
        .select("id,creator_id")
        .eq("id", seriesId)
        .maybeSingle();
      if (!series) throw new ApiError(404, "合集不存在");
      if (series.creator_id !== user!.id && targetUser !== user!.id) {
        throw new ApiError(403, "仅合集作者或协作者本人可移除协作关系");
      }
      const { error } = await admin.from("post_series_collaborators").delete().eq("series_id", seriesId).eq("user_id", targetUser);
      dbError(error);
      return { ok: true };
    }

    if (action === "export.request") {
      const kind = String(body.kind || "all");
      if (!["posts", "bookmarks", "exploration", "messages", "all"].includes(kind)) throw new ApiError(400, "导出内容无效");
      const priority = benefits.unlockedKeys.has("priority_export") ? 10 : 0;
      const { data, error } = await admin
        .from("data_export_requests")
        .insert({ user_id: user!.id, kind, note: String(body.note || "").slice(0, 500) || null, priority })
        .select("id,kind,status,created_at")
        .single();
      dbError(error);
      return { request: data };
    }

    if (action === "feature.toggle") {
      const key = String(body.key || "");
      if (!benefits.featureFlags.some((flag) => flag.key === key)) throw new ApiError(403, "这个功能还未对你开放");
      const { data: profile } = await admin.from("profiles").select("early_access").eq("id", user!.id).maybeSingle();
      const current = Boolean((profile as { early_access?: boolean } | null)?.early_access);
      const next = body.value === false ? false : !current;
      const { error } = await admin.from("profiles").update({ early_access: next }).eq("id", user!.id);
      dbError(error);
      return { ok: true, earlyAccess: next };
    }

    if (action === "quiet_mode.toggle") {
      const allowed = benefits.isUnlimited || benefits.featureFlags.some((flag) => flag.key === "quiet_mode");
      if (!allowed) throw new ApiError(403, "专注模式暂未对你开放或已在后台关闭");
      return { ok: true, key: "quiet_mode", enabled: body.value !== false };
    }

    if (action === "silent_flip.toggle") {
      const allowed = benefits.isUnlimited || benefits.featureFlags.some((flag) => flag.key === "batch_flip" || flag.key === "silent_flip");
      if (!allowed) throw new ApiError(403, "静默批量翻卡暂未对你开放或已在后台关闭");
      return { ok: true, key: "batch_flip", enabled: body.value !== false };
    }

    if (action === "priority_dm.toggle") {
      const next = body.value !== false;
      if (next) {
        const priorityDm = benefits.benefits.find((item) => item.key === "priority_dm");
        if (!benefits.isUnlimited && !priorityDm?.included) {
          throw new ApiError(403, "优先私信是会员专属权益");
        }
      }
      const { error } = await admin.from("profiles").update({ priority_dm_enabled: next }).eq("id", user!.id);
      dbError(error);
      return { ok: true, priorityDmEnabled: next };
    }

    throw new ApiError(400, "操作无效");
  });
}

function serialize(benefits: MemberBenefits) {
  return {
    tier: benefits.tier,
    isUnlimited: benefits.isUnlimited,
    benefits: benefits.benefits,
    aiCredits: benefits.aiCredits,
    flipBoost: benefits.flipBoost,
    featureFlags: benefits.featureFlags,
    pinnedPostIds: benefits.pinnedPostIds,
    priorityDmEnabled: benefits.priorityDmEnabled,
  };
}
