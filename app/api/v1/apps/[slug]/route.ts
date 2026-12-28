import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { publicAppDTO, resolveUserStoreEntitlementsForApp, validateSafeExternalUrl } from "@/lib/server/apps";
import { checkAppTransferEligibility, notifyTransferEvent } from "@/lib/server/app-transfers";
import { REVIEW_SELECT, loadReviewStats, normalizeAppReview, parseSubScores } from "@/lib/app-reviews";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { enforceGuestAppAcquireQuota, guestAccessLimits, guestAppAcquireUsage } from "@/lib/server/guest-flip-quota";

export const dynamic = "force-dynamic";

async function resolveAppBySlugOrId(slugOrId: string) {
  const admin = adminClient();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
  const { data: direct, error } = await admin
    .from("apps")
    .select("*")
    .eq(isUuid ? "id" : "slug", slugOrId)
    .is("deleted_at", null)
    .maybeSingle();
  dbError(error);
  if (direct) return { app: direct, redirectedFrom: null as string | null };

  if (!isUuid) {
    const { data: redir } = await admin.from("app_slug_redirects").select("app_id").eq("old_slug", slugOrId).maybeSingle();
    if (redir?.app_id) {
      const { data: target } = await admin.from("apps").select("*").eq("id", redir.app_id).is("deleted_at", null).maybeSingle();
      if (target) return { app: target, redirectedFrom: slugOrId };
    }
  }
  return { app: null, redirectedFrom: null };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const response = await respond(async () => {
    const { user } = await context(req, false);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "detail");
    }
    const slug = decodeURIComponent((await params).slug || "").trim();
    if (!slug) throw new ApiError(400, "应用标识无效");

    const { app, redirectedFrom } = await resolveAppBySlugOrId(slug);
    if (!app) throw new ApiError(404, "应用不存在或已下架");

    const admin = adminClient();
    let isTeam = Boolean(user && app.owner_user_id === user.id);
    if (!isTeam && user && app.developer_id) {
      const { data: mem } = await admin
        .from("developer_members")
        .select("role")
        .eq("developer_id", app.developer_id)
        .eq("user_id", user.id)
        .is("revoked_at", null)
        .maybeSingle();
      isTeam = Boolean(mem);
    }
    if (app.status !== "published" && !isTeam) {
      throw new ApiError(404, "应用暂不可访问");
    }
    if (!app.public_revision_id && !isTeam) {
      throw new ApiError(404, "应用暂无公开版本");
    }
    if (app.status === "published") {
      void Promise.resolve(admin.rpc("increment_app_view_count", { p_app_id: app.id })).then(() => {}, () => {});
    }
    const [revRes, devRes, catRes, verRes, chRes, revListRes, postLinksRes, favRes, storeProducts, filesRes, relatedRes, reviewLikesRes] = await Promise.all([
      app.public_revision_id
        ? admin.from("app_revisions").select("*").eq("id", app.public_revision_id).maybeSingle()
        : admin.from("app_revisions").select("*").eq("app_id", app.id).order("revision_number", { ascending: false }).limit(1).maybeSingle(),
      admin.from("developers").select("id,slug,display_name,bio,avatar_url,website_url,verified").eq("id", app.developer_id).maybeSingle(),
      app.category_id ? admin.from("app_categories").select("id,slug,name").eq("id", app.category_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      admin.from("app_versions").select("*").eq("app_id", app.id).eq("status", "active").order("version_code", { ascending: false }).limit(20),
      admin.from("app_channels").select("*").eq("app_id", app.id).eq("is_available", true).neq("safety_status", "blocked").order("priority"),
      admin.from("app_reviews").select(REVIEW_SELECT).eq("app_id", app.id).eq("status", "visible").order("created_at", { ascending: false }).limit(30),
      admin.from("post_app_links").select("post_id,posts(id,client_id,title,channel,status,created_at)").eq("app_id", app.id).limit(12),
      user ? admin.from("app_favorites").select("app_id").eq("user_id", user.id).eq("app_id", app.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      resolveUserStoreEntitlementsForApp(user?.id || null, app.id),
      admin.from("app_files").select("id,file_name,size_bytes,sha256,scan_status,recalled").eq("app_id", app.id).eq("recalled", false),
      admin.from("apps").select("id,slug,pricing_type,public_revision_id,rating_sum,rating_count,developer_id").eq("status", "published").not("public_revision_id", "is", null).is("deleted_at", null).neq("id", app.id).order("acquisition_count", { ascending: false }).limit(4),
      admin.from("app_platform_settings").select("value").eq("key", `app_review_likes:${app.id}`).maybeSingle(),
    ]);

    dbError(revRes.error);
    dbError(devRes.error);
    dbError(verRes.error);
    dbError(chRes.error);

    const onSaleProducts = storeProducts.filter((p) => p.productStatus === "on_sale");
    const directPrice = Number((app as { price_coins?: number }).price_coins || 0);
    const minPrice = onSaleProducts.length ? Math.min(...onSaleProducts.map((p) => p.priceCoins)) : directPrice;

    const fileMap = new Map((filesRes.data || []).map((f) => [f.id, f]));
    const dto = publicAppDTO(app, revRes.data, {
      developer: devRes.data,
      category: catRes.data,
      channels: chRes.data || [],
      versions: verRes.data || [],
      priceCoins: minPrice,
    });
    const enrichedChannels = dto.channels.map((ch) => {
      const f = ch.fileId ? fileMap.get(ch.fileId) : null;
      return f
        ? { ...ch, fileName: f.file_name, fileSizeBytes: Number(f.size_bytes || 0), fileSha256: f.sha256 }
        : ch;
    });
    dto.channels = enrichedChannels;

    const relRows = relatedRes.data || [];
    const relRevIds = relRows.map((r) => r.public_revision_id).filter(Boolean);
    const [{ data: relRevs }, stats] = await Promise.all([
      relRevIds.length
        ? admin.from("app_revisions").select("id,name,tagline,icon_url").in("id", relRevIds)
        : Promise.resolve({ data: [] }),
      loadReviewStats(admin, app.id),
    ]);
    const relRevMap = new Map((relRevs || []).map((r) => [r.id, r]));
    const relatedApps = relRows.map((r) => {
      const rv = relRevMap.get(r.public_revision_id);
      return {
        id: r.id,
        slug: r.slug,
        name: rv?.name || r.slug,
        tagline: rv?.tagline || "",
        iconUrl: rv?.icon_url || null,
        pricingType: r.pricing_type || "free",
      };
    });

    const linkedPosts = (postLinksRes.data || [])
      .map((row: Record<string, unknown>) => {
        const raw = row.posts;
        if (Array.isArray(raw)) return (raw[0] || null) as Record<string, unknown> | null;
        return (raw || null) as Record<string, unknown> | null;
      })
      .filter((p): p is Record<string, unknown> => {
        if (!p) return false;
        if (p.status === "published") return true;
        return isTeam && (p.status === "pending_review" || p.status === "draft");
      })
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    const likesMap = ((reviewLikesRes?.data?.value || {}) as Record<string, unknown>);
    const reviewsList = ((revListRes.data || []) as Record<string, unknown>[])
      .map(normalizeAppReview)
      .map((r) => {
        const rawLikers = likesMap[String(r.id || "")];
        const likers = Array.isArray(rawLikers) ? rawLikers.filter((v): v is string => typeof v === "string") : [];
        return {
          ...r,
          like_count: likers.length,
          liked_by_me: Boolean(user && likers.includes(user.id)),
        };
      })
      .sort((a, b) => {
        if (b.like_count !== a.like_count) return b.like_count - a.like_count;
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      });
    const myReview = user ? reviewsList.find((r) => r.user_id === user.id) || null : null;
    const ratingBreakdown = stats.ratingBreakdown;

    let myClaim: Record<string, unknown> | null = null;
    if (user) {
      try {
        const { data: cl } = await admin
          .from("app_transfer_requests")
          .select("id,status,direction,proof_url,reason,response_note,expires_at,created_at")
          .eq("app_id", app.id)
          .eq("to_user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (cl) myClaim = cl as Record<string, unknown>;
      } catch {
        myClaim = null;
      }
    }

    const guestUsed = user ? 0 : await guestAppAcquireUsage(req);
    const visibleReviews = user ? reviewsList : reviewsList.slice(0, guestAccessLimits.comments);

    return {
      app: dto,
      redirectedFrom,
      reviews: visibleReviews,
      reviewsTotal: reviewsList.length,
      reviewsGuestCapped: !user && reviewsList.length > guestAccessLimits.comments,
      ratingBreakdown,
      subscoreAverages: stats.subscoreAverages,
      ratingCount: stats.ratingCount,
      ratingAverage: stats.ratingAverage,
      relatedApps,
      myReview,
      linkedPosts,
      linkedProducts: storeProducts,
      favorited: Boolean(favRes.data),
      isTeam,
      myClaim,
      guestQuota: user
        ? null
        : {
            appAcquireUsed: guestUsed,
            appAcquireLimit: guestAccessLimits.appAcquires,
            appAcquireRemaining: Math.max(0, guestAccessLimits.appAcquires - guestUsed),
          },
    };
  });
  if (response.ok) {
    // 匿名响应包含按访客计算的 guestQuota，禁止进入共享 CDN 缓存。
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return respond(async () => {
    const { user } = await context(req, false);
    const slug = decodeURIComponent((await params).slug || "").trim();
    const { app } = await resolveAppBySlugOrId(slug);
    if (!app || app.status !== "published") throw new ApiError(404, "应用不存在或已下架");

    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();
    if (action !== "acquire" && !user) throw new ApiError(401, "请先登录后再操作");

    if (action === "favorite") {
      const value = Boolean(body.value);
      let subscribed: boolean | undefined;
      if (value) {
        await admin.from("app_favorites").upsert({ user_id: user!.id, app_id: app.id });
        // 收藏默认开启新版本更新订阅（用户仍可在更多菜单中单独关闭）
        try {
          const subKey = `app_update_subs:${user!.id}`;
          const { data: subRow } = await admin.from("app_platform_settings").select("value").eq("key", subKey).maybeSingle();
          const prev = (subRow?.value || {}) as { slugs?: string[]; scheduledReminders?: string[] };
          const nextSlugs = Array.from(new Set([...(Array.isArray(prev.slugs) ? prev.slugs : []), app.slug])).slice(0, 100);
          await admin.from("app_platform_settings").upsert({
            key: subKey,
            value: { slugs: nextSlugs, scheduledReminders: Array.isArray(prev.scheduledReminders) ? prev.scheduledReminders : [] },
            updated_by: user!.id,
            updated_at: new Date().toISOString(),
          });
          subscribed = true;
        } catch {
          subscribed = undefined;
        }
      } else {
        await admin.from("app_favorites").delete().eq("user_id", user!.id).eq("app_id", app.id);
      }
      const { count } = await admin.from("app_favorites").select("app_id", { count: "exact", head: true }).eq("app_id", app.id);
      await admin.from("apps").update({ favorite_count: count || 0 }).eq("id", app.id);
      return { favorited: value, favoriteCount: count || 0, subscribed };
    }

    if (action === "review") {
      const rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, "评分需为 1–5 星");
      const reviewBody = textField(body.body, "评价内容", 2, 1000);
      let scores: ReturnType<typeof parseSubScores>;
      try {
        scores = parseSubScores(body);
      } catch (err) {
        throw new ApiError(400, err instanceof Error ? err.message : "维度评分无效");
      }
      const platformTags = Array.isArray(body.platformTags)
        ? body.platformTags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
        : [];
      const pros = typeof body.pros === "string" ? body.pros.trim().slice(0, 200) || null : null;
      const cons = typeof body.cons === "string" ? body.cons.trim().slice(0, 200) || null : null;
      const screenshots = Array.isArray(body.screenshots)
        ? body.screenshots.map((u: unknown) => String(u).trim()).filter((u) => /^(\/|https?:\/\/)/.test(u)).slice(0, 3)
        : [];
      const { error } = await admin.from("app_reviews").upsert({
        app_id: app.id,
        user_id: user!.id,
        rating,
        body: reviewBody,
        version_name: typeof body.versionName === "string" ? body.versionName.slice(0, 40) : null,
        smoothness: scores.smoothness,
        design_score: scores.design_score,
        value_score: scores.value_score,
        platform_tags: platformTags,
        pros,
        cons,
        screenshots,
        updated_at: new Date().toISOString(),
      }, { onConflict: "app_id,user_id" });
      dbError(error);
      const stats = await loadReviewStats(admin, app.id);
      await admin.from("apps").update({ rating_sum: stats.ratingAverage * stats.ratingCount, rating_count: stats.ratingCount }).eq("id", app.id);
      return { saved: true, ratingCount: stats.ratingCount, ratingAverage: stats.ratingAverage, subscoreAverages: stats.subscoreAverages };
    }

    if (action === "delete_review") {
      await admin.from("app_reviews").delete().eq("app_id", app.id).eq("user_id", user!.id);
      const stats = await loadReviewStats(admin, app.id);
      await admin.from("apps").update({ rating_sum: stats.ratingAverage * stats.ratingCount, rating_count: stats.ratingCount }).eq("id", app.id);
      return { deleted: true, ratingCount: stats.ratingCount, ratingAverage: stats.ratingAverage, subscoreAverages: stats.subscoreAverages };
    }

    if (action === "like_review") {
      const reviewId = String(body.reviewId || "").trim();
      if (!reviewId) throw new ApiError(400, "缺少评价标识");
      const { data: revRow } = await admin
        .from("app_reviews")
        .select("id")
        .eq("id", reviewId)
        .eq("app_id", app.id)
        .maybeSingle();
      if (!revRow) throw new ApiError(404, "评价不存在");
      const likesKey = `app_review_likes:${app.id}`;
      const { data: prevRow } = await admin.from("app_platform_settings").select("value").eq("key", likesKey).maybeSingle();
      const map: Record<string, string[]> = {};
      const rawMap = (prevRow?.value || {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(rawMap)) {
        if (Array.isArray(v)) map[k] = v.filter((x): x is string => typeof x === "string");
      }
      const cur = new Set<string>(map[reviewId] || []);
      const nextLiked = typeof body.value === "boolean" ? body.value : !cur.has(user!.id);
      if (nextLiked) cur.add(user!.id);
      else cur.delete(user!.id);
      map[reviewId] = Array.from(cur).slice(0, 5000);
      const { error: upErr } = await admin.from("app_platform_settings").upsert({
        key: likesKey,
        value: map,
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      });
      dbError(upErr);
      return { reviewId, liked: nextLiked, likeCount: map[reviewId].length };
    }

    if (action === "claim_ownership") {
      if (app.owner_user_id === user!.id) throw new ApiError(400, "你已是该应用的所有者");
      const reason = textField(body.reason, "认领说明", 5, 800);
      const rawProof = typeof body.proofUrl === "string" ? body.proofUrl.trim() : "";
      const proofUrl = rawProof ? validateSafeExternalUrl(rawProof, "归属证明链接") : null;
      if (!proofUrl) throw new ApiError(400, "请提供可核验的原作者出处链接（如 GitHub 仓库或官网）");

      await checkAppTransferEligibility(admin, app.id);

      const { data: dup } = await admin
        .from("app_transfer_requests")
        .select("id,status")
        .eq("app_id", app.id)
        .in("status", ["pending_recipient", "pending_owner", "pending_admin"])
        .maybeSingle();
      if (dup) throw new ApiError(409, "该应用当前已有进行中的权属处理单，请稍后再试");

      const { data: created, error: trErr } = await admin
        .from("app_transfer_requests")
        .insert({
          app_id: app.id,
          direction: "author_claim",
          status: "pending_owner",
          from_user_id: app.owner_user_id,
          from_developer_id: app.developer_id,
          to_user_id: user!.id,
          proof_url: proofUrl,
          reason,
        })
        .select("*")
        .single();
      dbError(trErr);

      const { data: revRow } = await admin
        .from("app_revisions")
        .select("name")
        .eq("app_id", app.id)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      const appName = String(revRow?.name || app.slug);
      await notifyTransferEvent(
        admin,
        app.owner_user_id,
        user!.id,
        app.id,
        `原作者申请认领应用《${appName}》，请前往开发者工作台确认或处理`,
      );
      return { claimed: true, transfer: created };
    }

    if (action === "report") {
      const reason = textField(body.reason, "举报原因", 3, 1000);
      const { data: dup } = await admin.from("app_reports").select("id").eq("app_id", app.id).eq("reporter_id", user!.id).eq("status", "open").maybeSingle();
      if (dup) throw new ApiError(429, "你已提交过该应用的举报，正在审核处理中");
      const { error } = await admin.from("app_reports").insert({
        app_id: app.id,
        reporter_id: user!.id,
        reason,
      });
      dbError(error);
      return { reported: true };
    }

    if (action === "acquire") {
      const channelId = typeof body.channelId === "string" ? body.channelId : null;
      if (!channelId) throw new ApiError(400, "请选择获取渠道");
      const { data: channel } = await admin.from("app_channels").select("*").eq("id", channelId).eq("app_id", app.id).maybeSingle();
      if (!channel || !channel.is_available || channel.safety_status === "blocked") {
        throw new ApiError(409, "该获取渠道当前不可用");
      }

      // 服务端实时核验商城权益：若渠道需要权益或应用为 paid，必须存在 active store_entitlements。
      const needsEntitlement = Boolean(channel.requires_entitlement_key) || app.pricing_type === "paid";
      if (needsEntitlement && !user) throw new ApiError(401, "付费应用或权益渠道请先登录后获取");
      let guestQuota: { used: number; remaining: number; limit: number } | null = null;
      if (!user) {
        enforceGuestTotal(req);
        guestQuota = await enforceGuestAppAcquireQuota(req);
      }
      const storeEnts = needsEntitlement ? await resolveUserStoreEntitlementsForApp(user!.id, app.id) : [];
      if (needsEntitlement) {
        const matched = storeEnts.find((e) =>
          e.owned && (!channel.requires_entitlement_key || e.entitlementKey === channel.requires_entitlement_key),
        );
        if (!matched) {
          const buyable = storeEnts.find((e) => e.productStatus === "on_sale");
          throw new ApiError(402, buyable ? "请先在黑卡商城购买对应权益后再获取" : "该付费权益当前暂不可购");
        }
      }

      if (channel.channel_type === "heika_hosted") {
        if (!channel.file_id) throw new ApiError(404, "托管安装包不存在");
        const { data: file } = await admin.from("app_files").select("*").eq("id", channel.file_id).eq("app_id", app.id).maybeSingle();
        if (!file || file.recalled || file.scan_status !== "clean") {
          throw new ApiError(409, "该文件尚未通过安全扫描或已被撤回，暂时禁止下载");
        }
        const { data: signed, error: signErr } = await admin.storage
          .from(file.storage_bucket)
          .createSignedUrl(file.storage_path, 300, { download: file.file_name });
        if (signErr || !signed?.signedUrl) throw new ApiError(503, "下载链接签发失败，请稍后重试");

        if (user) {
          await admin.from("app_acquisitions").insert({
            user_id: user.id,
            app_id: app.id,
            version_id: channel.version_id,
            channel_id: channel.id,
            event_type: "download_authorized",
            client_platform: typeof body.platform === "string" ? body.platform.slice(0, 32) : "web",
          });
        }
        await admin.from("apps").update({ acquisition_count: Number(app.acquisition_count || 0) + 1 }).eq("id", app.id);

        return {
          mode: "download",
          url: signed.signedUrl,
          expiresInSeconds: 300,
          fileName: file.file_name,
          sizeBytes: file.size_bytes,
          sha256: file.sha256,
          guestQuota,
        };
      }

      if (!channel.url) throw new ApiError(404, "外链地址不存在");
      const safeUrl = validateSafeExternalUrl(channel.url, "分发链接");
      if (user) {
        await admin.from("app_acquisitions").insert({
          user_id: user.id,
          app_id: app.id,
          version_id: channel.version_id,
          channel_id: channel.id,
          event_type: "external_visit",
          client_platform: typeof body.platform === "string" ? body.platform.slice(0, 32) : "web",
        });
      }
      await admin.from("apps").update({ acquisition_count: Number(app.acquisition_count || 0) + 1 }).eq("id", app.id);
      return { mode: "external", url: safeUrl, channelType: channel.channel_type, guestQuota };
    }

    throw new ApiError(400, "不支持的应用操作");
  });
}
