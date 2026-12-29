import { NextRequest } from "next/server";
import { ATTACHMENT_BUCKET, normalizeAttachments, readAttachments } from "@/lib/attachments";
import { adminClient } from "@/lib/server/admin-client";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { attachAuthorBadges, libraryFields, presentMany, type LibraryRow } from "@/lib/server/library";
import { AI_CONTENT_TYPES, validateAiResourceData, safeResourceLink, type AiContentType } from "@/lib/ai-resources";
import { isVideoMediaPath, splitPostMediaPaths } from "@/lib/media-path";
import { signPostMedia } from "@/lib/server/media";
import { hydrateAndValidateMediaMeta, rebuildPostMedia } from "@/lib/server/media-assets";
import { enqueuePostClassification, enqueuePostReview } from "@/lib/server/ai-classification-queue";
import { getReviewModeForPost } from "@/lib/server/review-modes";
import { cardRarityTier } from "@/lib/progression";
import { publishSubmissionHash } from "@/lib/server/publish-idempotency";
import { getVideoBetaAccess } from "@/lib/server/video-beta";

const safeQuery = (value: string) => value.replace(/[%,_()."\\*]/g, "").slice(0, 60);
const validType = (value: unknown): value is AiContentType => AI_CONTENT_TYPES.includes(value as AiContentType);
const AI_USAGE_SCENARIOS = ["learning", "programming", "writing", "office", "creation", "life"] as const;
type AiUsageScenario = (typeof AI_USAGE_SCENARIOS)[number];
const validScenario = (value: unknown): value is AiUsageScenario => AI_USAGE_SCENARIOS.includes(value as AiUsageScenario);

function parseScenarios(value: unknown): AiUsageScenario[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > AI_USAGE_SCENARIOS.length || value.some((item) => !validScenario(item))) {
    throw new ApiError(400, "AI 使用场景无效");
  }
  return [...new Set(value as AiUsageScenario[])];
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, false);
    const params = req.nextUrl.searchParams;
    const queryText = safeQuery((params.get("q") || "").trim());
    const topicName = safeQuery((params.get("topic") || "").trim());
    const type = params.get("type");
    const scenario = params.get("scenario");
    const sort = params.get("sort") || "latest";
    const categoryId = Number(params.get("category")) || null;
    const requestedPostId = params.get("postId");
    const postId = requestedPostId ? uuid(requestedPostId) : null;
    const page = Math.max(1, Math.min(1000, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(24, Number(params.get("limit")) || 12));
    const cursorCreatedAt = params.get("cursorCreatedAt");
    const cursorPostId = params.get("cursorPostId");
    const hasCursor = Boolean(cursorCreatedAt || cursorPostId);
    if (Boolean(cursorCreatedAt) !== Boolean(cursorPostId)) throw new ApiError(400, "内容游标无效");
    if (cursorCreatedAt && (!Number.isFinite(Date.parse(cursorCreatedAt)) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursorPostId || ""))) {
      throw new ApiError(400, "内容游标无效");
    }
    const useCursor = sort === "latest" && hasCursor;
    if (type && !validType(type)) throw new ApiError(400, "AI 内容类型无效");
    if (scenario && !validScenario(scenario)) throw new ApiError(400, "AI 使用场景无效");
    // Disabled types disappear from discovery and publishing, but historical
    // links and saved searches remain readable so existing resources are not orphaned.
    let savedIds: string[] | null = null;
    if (params.get("saved") === "1") {
      if (!user) throw new ApiError(401, "登录后查看收藏的 AI 资源");
      const saved = await db.from("bookmarks").select("post_id,posts!inner(channel)").eq("user_id", user.id).eq("posts.channel", "ai").order("created_at", { ascending: false }).limit(500);
      dbError(saved.error);
      savedIds = (saved.data || []).map((row) => row.post_id);
      if (!savedIds.length) return { items: [], total: 0, page, limit };
    }
    let categoryIds = categoryId ? [categoryId] : null;
    if (categoryId) {
      const category = await db.from("interest_tags").select("id,parent_id,channel,kind").eq("id", categoryId).eq("channel", "ai").eq("kind", "category").eq("active", true).maybeSingle();
      dbError(category.error);
      if (category.data && !category.data.parent_id) {
        const children = await db.from("interest_tags").select("id").eq("parent_id", categoryId).eq("channel", "ai").eq("kind", "category").eq("active", true).eq("moderation_status", "approved").is("merged_into_id", null);
        dbError(children.error);
        categoryIds = [categoryId, ...(children.data || []).map((item) => item.id)];
      }
    }
    const selectedFields = topicName
      ? libraryFields.replace("post_topics(", "post_topics!inner(").replace(
        "interest_tags!post_topics_topic_id_fkey(name)",
        "interest_tags!inner(name,channel,kind,active,moderation_status)",
      )
      : libraryFields;
    const needExactCount = !useCursor && page === 1;
    let request = db.from("posts").select(selectedFields, needExactCount ? { count: "exact" } : undefined).eq("channel", "ai").eq("status", "published");
    if (postId) request = request.eq("id", postId);
    if (type) request = request.eq("content_type", type);
    if (scenario) request = request.overlaps("usage_scenarios", [scenario]);
    if (topicName) request = request.eq("post_topics.interest_tags.name", topicName)
      .eq("post_topics.interest_tags.channel", "ai")
      .eq("post_topics.interest_tags.kind", "tag")
      .eq("post_topics.interest_tags.active", true)
      .eq("post_topics.interest_tags.moderation_status", "approved");
    if (categoryIds) request = request.in("tag_id", categoryIds);
    if (queryText) request = request.or(`title.ilike.%${queryText}%,body.ilike.%${queryText}%`);
    if (sort === "featured") request = request.not("featured_at", "is", null).order("featured_at", { ascending: false });
    else if (sort === "popular") request = request.order("view_count", { ascending: false }).order("created_at", { ascending: false });
    else request = request.order("created_at", { ascending: false }).order("id", { ascending: false });
    if (useCursor && cursorCreatedAt && cursorPostId) {
      request = request.or(`created_at.lt.${cursorCreatedAt},and(created_at.eq.${cursorCreatedAt},id.lt.${cursorPostId})`);
    }
    if (savedIds) request = request.in("id", savedIds);
    // 游标翻页与深翻页统一采用 limit + 1 探针判定 hasMore，避免每页全表 COUNT(*)
    const { data, error, count } = useCursor
      ? await request.limit(limit + 1)
      : await request.range((page - 1) * limit, page * limit - 1 + (needExactCount ? 0 : 1));
    dbError(error);
    const rawRows = (data || []) as unknown as LibraryRow[];
    const hasMore = needExactCount
      ? page * limit < (count || 0)
      : rawRows.length > limit;
    const rows = hasMore && !needExactCount ? rawRows.slice(0, limit) : rawRows;
    const lastRow = rows[rows.length - 1] as unknown as { created_at?: string; id?: string } | undefined;
    const nextCursor = sort === "latest" && hasMore && lastRow?.created_at && lastRow?.id
      ? { createdAt: lastRow.created_at, postId: lastRow.id }
      : null;
    if (!rows.length) return { items: [], total: needExactCount ? (count || 0) : null, hasMore: false, cursor: null, page, limit };
    const ids = rows.map((row) => row.id);
    const [ratings, likes, bookmarks] = await Promise.all([
      db.from("post_rating_stats").select("post_id,rating_count,rating_sum").in("post_id", ids),
      db.from("post_like_stats").select("post_id,like_count").in("post_id", ids),
      user ? db.from("bookmarks").select("post_id").eq("user_id", user.id).in("post_id", ids) : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(ratings.error); dbError(likes.error); dbError(bookmarks.error);
    const ratingMap = new Map((ratings.data || []).map((item) => [item.post_id, item]));
    const likeMap = new Map((likes.data || []).map((item) => [item.post_id, item.like_count]));
    const savedSet = new Set((bookmarks.data || []).map((item) => item.post_id));
    const presented = await attachAuthorBadges(db, await presentMany(db, rows));
    return {
      items: rows.map((row, index) => {
        const rating = ratingMap.get(row.id);
        const ratingCount = rating?.rating_count || 0;
        const average = ratingCount ? rating!.rating_sum / ratingCount : 0;
        return { ...presented[index], rarityTier: cardRarityTier(average, ratingCount), ratingAverage: average, ratingCount, likeCount: likeMap.get(row.id) || 0, saved: savedSet.has(row.id) };
      }),
      total: needExactCount ? (count || 0) : null,
      hasMore,
      cursor: nextCursor,
      page,
      limit,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const action = body.action === "submit" ? "submit" : body.action === "draft" ? "draft" : null;
    if (!action) throw new ApiError(400, "AI 内容操作无效");
    const suppliedSubmissionKey = action === "submit" && !body.id && body.submissionKey
      ? uuid(body.submissionKey, "提交编号")
      : null;
    if (body.contentType !== undefined && !validType(body.contentType)) throw new ApiError(400, "AI 内容类型无效");
    const contentType = validType(body.contentType) ? body.contentType : "knowledge_article";
    const typeState = await db.from("ai_resource_types").select("enabled").eq("resource_type", contentType).maybeSingle();
    dbError(typeState.error);
    if (!typeState.data?.enabled) throw new ApiError(400, "此 AI 资源类型已暂停发布");
    const usageScenarios = parseScenarios(body.usageScenarios);
    const hasVideoPath = Array.isArray(body.mediaPaths) && body.mediaPaths.some((p) => typeof p === "string" && isVideoMediaPath(p));
    const title = action === "submit" ? textField(body.title, "标题", 1, 80) : String(body.title || "").trim().slice(0, 80) || "新建 AI 内容";
    const content = action === "submit"
      ? (hasVideoPath ? (String(body.body ?? "").trim().slice(0, 5000) || title) : textField(body.body, "正文", 1, 5000))
      : String(body.body || "").trim().slice(0, 5000) || "待补充正文";
    const categoryName = typeof body.category === "string" ? body.category.trim() : "";
    if (!categoryName) throw new ApiError(400, "请选择 AI 分类");
    const category = await db.from("interest_tags").select("id,name").eq("name", categoryName).eq("channel", "ai").eq("kind", "category").eq("active", true).eq("moderation_status", "approved").is("merged_into_id", null).maybeSingle();
    dbError(category.error);
    if (!category.data) throw new ApiError(400, "AI 分类已停用，请重新选择");
    const resourceResult = action === "submit" ? validateAiResourceData(contentType, body.resourceData) : (body.resourceData && typeof body.resourceData === "object" && !Array.isArray(body.resourceData) ? body.resourceData as Record<string, unknown> : {});
    if ("error" in resourceResult && typeof resourceResult.error === "string") throw new ApiError(400, resourceResult.error);
    // 附件：最多 3 个、单文件 30 MB、合计 50 MB。未显式提交时沿用已保存的附件。
    let resourceData: Record<string, unknown> = { ...resourceResult };
    if (body.attachments !== undefined) {
      const parsed = normalizeAttachments(body.attachments, user!.id);
      if ("error" in parsed) throw new ApiError(400, parsed.error);
      if (action === "submit" && parsed.items.length) {
        // 确认文件真的落盘了，避免把不存在的附件写进已发布内容。
        // 附件桶没有对普通用户开 RLS，必须用 service role 查询。
        const admin = adminClient();
        const { data: stored } = await admin.storage.from(ATTACHMENT_BUCKET).list(parsed.items[0].path.split("/")[0], { limit: 1000 });
        const names = new Set((stored || []).map((item) => `${parsed.items[0].path.split("/")[0]}/${item.name}`));
        if (parsed.items.some((item) => !names.has(item.path))) throw new ApiError(409, "附件尚未上传完成，请稍后重试");
      }
      resourceData = { ...resourceData, attachments: parsed.items };
    }
    if (Array.isArray(body.mediaPaths) && body.mediaPaths.some((path) => typeof path !== "string")) throw new ApiError(400, "媒体列表格式无效");
    const mediaPaths = Array.isArray(body.mediaPaths) ? [...new Set(body.mediaPaths.filter((path): path is string => typeof path === "string"))] : [];
    const split = splitPostMediaPaths(mediaPaths);
    if (mediaPaths.length > 9 || mediaPaths.some((path) => !path.startsWith(`${user!.id}/`) || path.length > 300 || path.includes(".."))) throw new ApiError(400, "媒体无效；最多添加 9 项媒体（图片、实况动图与视频混排）");
    if (split.videos.length) {
      const beta = await getVideoBetaAccess(user!.id);
      if (!beta.allowed) throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
    }
    const coverUrl = body.coverUrl ? safeResourceLink(body.coverUrl) : "";
    if (body.coverUrl && !coverUrl) throw new ApiError(400, "封面链接无效");
    const topicNames = Array.isArray(body.topics) ? [...new Set(body.topics.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))].slice(0, 5) : [];
    if (topicNames.length) {
      // 话题即写即用：没有收录过的自定义话题在这里自动建好，不需要人工审核。
      const { data: knownTopics, error: knownError } = await db.from("interest_tags").select("name").in("name", topicNames);
      dbError(knownError);
      const known = new Set((knownTopics || []).map((topic) => topic.name));
      const missing = topicNames.filter((name) => !known.has(name));
      for (const name of missing) {
        const { error } = await db.rpc("create_custom_topic", { p_name: name });
        if (error && !/已存在|刚刚被创建/i.test(error.message)) throw new ApiError(400, error.message || "话题创建失败，请换一个名称");
      }
    }
    let current: { id: string; status: string; series_id?: string | null; resource_data?: unknown; usage_scenarios?: string[] | null; submission_hash?: string | null; submission_completed_at?: string | null } | null = null;
    if (body.id) {
      const id = uuid(body.id);
      const result = await db.from("posts").select("id,status,series_id,resource_data,usage_scenarios").eq("id", id).eq("author_id", user!.id).eq("channel", "ai").maybeSingle();
      dbError(result.error);
      current = result.data;
      if (!current) throw new ApiError(404, "AI 内容不存在");
    }
    // 合集关联：AI 内容与社区内容共用 posts.series_id → post_series 这一套逻辑，
    // 只能加入自己的合集；undefined 表示这次不改动（保留原值）。
    let seriesId: string | null | undefined;
    if (body.seriesId !== undefined) {
      if (body.seriesId === null || body.seriesId === "") seriesId = null;
      else {
        const target = uuid(body.seriesId, "合集");
        const ownedSeries = await db.from("post_series").select("id,creator_id").eq("id", target).maybeSingle();
        dbError(ownedSeries.error);
        if (!ownedSeries.data || ownedSeries.data.creator_id !== user!.id) throw new ApiError(403, "只能加入自己的合集");
        seriesId = target;
      }
    }
    if (body.attachments === undefined && current) {
      const kept = readAttachments(current.resource_data);
      if (kept.length) resourceData = { ...resourceData, attachments: kept };
    }
    // 取消「资源信息」表单后，编辑历史作品不能把当年填过的使用场景清空。
    const finalScenarios = body.usageScenarios === undefined && current ? (current.usage_scenarios || []) : usageScenarios;
    if (current) {
      // 取消「资源信息」表单后，编辑历史作品不能把当年填过的字段清空。
      const existing = current.resource_data && typeof current.resource_data === "object" && !Array.isArray(current.resource_data)
        ? current.resource_data as Record<string, unknown>
        : {};
      const keptFields = Object.fromEntries(Object.entries(existing).filter(([key]) => key !== "attachments"));
      resourceData = { ...keptFields, ...resourceData };
    }
    let submissionHash: string | null = null;
    if (suppliedSubmissionKey) {
      submissionHash = publishSubmissionHash({
        channel: "ai",
        title,
        body: content,
        category: categoryName,
        contentType,
        resourceData,
        usageScenarios: finalScenarios,
        topics: topicNames,
        mediaPaths,
        attachments: Array.isArray(resourceData.attachments) ? resourceData.attachments : [],
      });
      const keyed = await db.from("posts")
        .select("id,status,series_id,resource_data,usage_scenarios,submission_hash,submission_completed_at")
        .eq("author_id", user!.id).eq("channel", "ai").eq("submission_key", suppliedSubmissionKey).maybeSingle();
      dbError(keyed.error);
      if (keyed.data && keyed.data.submission_hash !== submissionHash) {
        throw new ApiError(409, "提交编号对应的内容已变化，请返回编辑后重新提交");
      }
      if (keyed.data?.submission_completed_at) {
        const completed = await db.from("posts").select(libraryFields).eq("id", keyed.data.id).single();
        dbError(completed.error);
        return (await presentMany(db, [completed.data as unknown as LibraryRow]))[0];
      }
      if (!current && keyed.data) current = keyed.data;
    }
    if (current?.status === "published") {
      if (action !== "submit") throw new ApiError(409, "已发布内容的修改需要提交审核");
      const oldMediaRows = Array.isArray(body.mediaPaths)
        ? null
        : await db.from("post_media").select("storage_path,media_kind,motion_video_path,motion_duration_ms,motion_has_audio").eq("post_id", current.id).order("sort_order").then((result) => {
            dbError(result.error);
            return result.data || [];
          });
      const oldMedia = Array.isArray(body.mediaPaths) ? mediaPaths : (oldMediaRows || []).map((item) => item.storage_path);
      const oldMediaSet = new Set(oldMedia);
      const revisionMediaMeta = await hydrateAndValidateMediaMeta(db, user!.id, oldMedia, body.mediaMeta, current.id);
      const revMotionPaths = revisionMediaMeta.flatMap((m) =>
        oldMediaSet.has(m.path) && m.kind === "live_photo" && m.motionVideoPath ? [m.motionVideoPath] : [],
      );
      if (oldMedia.length) {
        const toCheck = [...new Set([...oldMedia, ...revMotionPaths])];
        const stored = await signPostMedia(db, toCheck, 60);
        if (stored.error || stored.data?.length !== toCheck.length || stored.data.some((item) => !item.signedUrl)) {
          throw new ApiError(409, "媒体尚未同步完成，请重试上传");
        }
      }
      const payload = { title, body: content, tag: categoryName, topics: topicNames, seriesId: seriesId === undefined ? (current.series_id ?? null) : seriesId, poll: null, mediaPaths: oldMedia, mediaMeta: revisionMediaMeta, coverUrl: coverUrl || null, channel: "ai", contentType, resourceData, usageScenarios: finalScenarios };
      const revision = await db.from("post_revisions").upsert({ post_id: current.id, author_id: user!.id, payload, status: "pending", review_note: null, reviewed_at: null, reviewed_by: null, updated_at: new Date().toISOString() }, { onConflict: "post_id" }).select("id,status,review_note").single();
      dbError(revision.error);
      if (!revision.data) throw new ApiError(500, "修改已提交但审核记录读取失败，请刷新后重试");
      // 版本更新进入 AI 自动审核队列：不再产生人工待审核任务。
      // 入队失败不撤销已经保存的修改——用户内容已落库，下一次读取会显示「审核异常/等待重试」。
      const queued = await adminClient().rpc("enqueue_ai_revision_review", {
        p_post_id: current.id, p_revision_id: revision.data.id, p_author_id: user!.id, p_payload: payload,
      });
      if (queued.error) console.error("AI revision review enqueue failed", queued.error.code || "database_error");
      const job = (queued.data || {}) as { queued?: boolean; jobId?: string; status?: string; changedFields?: string[]; reason?: string };
      const postResult = await db.from("posts").select(libraryFields).eq("id", current.id).single();
      dbError(postResult.error);
      const post = (await presentMany(db, [postResult.data as unknown as LibraryRow]))[0];
      return {
        ...post,
        pendingRevision: {
          status: revision.data.status,
          reviewNote: revision.data.review_note,
          payload,
          review: {
            status: queued.error ? "error" : job.status || (job.queued ? "queued" : "error"),
            reason: queued.error ? "审核队列暂时不可用，系统将自动重试" : null,
            suggestions: [],
            attempts: 0,
            jobId: job.jobId || null,
            changedFields: job.changedFields || [],
          },
        },
      };
    }
    if (current && current.status !== "draft" && current.status !== "pending_review") throw new ApiError(409, "此 AI 內容目前不可編輯");
    const mediaPathSet = new Set(mediaPaths);
    const hydratedMediaMeta = action === "submit"
      ? await hydrateAndValidateMediaMeta(db, user!.id, mediaPaths, body.mediaMeta, current?.id ?? null)
      : [];
    if (action === "submit" && mediaPaths.length) {
      const motionPaths = hydratedMediaMeta.flatMap((m) =>
        mediaPathSet.has(m.path) && m.kind === "live_photo" && m.motionVideoPath ? [m.motionVideoPath] : [],
      );
      const toCheck = [...new Set([...mediaPaths, ...motionPaths])];
      const stored = await signPostMedia(db, toCheck, 60);
      if (stored.error || stored.data?.length !== toCheck.length || stored.data.some((item) => !item.signedUrl)) {
        throw new ApiError(409, "媒体尚未同步完成，请重试上传");
      }
    }
    const values = { channel: "ai", content_type: contentType, resource_data: resourceData, usage_scenarios: finalScenarios, tag_id: category.data.id, title, body: content, image_url: coverUrl || null, status: action === "submit" ? "pending_review" : "draft", updated_at: new Date().toISOString(), ...(seriesId === undefined ? {} : { series_id: seriesId }), ...(suppliedSubmissionKey ? { submission_key: suppliedSubmissionKey, submission_hash: submissionHash, submission_completed_at: null } : {}) };
    let saved = current
      ? await db.from("posts").update(values).eq("id", current.id).eq("author_id", user!.id).select(libraryFields).single()
      : await db.from("posts").insert({ ...values, author_id: user!.id, is_demo: false, ...(seriesId === undefined ? {} : { series_id: seriesId }) }).select(libraryFields).single();
    if (saved.error?.code === "23505" && suppliedSubmissionKey) {
      const raced = await db.from("posts").select("id,submission_hash,submission_completed_at")
        .eq("author_id", user!.id).eq("channel", "ai").eq("submission_key", suppliedSubmissionKey).maybeSingle();
      dbError(raced.error);
      if (raced.data?.submission_hash !== submissionHash) throw new ApiError(409, "提交正在处理，请查询结果后重试");
      if (raced.data.submission_completed_at) {
        const completed = await db.from("posts").select(libraryFields).eq("id", raced.data.id).single();
        dbError(completed.error);
        return (await presentMany(db, [completed.data as unknown as LibraryRow]))[0];
      }
      saved = await db.from("posts").update(values).eq("id", raced.data.id).eq("author_id", user!.id).select(libraryFields).single();
    }
    dbError(saved.error);
    const postId = (saved.data as unknown as LibraryRow).id;
    if (action === "submit") {
      const rebuilt = await rebuildPostMedia(db, user!.id, postId, mediaPaths, hydratedMediaMeta);
      if (rebuilt.error) dbError(rebuilt.error);
      if (!rebuilt.verified) throw new ApiError(409, `媒体尚未上传完成或已失效，请重新上传后再发布（缺失 ${rebuilt.missing.length} 项）`);
      if (topicNames.length) {
        const topicRows = await db.from("interest_tags").select("id").in("name", topicNames).eq("active", true);
        dbError(topicRows.error);
        const replaced = await db.rpc("replace_post_topics", { p_post_id: postId, p_topic_ids: (topicRows.data || []).map((item) => item.id) }); dbError(replaced.error);
      }
      // 发布前已完成一次 AI 分类时，不再重复入队分类任务；安全审核始终保留。
            if (Array.isArray(body.appIds)) {
        const appIds = [...new Set(body.appIds.filter((item: unknown): item is string => typeof item === "string" && /^[0-9a-f-]{36}$/i.test(item)))].slice(0, 5);
        const adm = (await import("@/lib/server/admin-client")).adminClient();
        await adm.from("post_app_links").delete().eq("post_id", postId);
        if (appIds.length) {
          await adm.from("post_app_links").insert(appIds.map((app_id, sort_order) => ({ post_id: postId, app_id, sort_order })));
        }
      }
      if (body.routeConfirmed !== true) await enqueuePostClassification(postId);
      await enqueuePostReview(postId);
      if (suppliedSubmissionKey) {
        const completed = await db.from("posts").update({ submission_completed_at: new Date().toISOString() })
          .eq("id", postId).eq("author_id", user!.id).eq("submission_key", suppliedSubmissionKey);
        dbError(completed.error);
      }
    }
    const refreshed = await db.from("posts").select(libraryFields).eq("id", postId).single(); dbError(refreshed.error);
    const presentedPost = (await presentMany(db, [refreshed.data as unknown as LibraryRow]))[0];
    if (action === "submit") {
      const admForMode = (await import("@/lib/server/admin-client")).adminClient();
      const reviewMode = await getReviewModeForPost(admForMode, postId);
      return { ...presentedPost, reviewMode };
    }
    return presentedPost;
  });
}
