import { NextRequest } from "next/server";
import { ApiError, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/require-admin";
import { adminClient } from "@/lib/server/admin-client";
import { recordModerationAudit } from "@/lib/server/moderation-audit";
import { dispatchUserInboxNotice } from "@/lib/server/inbox-notices";
import { normalizeDecor } from "@/lib/decor/types";

export const dynamic = "force-dynamic";

const FIELDS =
  "id,slug,title,description,origin,kind,author_id,author_name,status,version,tags,config,published_config,previous_config,review_note,is_featured,featured_order,published_at,created_at,updated_at,deleted_at";

type DecorThemeRow = {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  origin: "official" | "community";
  kind: "bundle" | "bottom" | "card";
  author_id: string | null;
  author_name: string | null;
  status: "pending" | "approved" | "rejected" | "delisted";
  version: number;
  tags: string[];
  config: unknown;
  published_config: unknown;
  previous_config: unknown;
  review_note: string | null;
  is_featured: boolean;
  featured_order: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

function serializeAdminTheme(
  row: DecorThemeRow,
  extras?: { favoriteCount?: number; usageCount?: number; authorRestricted?: boolean },
) {
  const { previous_config, deleted_at: _deletedAt, ...rest } = row;
  void _deletedAt;
  return {
    ...rest,
    is_featured: Boolean(row.is_featured),
    featured_order: Number(row.featured_order || 0),
    favorite_count: extras?.favoriteCount ?? 0,
    usage_count: extras?.usageCount ?? 0,
    has_previous_config: previous_config !== null && previous_config !== undefined,
    author_restricted: Boolean(extras?.authorRestricted),
  };
}

function parseUuidList(raw: unknown): string[] {
  if (!Array.isArray(raw)) throw new ApiError(400, "ids 必须为数组");
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id = uuid(item, "主题");
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  if (!ids.length) throw new ApiError(400, "请至少选择一个主题");
  if (ids.length > 100) throw new ApiError(400, "单次批量操作最多支持 100 个主题");
  return ids;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    await requireAdmin(req);
    const admin = adminClient();
    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "pending";
    const kind = params.get("kind") || "all";
    const origin = params.get("origin") || "community";
    const sort = params.get("sort") || "updated";
    const rawQ = (params.get("q") || "").trim().slice(0, 60);
    const safeQ = rawQ.replace(/[%,_().\"\\*]/g, "").trim();

    let builder = admin.from("decor_themes").select(FIELDS).is("deleted_at", null);
    if (origin === "community" || origin === "official") builder = builder.eq("origin", origin);
    if (["pending", "approved", "rejected", "delisted"].includes(status)) builder = builder.eq("status", status);
    if (["bundle", "bottom", "card"].includes(kind)) builder = builder.eq("kind", kind);
    if (safeQ) {
      builder = builder.or(`title.ilike.%${safeQ}%,description.ilike.%${safeQ}%,author_name.ilike.%${safeQ}%,slug.ilike.%${safeQ}%`);
    }

    const baseCount = () => {
      let q = admin.from("decor_themes").select("id", { count: "exact", head: true }).is("deleted_at", null);
      if (origin === "community" || origin === "official") q = q.eq("origin", origin);
      return q;
    };

    const [
      listRes,
      restrictionsRes,
      pendingCnt,
      approvedCnt,
      rejectedCnt,
      delistedCnt,
      featuredCnt,
    ] = await Promise.all([
      builder.order("updated_at", { ascending: false }).limit(200),
      admin
        .from("decor_submit_restrictions")
        .select("user_id,reason,restricted_by,created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      baseCount().eq("status", "pending"),
      baseCount().eq("status", "approved"),
      baseCount().eq("status", "rejected"),
      baseCount().eq("status", "delisted"),
      baseCount().eq("is_featured", true),
    ]);
    dbError(listRes.error);
    dbError(restrictionsRes.error);

    const rows = (listRes.data || []) as unknown as DecorThemeRow[];
    const restrictionRows = (restrictionsRes.data || []) as {
      user_id: string;
      reason: string;
      restricted_by: string | null;
      created_at: string;
    }[];
    const restrictedSet = new Set(restrictionRows.map((r) => String(r.user_id)));

    const restrictedUserIds = restrictionRows.map((r) => String(r.user_id));
    const themeIds = rows.map((r) => r.id);

    const usageUsers = new Map<string, Set<string>>();
    const usageChunks: string[][] = [];
    for (let i = 0; i < themeIds.length; i += 40) usageChunks.push(themeIds.slice(i, i + 40));

    const [restrictedProfilesRes, favRes, ...usageResults] = await Promise.all([
      restrictedUserIds.length
        ? admin.from("profiles").select("id,nickname").in("id", restrictedUserIds)
        : Promise.resolve({ data: [] as { id: string; nickname: string | null }[], error: null }),
      themeIds.length
        ? admin.from("decor_favorites").select("theme_id").in("theme_id", themeIds)
        : Promise.resolve({ data: [] as { theme_id: string }[], error: null }),
      ...usageChunks.flatMap((chunk) => [
        admin.from("decor_settings").select("user_id,bottom_bar_theme_id").in("bottom_bar_theme_id", chunk),
        admin.from("decor_settings").select("user_id,card_theme_id").in("card_theme_id", chunk),
      ]),
    ]);

    const nicknameById = new Map((restrictedProfilesRes.data || []).map((p) => [String(p.id), p.nickname || "探索者"]));
    const favCounts = new Map<string, number>();
    for (const row of favRes.data || []) {
      const tid = String(row.theme_id);
      favCounts.set(tid, (favCounts.get(tid) || 0) + 1);
    }
    for (const res of usageResults) {
      for (const row of (res.data || []) as { user_id: string; bottom_bar_theme_id?: string | null; card_theme_id?: string | null }[]) {
        const uid = String(row.user_id);
        for (const tid of [row.bottom_bar_theme_id, row.card_theme_id]) {
          if (!tid) continue;
          const key = String(tid);
          let set = usageUsers.get(key);
          if (!set) {
            set = new Set();
            usageUsers.set(key, set);
          }
          set.add(uid);
        }
      }
    }

    const items = rows.map((row) =>
      serializeAdminTheme(row, {
        favoriteCount: favCounts.get(row.id) || 0,
        usageCount: usageUsers.get(row.id)?.size || 0,
        authorRestricted: Boolean(row.author_id && restrictedSet.has(row.author_id)),
      }),
    );

    if (sort === "favorites") {
      items.sort((a, b) => b.favorite_count - a.favorite_count || b.updated_at.localeCompare(a.updated_at));
    } else if (sort === "users") {
      items.sort((a, b) => b.usage_count - a.usage_count || b.updated_at.localeCompare(a.updated_at));
    } else {
      items.sort((a, b) => {
        if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
        if (a.is_featured && b.is_featured && a.featured_order !== b.featured_order) {
          return a.featured_order - b.featured_order;
        }
        return b.updated_at.localeCompare(a.updated_at);
      });
    }

    return {
      items,
      restrictedAuthors: restrictionRows.map((r) => ({
        user_id: r.user_id,
        nickname: nicknameById.get(String(r.user_id)) || "探索者",
        reason: r.reason || "",
        restricted_by: r.restricted_by,
        created_at: r.created_at,
      })),
      counts: {
        pending: pendingCnt.count || 0,
        approved: approvedCnt.count || 0,
        rejected: rejectedCnt.count || 0,
        delisted: delistedCnt.count || 0,
        featured: featuredCnt.count || 0,
      },
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await requireAdmin(req);
    const admin = adminClient();
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const note = typeof body.note === "string"
      ? body.note.trim().slice(0, 300)
      : typeof body.reason === "string"
        ? body.reason.trim().slice(0, 300)
        : "";
    const now = new Date().toISOString();

    if (action === "restrict_author" || action === "unrestrict_author") {
      const authorId = uuid(body.authorId ?? body.author_id, "作者");
      if (action === "restrict_author") {
        const reason = note || "多次提交不符合规范的装扮主题";
        const { error } = await admin.from("decor_submit_restrictions").upsert(
          { user_id: authorId, reason, restricted_by: user.id, created_at: now },
          { onConflict: "user_id" },
        );
        dbError(error);
        await recordModerationAudit(admin, {
          actorId: user.id,
          action: "decor_author_restricted",
          targetType: "profile",
          targetId: authorId,
          reason,
        });
        await dispatchUserInboxNotice(admin, {
          userId: authorId,
          actorId: user.id,
          title: "装扮主题投稿权限已受限",
          body: `你暂时无法提交新的社区装扮主题。\n\n原因：${reason}`,
        });
        return { restricted: true, authorId, reason };
      }
      const { error } = await admin.from("decor_submit_restrictions").delete().eq("user_id", authorId);
      dbError(error);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_author_unrestricted",
        targetType: "profile",
        targetId: authorId,
        reason: note || "解除装扮主题投稿限制",
      });
      return { restricted: false, authorId };
    }

    if (action === "batch_approve" || action === "batch_delist" || action === "batch_delete") {
      const ids = parseUuidList(body.ids);
      const { data: targetRows, error: fetchErr } = await admin
        .from("decor_themes")
        .select(FIELDS)
        .in("id", ids)
        .is("deleted_at", null);
      dbError(fetchErr);
      const targets = (targetRows || []) as unknown as DecorThemeRow[];
      if (!targets.length) throw new ApiError(404, "未找到选中的主题");

      if (action === "batch_approve") {
        await Promise.all(
          targets.map(async (theme) => {
            const config = normalizeDecor(theme.config);
            const nextVersion = theme.published_config ? Number(theme.version || 1) + 1 : Number(theme.version || 1);
            const { error: updErr } = await admin.from("decor_themes").update({
              status: "approved",
              previous_config: theme.published_config ?? theme.previous_config ?? null,
              published_config: config as unknown as Record<string, unknown>,
              version: nextVersion,
              review_note: note || null,
              published_at: now,
              updated_at: now,
            }).eq("id", theme.id);
            dbError(updErr);
            await recordModerationAudit(admin, {
              actorId: user.id,
              action: "decor_theme_approved",
              targetType: "decor_theme",
              targetId: theme.id,
              reason: note || "批量审核通过",
              details: { batch: true, title: theme.title },
            });
          }),
        );
        return { action, affected: targets.length, ids: targets.map((t) => t.id) };
      }

      if (action === "batch_delist") {
        const reason = note || "内容不符合上架规范";
        const { error: updErr } = await admin.from("decor_themes").update({
          status: "delisted",
          review_note: reason,
          updated_at: now,
        }).in("id", targets.map((t) => t.id));
        dbError(updErr);
        await Promise.all(
          targets.map((theme) =>
            recordModerationAudit(admin, {
              actorId: user.id,
              action: "decor_theme_delisted",
              targetType: "decor_theme",
              targetId: theme.id,
              reason,
              details: { batch: true, title: theme.title },
            }),
          ),
        );
        return { action, affected: targets.length, ids: targets.map((t) => t.id) };
      }

      // batch_delete
      const deleteIds = targets.map((t) => t.id);
      const { error: delErr } = await admin.from("decor_themes").delete().in("id", deleteIds);
      dbError(delErr);
      const reason = note || "违反装扮中心规范，管理员已删除";
      await Promise.all(
        targets.map(async (theme) => {
          await recordModerationAudit(admin, {
            actorId: user.id,
            action: "decor_theme_deleted",
            targetType: "decor_theme",
            targetId: theme.id,
            reason,
            details: { batch: true, title: theme.title, origin: theme.origin },
          });
          if (theme.author_id) {
            await dispatchUserInboxNotice(admin, {
              userId: theme.author_id,
              actorId: user.id,
              title: `装扮主题已删除：《${theme.title.slice(0, 36)}》`,
              body: `你提交的装扮主题已被管理员删除。\n\n原因：${reason}`,
            });
          }
        }),
      );
      return { action, affected: deleteIds.length, ids: deleteIds };
    }

    const id = uuid(body.id, "主题");
    const { data: rawTheme, error } = await admin.from("decor_themes").select(FIELDS).eq("id", id).is("deleted_at", null).maybeSingle();
    dbError(error);
    if (!rawTheme) throw new ApiError(404, "主题不存在");
    const theme = rawTheme as unknown as DecorThemeRow;

    if (action === "approve") {
      const config = normalizeDecor(theme.config);
      const nextVersion = theme.published_config ? Number(theme.version || 1) + 1 : Number(theme.version || 1);
      const { data, error: updateError } = await admin.from("decor_themes").update({
        status: "approved",
        previous_config: theme.published_config ?? theme.previous_config ?? null,
        published_config: config as unknown as Record<string, unknown>,
        version: nextVersion,
        review_note: note || null,
        published_at: now,
        updated_at: now,
      }).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_approved",
        targetType: "decor_theme",
        targetId: id,
        reason: note || "审核通过",
        details: { version: nextVersion, title: theme.title },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    if (action === "reject") {
      if (note.length < 2) throw new ApiError(400, "退回时必须填写不少于 2 个字的原因");
      const { data, error: updateError } = await admin.from("decor_themes").update({
        status: "rejected",
        review_note: note,
        updated_at: now,
      }).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_rejected",
        targetType: "decor_theme",
        targetId: id,
        reason: note,
        details: { title: theme.title },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    if (action === "delist") {
      const reason = note || "内容不符合上架规范";
      const { data, error: updateError } = await admin.from("decor_themes").update({
        status: "delisted",
        review_note: reason,
        updated_at: now,
      }).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_delisted",
        targetType: "decor_theme",
        targetId: id,
        reason,
        details: { title: theme.title },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    if (action === "relist") {
      const restoredConfig = theme.published_config || normalizeDecor(theme.config);
      const { data, error: updateError } = await admin.from("decor_themes").update({
        status: "approved",
        published_config: restoredConfig as unknown as Record<string, unknown>,
        published_at: theme.published_at || now,
        review_note: note || null,
        updated_at: now,
      }).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_relisted",
        targetType: "decor_theme",
        targetId: id,
        reason: note || "恢复上架",
        details: { title: theme.title },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    if (action === "delete") {
      const reason = note || "违反装扮中心规范，管理员已删除";
      const { error: deleteError } = await admin.from("decor_themes").delete().eq("id", id);
      dbError(deleteError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_deleted",
        targetType: "decor_theme",
        targetId: id,
        reason,
        details: { title: theme.title, origin: theme.origin, slug: theme.slug },
      });
      if (theme.author_id) {
        await dispatchUserInboxNotice(admin, {
          userId: theme.author_id,
          actorId: user.id,
          title: `装扮主题已删除：《${theme.title.slice(0, 36)}》`,
          body: `你提交的装扮主题已被管理员删除。\n\n原因：${reason}`,
        });
      }
      return { deleted: true, id };
    }

    if (action === "edit") {
      const rawPatch = (body.patch && typeof body.patch === "object" ? body.patch : {}) as Record<string, unknown>;
      const update: Record<string, unknown> = { updated_at: now };
      if (rawPatch.title !== undefined) {
        if (typeof rawPatch.title !== "string" || rawPatch.title.trim().length < 2 || rawPatch.title.trim().length > 24) {
          throw new ApiError(400, "主题名称长度须为 2-24");
        }
        update.title = rawPatch.title.trim();
      }
      if (rawPatch.description !== undefined) {
        if (typeof rawPatch.description !== "string" || rawPatch.description.trim().length > 120) {
          throw new ApiError(400, "简介长度不能超过 120 字");
        }
        update.description = rawPatch.description.trim();
      }
      if (rawPatch.tags !== undefined) {
        if (!Array.isArray(rawPatch.tags)) throw new ApiError(400, "tags 必须为字符串数组");
        update.tags = rawPatch.tags
          .filter((t): t is string => typeof t === "string")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 4);
      }
      if (rawPatch.kind !== undefined) {
        if (!["bundle", "bottom", "card"].includes(String(rawPatch.kind))) {
          throw new ApiError(400, "主题类型无效");
        }
        update.kind = String(rawPatch.kind);
      }
      if (Object.keys(update).length === 1) throw new ApiError(400, "没有可更新的字段");
      const { data, error: updateError } = await admin.from("decor_themes").update(update).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_edited",
        targetType: "decor_theme",
        targetId: id,
        reason: note || "管理员编辑主题信息",
        details: { patch: Object.keys(update).filter((k) => k !== "updated_at") },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    if (action === "feature" || action === "unfeature") {
      const isFeatured = action === "feature";
      const rawOrder = body.featured_order ?? body.featuredOrder;
      const featuredOrder = isFeatured && rawOrder !== undefined && Number.isFinite(Number(rawOrder))
        ? Math.max(0, Math.min(9999, Math.floor(Number(rawOrder))))
        : 0;
      const { data, error: updateError } = await admin.from("decor_themes").update({
        is_featured: isFeatured,
        featured_order: featuredOrder,
        updated_at: now,
      }).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: isFeatured ? "decor_theme_featured" : "decor_theme_unfeatured",
        targetType: "decor_theme",
        targetId: id,
        reason: note || (isFeatured ? "设为精选推荐" : "取消精选推荐"),
        details: { featured_order: featuredOrder },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    if (action === "rollback") {
      if (theme.previous_config === null || theme.previous_config === undefined) {
        throw new ApiError(400, "该主题暂无可回滚的历史版本");
      }
      const { data, error: updateError } = await admin.from("decor_themes").update({
        published_config: theme.previous_config as Record<string, unknown>,
        previous_config: theme.published_config as Record<string, unknown> | null,
        review_note: note || "管理员回滚至上一线上版本",
        updated_at: now,
      }).eq("id", id).select(FIELDS).single();
      dbError(updateError);
      await recordModerationAudit(admin, {
        actorId: user.id,
        action: "decor_theme_rolled_back",
        targetType: "decor_theme",
        targetId: id,
        reason: note || "回滚至上一线上版本",
        details: { title: theme.title },
      });
      return serializeAdminTheme(data as unknown as DecorThemeRow);
    }

    throw new ApiError(400, "审核动作无效");
  });
}
