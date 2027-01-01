import { NextRequest } from "next/server";
import {
  context,
  dbError,
  jsonBody,
  respond,
  ApiError,
  textField,
  uuid,
} from "@/lib/server/api";
import { libraryFields, presentMany, type LibraryRow } from "@/lib/server/library";
import { detachExplorationAd } from "@/lib/server/detach-ad";
import { removePostAttachments } from "@/lib/server/attachment-cleanup";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PostMediaItem, PostMediaKind, PostMediaMetaInput } from "@/lib/content";
import { validateTopicNames } from "@/lib/topic-validation";
import { cardRarityTier } from "@/lib/progression";
import { isVideoMediaPath, mediaBucketForPath, splitPostMediaPaths } from "@/lib/media-path";
import { signPostMedia } from "@/lib/server/media";
import { postAttachments, withPostAttachments } from "@/lib/server/post-attachments";
import { hydrateAndValidateMediaMeta, rebuildPostMedia, sanitizeMediaMetaInput } from "@/lib/server/media-assets";
import { enqueuePostClassification, enqueuePostReview } from "@/lib/server/ai-classification-queue";
import { getReviewModeForPost } from "@/lib/server/review-modes";
import { publishSubmissionHash } from "@/lib/server/publish-idempotency";
import { getVideoBetaAccess } from "@/lib/server/video-beta";
import { adminClient } from "@/lib/server/admin-client";
import { maybeNotifyPostMilestones } from "@/lib/server/creator-notifications";
import { isAppFlipCardId } from "@/lib/daily";
import { presentFlipAppsByCardIds } from "@/lib/server/flip-apps";
import { SHARED_AUDIO_PATH_RE } from "@/lib/server/audio-transcode";

const VALID_BGM_PATH_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|shared\/[0-9a-f]{64})\.(?:m4a|mp3|aac|ogg|wav|webm)$/i;

function parseBgmPath(raw: unknown, userId: string): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw !== "string") throw new ApiError(400, "背景音乐路径无效");
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes("..") || !VALID_BGM_PATH_RE.test(trimmed)) {
    throw new ApiError(400, "背景音乐路径无效");
  }
  const isShared = SHARED_AUDIO_PATH_RE.test(trimmed);
  if (!isShared && !trimmed.toLowerCase().startsWith(`${userId.toLowerCase()}/`)) {
    throw new ApiError(400, "背景音乐路径无效");
  }
  return isShared ? trimmed.toLowerCase() : trimmed;
}

async function assertBgmNotTakenDown(storagePath: string) {
  const adm = adminClient();
  const [consentRes, blobRes] = await Promise.all([
    adm
      .from("audio_copyright_consents")
      .select("id")
      .eq("storage_path", storagePath)
      .eq("status", "taken_down")
      .limit(1)
      .maybeSingle(),
    adm
      .from("audio_blobs")
      .select("id,status")
      .eq("storage_path", storagePath)
      .limit(1)
      .maybeSingle(),
  ]);
  dbError(consentRes.error);
  dbError(blobRes.error);
  if (consentRes.data || blobRes.data?.status === "taken_down") {
    throw new ApiError(403, "该背景音乐已因版权或合规原因下架，请移除或更换后再保存");
  }
  if (SHARED_AUDIO_PATH_RE.test(storagePath) && blobRes.data?.status !== "active") {
    throw new ApiError(404, "指定的背景音乐不存在或已失效");
  }
}

const mediaVariants = (path: string) => {
  const match = path.match(/^(.*\/)([^/]+)\.(?:jpg|png|webp|gif)$/i);
  return match ? [`${match[1]}${match[2]}-480.webp`, `${match[1]}${match[2]}-960.webp`] : [];
};

function buildRevisionMediaView(
  payload: Record<string, unknown>,
  signedUrls: Map<string, string>,
): { images: string[]; videos: string[]; mediaMeta: PostMediaMetaInput[]; mediaItems: PostMediaItem[] } {
  const paths = Array.isArray(payload.mediaPaths)
    ? payload.mediaPaths.filter((p): p is string => typeof p === "string")
    : [];
  const rawMeta = Array.isArray(payload.mediaMeta) ? payload.mediaMeta : [];
  const metaMap = new Map<string, PostMediaMetaInput>();
  for (const entry of rawMeta) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const path = typeof item.path === "string" ? item.path : "";
    if (!path) continue;
    const kind: PostMediaKind | undefined =
      item.kind === "image" || item.kind === "live_photo" || item.kind === "video" ? item.kind : undefined;
    metaMap.set(path, {
      path,
      kind,
      motionVideoPath: kind === "live_photo" && typeof item.motionVideoPath === "string" ? item.motionVideoPath : null,
      motionDurationMs: kind === "live_photo" && typeof item.motionDurationMs === "number" ? item.motionDurationMs : null,
      motionHasAudio: kind === "live_photo" ? Boolean(item.motionHasAudio) : false,
    });
  }
  const coverUrl = typeof payload.coverUrl === "string" ? payload.coverUrl : null;
  const mediaMeta: PostMediaMetaInput[] = paths.map((path) => {
    const existing = metaMap.get(path);
    if (existing) return existing;
    return { path, kind: isVideoMediaPath(path) ? "video" : "image", motionVideoPath: null, motionDurationMs: null, motionHasAudio: false };
  });
  const mediaItems: PostMediaItem[] = [
    ...(coverUrl ? [{ kind: "image" as const, url: coverUrl, storagePath: coverUrl, motionVideoPath: null, motionDurationMs: null, motionHasAudio: false }] : []),
    ...mediaMeta.flatMap((meta): PostMediaItem[] => {
      const url = signedUrls.get(meta.path);
      if (!url) return [];
      if (meta.kind === "video" || isVideoMediaPath(meta.path)) {
        return [{ kind: "video", url, storagePath: meta.path, motionVideoPath: null, motionDurationMs: null, motionHasAudio: false }];
      }
      if (meta.kind === "live_photo" && meta.motionVideoPath) {
        return [{
          kind: "live_photo",
          url,
          motionUrl: signedUrls.get(meta.motionVideoPath),
          motionDurationMs: meta.motionDurationMs ?? null,
          motionHasAudio: Boolean(meta.motionHasAudio),
          storagePath: meta.path,
          motionVideoPath: meta.motionVideoPath,
        }];
      }
      return [{ kind: "image", url, storagePath: meta.path, motionVideoPath: null, motionDurationMs: null, motionHasAudio: false }];
    }),
  ];
  const images = [
    ...(coverUrl ? [coverUrl] : []),
    ...paths.flatMap((path) => !isVideoMediaPath(path) && signedUrls.has(path) ? [signedUrls.get(path)!] : []),
  ];
  const videos = paths.flatMap((path) => isVideoMediaPath(path) && signedUrls.has(path) ? [signedUrls.get(path)!] : []);
  return { images, videos, mediaMeta, mediaItems };
}
async function replacePoll(db: SupabaseClient, postId: string, value: unknown) {
  if (value === undefined) return;
  const input = value && typeof value === "object" ? value as Record<string, unknown> : null;
  const question = typeof input?.question === "string" ? input.question.trim() : "";
  const rawOptions = Array.isArray(input?.options) ? input.options : [];
  const options = [...new Set(rawOptions.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))];
  const existing = await db.from("post_polls").select("id,question").eq("post_id", postId).maybeSingle();
  dbError(existing.error);
  if (!question && !options.length) {
    if (existing.data) {
      const current = await db.from("post_poll_options").select("vote_count").eq("poll_id", existing.data.id);
      dbError(current.error);
      if ((current.data || []).some((option) => option.vote_count > 0)) throw new ApiError(409, "投票已经开始，暂时不能移除");
      const removed = await db.from("post_polls").delete().eq("id", existing.data.id);
      dbError(removed.error);
    }
    return;
  }
  if (!question || question.length > 180 || options.length < 2 || options.length > 4 || options.some((option) => option.length > 80))
    throw new ApiError(400, "投票需要填写问题，并设置 2–4 个不重复选项");
  const current = existing.data ? await db.from("post_poll_options").select("id,label,position,vote_count").eq("poll_id", existing.data.id).order("position") : { data: [], error: null };
  dbError(current.error);
  const currentOptions = (current.data || []).map((option) => option.label);
  const same = existing.data?.question === question && currentOptions.length === options.length && currentOptions.every((option, index) => option === options[index]);
  if (same) return;
  if ((current.data || []).some((option) => option.vote_count > 0)) throw new ApiError(409, "投票已经开始，不能再更改选项");
  let pollId = existing.data?.id;
  if (existing.data) {
    const updated = await db.from("post_polls").update({ question }).eq("id", existing.data.id).select("id").single();
    dbError(updated.error);
    if (!updated.data) throw new ApiError(404, "投票不存在");
    pollId = updated.data.id;
    const cleared = await db.from("post_poll_options").delete().eq("poll_id", pollId);
    dbError(cleared.error);
  } else {
    const created = await db.from("post_polls").insert({ post_id: postId, question }).select("id").single();
    dbError(created.error);
    if (!created.data) throw new ApiError(500, "投票创建失败");
    pollId = created.data.id;
  }
  if (!pollId) throw new ApiError(500, "投票保存失败");
  const inserted = await db.from("post_poll_options").insert(options.map((label, position) => ({ poll_id: pollId, label, position })));
  dbError(inserted.error);
}
async function ensurePollEditable(db: SupabaseClient, postId: string, value: unknown) {
  if (value === undefined) return;
  const existing = await db.from("post_polls").select("id,question").eq("post_id", postId).maybeSingle();
  dbError(existing.error);
  if (!existing.data) return;
  const { data: current, error } = await db.from("post_poll_options").select("label,vote_count").eq("poll_id", existing.data.id).order("position");
  dbError(error);
  if (!(current || []).some((option) => option.vote_count > 0)) return;
  const input = value && typeof value === "object" ? value as Record<string, unknown> : null;
  const question = typeof input?.question === "string" ? input.question.trim() : "";
  const rawOptions = Array.isArray(input?.options) ? input.options : [];
  const options = [...new Set(rawOptions.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))];
  const same = question === existing.data.question && options.length === current?.length && options.every((option, index) => option === current?.[index]?.label);
  if (!same) throw new ApiError(409, "投票已经开始，不能再更改选项");
}
/** 话题即写即用：不存在的话题自动建一条已生效的记录，不再走人工收录。 */
async function ensureTopicIds(db: SupabaseClient, names: string[]) {
  if (!names.length) return [] as number[];
  const { data: existing, error } = await db.from("interest_tags").select("id,name").in("name", names);
  dbError(error);
  const found = new Map((existing || []).map((topic) => [topic.name.toLocaleLowerCase(), topic.id as number]));
  const missing = names.filter((name) => !found.has(name.toLocaleLowerCase()));
  for (const name of missing) {
    // 走服务端函数建话题：它会写 created_by 并直接标为已生效，不需要人工审核。
    const { error } = await db.rpc("create_custom_topic", { p_name: name });
    if (error && !/已存在|刚刚被创建/i.test(error.message)) {
      throw new ApiError(400, error.message || "话题创建失败，请换一个名称");
    }
  }
  if (missing.length) {
    const { data: again } = await db.from("interest_tags").select("id,name").in("name", missing);
    (again || []).forEach((topic) => found.set(topic.name.toLocaleLowerCase(), topic.id as number));
  }
  return names.map((name) => found.get(name.toLocaleLowerCase())).filter((id): id is number => typeof id === "number");
}

async function replaceTopics(db: SupabaseClient, postId: string, value: unknown) {
  const checked = validateTopicNames(value);
  if (checked.error) throw new ApiError(400, checked.error);
  const ids = await ensureTopicIds(db, checked.names);
  if (ids.length !== checked.names.length) throw new ApiError(400, "话题创建失败，请稍后重试");
  const result = await db.rpc("replace_post_topics", { p_post_id: postId, p_topic_ids: ids });
  dbError(result.error);
}
export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const submissionKey = req.nextUrl.searchParams.get("submission_key");
    if (submissionKey) {
      const key = uuid(submissionKey, "提交编号");
      const { data, error } = await db.from("posts")
        .select(`${libraryFields},submission_hash,submission_completed_at`)
        .eq("author_id", user!.id)
        .eq("submission_key", key)
        .maybeSingle();
      dbError(error);
      if (!data) return { post: null, status: "not_found" };
      if (!data.submission_completed_at) return { post: null, status: "processing" };
      const post = (await presentMany(db, [data as unknown as LibraryRow]))[0];
      const reviewMode = await getReviewModeForPost((await import("@/lib/server/admin-client")).adminClient(), String(data.id));
      return { post, status: data.status || "pending_review", reviewMode };
    }
    const [profile, details, prefs, bookmarks, interactions, interests, own, revisions, reviews, flipState] =
      await Promise.all([
        db
          .from("profiles")
          .select("nickname,bio,avatar_url,cover_url,cover_meta,cover_version,cover_updated_at,role,membership_tier,show_bookmarks,timezone")
          .eq("id", user!.id)
          .single(),
        db.from("profile_attributes").select("attribute,value,is_public").eq("user_id", user!.id),
        db
          .from("browsing_preferences")
          .select("user_id,home_mode,daily_count,reading_mode,notifications,dm_permission,notification_comments_enabled,stranger_request,external_contact_notice,privacy_notice,link_protection,harassment_filter,enhanced_privacy,updated_at")
          .eq("user_id", user!.id)
          .maybeSingle(),
        db
          .from("bookmarks")
          .select("posts(client_id)")
          .eq("user_id", user!.id)
          .order("created_at", { ascending: false })
          .limit(500),
        db
          .from("user_interactions")
          .select("user_id,post_id,viewed_at,skipped_at,rating,liked,liked_at,opened_at,completed_at,exposure_count,rarity_tier,posts(client_id)")
          .eq("user_id", user!.id)
          .order("opened_at", { ascending: false, nullsFirst: false })
          .limit(500),
        db
          .from("user_interests")
          .select("interest_tags(name)")
          .eq("user_id", user!.id),
        db.from("posts").select(libraryFields).eq("author_id", user!.id),
        db.from("post_revisions").select("post_id,payload,status,review_note").eq("author_id", user!.id),
        db.from("ai_revision_reviews").select("post_id,status,reason,suggestions,attempts,updated_at,finished_at,error_message").eq("author_id", user!.id).order("created_at", { ascending: false }).limit(200),
        db.rpc("get_daily_flip_state"),
      ]);
    for (const r of [profile, details, prefs, bookmarks, interactions, interests, own, revisions, reviews, flipState])
      dbError(r.error);
    type ReviewRow = { post_id: string; status: "queued" | "running" | "approved" | "rejected" | "error" | "superseded"; reason: string | null; suggestions: unknown; attempts: number; updated_at: string; finished_at: string | null; error_message: string | null };
    const reviewByPost = new Map<string, ReviewRow>();
    for (const row of (reviews.data || []) as ReviewRow[]) {
      if (!reviewByPost.has(row.post_id)) reviewByPost.set(row.post_id, row);
    }
    const revisionRows = (revisions.data || []) as { post_id: string; payload: Record<string, unknown>; status: "pending" | "approved" | "rejected"; review_note: string | null }[];
    const revisionPaths = [...new Set(revisionRows.flatMap((revision) => {
      const main = Array.isArray(revision.payload.mediaPaths) ? revision.payload.mediaPaths.filter((path): path is string => typeof path === "string") : [];
      const motion = Array.isArray(revision.payload.mediaMeta)
        ? revision.payload.mediaMeta.flatMap((m) => m && typeof m === "object" && typeof (m as { motionVideoPath?: unknown }).motionVideoPath === "string"
          ? [(m as { motionVideoPath: string }).motionVideoPath]
          : [])
        : [];
      return [...main, ...motion];
    }))];
    let mergedFlipState = flipState.data as Record<string, unknown> | null;
    const hasFlipObject = Boolean(mergedFlipState && typeof mergedFlipState === "object");
    const flipLocalDate = hasFlipObject
      ? String(mergedFlipState!.localDate || new Date().toISOString().slice(0, 10))
      : "";
    const [ownPosts, revisionSigned, todayAppOpensRes] = await Promise.all([
      presentMany(db, own.data as unknown as LibraryRow[]),
      revisionPaths.length ? signPostMedia(db, revisionPaths, 3600) : Promise.resolve({ data: [], error: null }),
      hasFlipObject
        ? adminClient()
            .from("app_flip_opens")
            .select("flip_card_id")
            .eq("user_id", user!.id)
            .eq("local_date", flipLocalDate)
        : Promise.resolve({ data: null }),
    ]);
    dbError(revisionSigned.error);
    const revisionUrls = new Map((revisionSigned.data || []).flatMap((item) => item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : []));
    const revisionsByPost = new Map(revisionRows.map((revision) => [revision.post_id, {
      status: revision.status,
      reviewNote: revision.review_note,
      review: (() => {
        const job = reviewByPost.get(revision.post_id);
        if (!job) return undefined;
        return {
          status: job.status,
          reason: job.reason || (job.status === "error" ? "审核服务暂时异常，系统将自动重试；原有作品不受影响。" : null),
          suggestions: Array.isArray(job.suggestions) ? job.suggestions : [],
          attempts: job.attempts,
          updatedAt: job.finished_at || job.updated_at,
        };
      })(),
      payload: {
        ...revision.payload,
        ...buildRevisionMediaView(revision.payload, revisionUrls),
      },
    }]));
    const mediaPathsByPostId = new Map((own.data || [])
      .map((row) => [row.id, ((row as unknown as LibraryRow).post_media || [])
        .slice().sort((a, b) => a.sort_order - b.sort_order).map((media) => media.storage_path)]));
    // Merge today's opened app flip cards into dailyFlipState.openedIds so app cards stay flipped after refresh/return.
    if (hasFlipObject && mergedFlipState) {
      const todayAppOpens = todayAppOpensRes.data;
      const existingIds = Array.isArray(mergedFlipState.openedIds)
        ? (mergedFlipState.openedIds as unknown[]).map(Number).filter((v) => Number.isSafeInteger(v) && v > 0)
        : [];
      const appIds = ((todayAppOpens || []) as { flip_card_id: number }[])
        .map((r) => Number(r.flip_card_id))
        .filter((v) => Number.isSafeInteger(v) && v > 0);
      if (appIds.length > 0) {
        mergedFlipState = {
          ...mergedFlipState,
          openedIds: [...new Set([...existingIds, ...appIds])],
        };
      }
    }
    return {
      profile: profile.data,
      profileDetails: details.data,
      prefs: prefs.data,
      bookmarks: bookmarks.data,
      interactions: interactions.data,
      interests: interests.data,
      dailyFlipState: mergedFlipState,
      own: ownPosts.map((post) => ({
        ...post,
        ...(post.cloudId ? { mediaPaths: mediaPathsByPostId.get(post.cloudId) || [] } : {}),
        pendingRevision: post.cloudId ? revisionsByPost.get(post.cloudId) : undefined,
      })),
    };
  });
}
export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const b = await jsonBody(req);
    const action = b.action;
    if (action === "flip" || action === "open") {
      const clientId = Number(b.id);
      if (!Number.isSafeInteger(clientId) || clientId < 1) throw new ApiError(400, "卡片编号无效");
      const idempotencyKey = action === "flip"
        ? textField(b.idempotencyKey, "翻卡请求编号", 1, 120)
        : `legacy:${clientId}`;
      if (isAppFlipCardId(clientId)) {
        const admin = adminClient();
        const apps = await presentFlipAppsByCardIds(db, [clientId]);
        if (!apps.length) throw new ApiError(404, "应用卡片不存在或已下架");
        const appItem = apps[0];
        const appId = String(appItem.cloudId || "");
        const flipStateRes = await db.rpc("get_daily_flip_state");
        const rawState = (flipStateRes.data && typeof flipStateRes.data === "object")
          ? (flipStateRes.data as Record<string, unknown>)
          : {};
        const localDate = String(rawState.localDate || new Date().toISOString().slice(0, 10));
        const allowance = Number(rawState.allowance) || 12;
        const { data: existingOpen } = await admin
          .from("app_flip_opens")
          .select("id")
          .eq("user_id", user!.id)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        let idempotent = Boolean(existingOpen);
        if (!existingOpen) {
          const { data: todayAppOpens } = await admin
            .from("app_flip_opens")
            .select("flip_card_id")
            .eq("user_id", user!.id)
            .eq("local_date", localDate);
          const openedPostIds = Array.isArray(rawState.openedIds)
            ? (rawState.openedIds as unknown[]).map(Number).filter((v) => Number.isSafeInteger(v) && v > 0)
            : [];
          const openedAppIds = ((todayAppOpens || []) as { flip_card_id: number }[]).map((r) => Number(r.flip_card_id));
          const mergedSet = new Set([...openedPostIds, ...openedAppIds]);
          if (!mergedSet.has(clientId) && mergedSet.size >= allowance) {
            throw new ApiError(409, "今天的翻卡次数已用完");
          }
          const ins = await admin.from("app_flip_opens").insert({
            user_id: user!.id,
            app_id: appId,
            flip_card_id: clientId,
            local_date: localDate,
            idempotency_key: idempotencyKey,
          });
          if (ins.error && !ins.error.message.includes("duplicate")) {
            dbError(ins.error);
          }
          idempotent = Boolean(ins.error?.message.includes("duplicate"));
        }
        const { data: allTodayApps } = await admin
          .from("app_flip_opens")
          .select("flip_card_id")
          .eq("user_id", user!.id)
          .eq("local_date", localDate);
        const existingOpenedIds = Array.isArray(rawState.openedIds)
          ? (rawState.openedIds as unknown[]).map(Number).filter((v) => Number.isSafeInteger(v) && v > 0)
          : [];
        const mergedIds = [...new Set([
          ...existingOpenedIds,
          ...((allTodayApps || []) as { flip_card_id: number }[]).map((r) => Number(r.flip_card_id)),
          clientId,
        ])];
        let bonusAwarded = 0;
        let bonusTotal = Math.max(0, Number((rawState as { bonus?: number }).bonus || 0));
        if (!idempotent && user!.id) {
          try {
            const { data: bonusRes } = await admin.rpc("award_app_flip_lucky_bonus", {
              p_user_id: user!.id,
              p_local_date: localDate,
            });
            if (bonusRes && typeof bonusRes === "object") {
              bonusAwarded = Math.max(0, Number((bonusRes as { bonusAwarded?: number }).bonusAwarded || 0));
              bonusTotal = Math.max(bonusTotal, Number((bonusRes as { bonusTotal?: number }).bonusTotal || 0));
            }
          } catch {
            /* graceful fallback if RPC migration pending */
          }
        }
        return {
          post: appItem,
          flipState: {
            ...rawState,
            localDate,
            allowance: allowance + bonusAwarded,
            bonus: bonusTotal,
            openedIds: mergedIds,
            idempotent,
            bonusAwarded,
          },
          experience: null,
        };
      }
      const { data: post, error: postError } = await db
        .from("posts")
        .select(libraryFields)
        .eq("client_id", clientId)
        // 每日卡池已合并社区与 AI 两个渠道，翻开时不再只认社区内容。
        .in("channel", ["community", "ai"])
        .eq("status", "published")
        .eq("visibility", "public")
        .maybeSingle();
      dbError(postError);
      if (!post) throw new ApiError(404, "卡片内容不存在或已不可用");
      const row = post as unknown as LibraryRow;
      const { data: stats, error: statsError } = await db
        .from("post_rating_stats")
        .select("rating_count,rating_sum")
        .eq("post_id", row.id)
        .maybeSingle();
      dbError(statsError);
      const ratingCount = stats?.rating_count || 0;
      const rarityTier = cardRarityTier(ratingCount ? stats!.rating_sum / ratingCount : 0, ratingCount);
      // 使用 service_role 幂等确保 user_interactions.opened_at 持久化写入（兼容已存在但 opened_at 为空的老记录），
      // 彻底消除 confirm_daily_flip 抛出 card has not been opened 导致 HTTP 409。
      const admin = adminClient();
      const nowIso = new Date().toISOString();
      const ensureOpened = async () => {
        const up = await admin
          .from("user_interactions")
          .upsert(
            { user_id: user!.id, post_id: row.id, opened_at: nowIso },
            { onConflict: "user_id,post_id" },
          );
        if (up.error) {
          await admin
            .from("user_interactions")
            .update({ opened_at: nowIso })
            .eq("user_id", user!.id)
            .eq("post_id", row.id)
            .is("opened_at", null);
        }
      };
      await ensureOpened();
      let confirmed = await db.rpc("confirm_daily_flip", {
        p_post_id: row.id,
        p_idempotency_key: idempotencyKey,
      });
      if (confirmed.error?.message.includes("card has not been opened")) {
        await ensureOpened();
        confirmed = await db.rpc("confirm_daily_flip", {
          p_post_id: row.id,
          p_idempotency_key: idempotencyKey,
        });
      }
      if (confirmed.error?.message.includes("daily_flip_limit_reached")) throw new ApiError(409, "今天的翻卡次数已用完");
      if (confirmed.error?.message.includes("daily_card_unavailable")) throw new ApiError(404, "卡片内容已不可用");
      if (confirmed.error?.message.includes("idempotency_key_reused")) throw new ApiError(409, "翻卡请求编号已被使用，请重新打开卡片");
      if (confirmed.error?.message.includes("card has not been opened")) throw new ApiError(409, "翻卡状态同步中，请稍后重试");
      dbError(confirmed.error);
      let experience: unknown = null;
      if (row.author_id !== user!.id) {
        const awarded = await db.rpc("record_experience_event", { p_event_type: "flip", p_post_id: row.id });
        // The flip itself is already durable. If experience sync fails, retrying
        // this same idempotent request retries the event without charging again.
        if (!awarded.error) experience = awarded.data;
      }
      const presented = (await presentMany(db, [row]))[0];
      const { data: likes, error: likesError } = await db.from("post_like_stats").select("like_count").eq("post_id", row.id).maybeSingle();
      dbError(likesError);
      const rawFlipState = (confirmed.data && typeof confirmed.data === "object")
        ? (confirmed.data as Record<string, unknown>)
        : {};
      const existingOpenedIds = Array.isArray(rawFlipState.openedIds)
        ? (rawFlipState.openedIds as unknown[]).map((v) => Number(v)).filter((v) => Number.isSafeInteger(v) && v > 0)
        : [];
      const flipDate = String(rawFlipState.localDate || new Date().toISOString().slice(0, 10));
      const { data: todayAppOpens } = await admin
        .from("app_flip_opens")
        .select("flip_card_id")
        .eq("user_id", user!.id)
        .eq("local_date", flipDate);
      const appOpenedIds = ((todayAppOpens || []) as { flip_card_id: number }[])
        .map((r) => Number(r.flip_card_id))
        .filter((v) => Number.isSafeInteger(v) && v > 0);
      const normalizedOpenedIds = [...new Set([...existingOpenedIds, ...appOpenedIds, clientId])];
      const normalizedFlipState = {
        ...rawFlipState,
        openedIds: normalizedOpenedIds,
      };
      return {
        post: { ...presented, rarityTier, ratingAverage: ratingCount ? stats!.rating_sum / ratingCount : 0, ratingCount, likeCount: likes?.like_count || 0 },
        flipState: normalizedFlipState,
        experience,
      };
    }
    if (action === "reset") {
      const results = await Promise.all([
        db.from("user_interests").delete().eq("user_id", user!.id),
        db.from("bookmarks").delete().eq("user_id", user!.id),
        db.from("bookmark_collections").delete().eq("user_id", user!.id),
        db.from("user_interactions").delete().eq("user_id", user!.id),
        db.from("comment_reactions").delete().eq("user_id", user!.id),
        db.from("user_blocks").delete().eq("owner_id", user!.id),
        db.from("dm_reads").delete().eq("user_id", user!.id),
        db.from("browsing_preferences").delete().eq("user_id", user!.id),
        db.from("profile_attributes").delete().eq("user_id", user!.id),
      ]);
      for (const result of results) dbError(result.error);
      const { error } = await db
        .from("profiles")
        .update({
          nickname: "探索者",
          bio: "收藏那些值得再读的瞬间",
          avatar_url: null,
          show_bookmarks: false,
        })
        .eq("id", user!.id);
      dbError(error);
      return { reset: true };
    }
    if (action === "preferences") {
      const mode = b.homeMode,
        reading = b.readingMode;
      const count = Number(b.dailyCount);
      if (
        !["waterfall", "blackcard"].includes(String(mode)) ||
        !["standard", "focus", "night"].includes(String(reading)) ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > 30
      )
        throw new ApiError(400, "偏好无效");
      const { error } = await db
        .from("browsing_preferences")
        .upsert({
          user_id: user!.id,
          home_mode: mode,
          daily_count: count,
          reading_mode: reading,
          notifications: b.notifications,
        });
      dbError(error);
      if (Array.isArray(b.interests)) {
        const { data: tags, error } = await db
          .from("interest_tags")
          .select("id")
          .in("name", b.interests);
        dbError(error);
        const { error: remove } = await db
          .from("user_interests")
          .delete()
          .eq("user_id", user!.id);
        dbError(remove);
        if (tags!.length) {
          const { error } = await db
            .from("user_interests")
            .insert(tags!.map((t) => ({ user_id: user!.id, tag_id: t.id })));
          dbError(error);
        }
      }
      return { saved: true };
    }
    if (action === "draft") {
      const title = typeof b.title === "string" ? b.title.trim() : "";
      const body = typeof b.body === "string" ? b.body.trim() : "";
      if (title.length > 80 || body.length > 5000) throw new ApiError(400, "标题或正文超过长度限制");
      const { data: tag, error: tagError } = await db.from("interest_tags").select("id").eq("name", String(b.tag || "生活")).single();
      dbError(tagError);
      const clientId = b.id === undefined || b.id === null ? null : Number(b.id);
      if (clientId !== null && (!Number.isSafeInteger(clientId) || clientId < 1)) throw new ApiError(400, "草稿编号无效");
      const seriesId = typeof b.seriesId === "string" && b.seriesId ? b.seriesId : null;
      if (seriesId) {
        const owned = await db.from("post_series").select("id").eq("id", seriesId).eq("creator_id", user!.id).maybeSingle();
        dbError(owned.error);
        if (!owned.data) throw new ApiError(400, "请选择自己的作品系列");
      }
      let existingQuery = db.from("posts").select("id,status,resource_data").eq("author_id", user!.id).eq("is_demo", false);
      if (clientId !== null) existingQuery = existingQuery.eq("client_id", clientId).in("status", ["draft", "pending_review"]);
      else existingQuery = existingQuery.eq("status", "draft").order("updated_at", { ascending: false }).limit(1);
      const { data: existing, error: existingError } = await existingQuery.maybeSingle();
      dbError(existingError);
      if (clientId !== null && !existing) throw new ApiError(404, "草稿不存在或已不能编辑");
      const attachments = await postAttachments(b.attachments, user!.id, existing?.resource_data);
      const bgmPath = parseBgmPath(b.bgmPath, user!.id);
      if (bgmPath) await assertBgmNotTakenDown(bgmPath);
      const bgmTitle = typeof b.bgmTitle === "string" ? b.bgmTitle.trim().slice(0, 60) : (b.bgmTitle === null ? null : undefined);
      const bgmDurationSec = typeof b.bgmDurationSec === "number" && Number.isFinite(b.bgmDurationSec) ? Math.max(0, Math.min(600, Math.round(b.bgmDurationSec))) : (b.bgmDurationSec === null ? null : undefined);
      const values: Record<string, unknown> = {
        author_id: user!.id, tag_id: tag!.id, title, body, series_id: seriesId,
        resource_data: withPostAttachments(existing?.resource_data, attachments),
        status: existing?.status || "draft",
        ...(b.postKind === "help" ? { post_kind: "help" } : b.postKind === "normal" ? { post_kind: "normal" } : {}),
        ...(bgmPath !== undefined ? { bgm_path: bgmPath, bgm_title: bgmPath ? (bgmTitle || "背景音乐") : null, bgm_duration_sec: bgmPath ? (bgmDurationSec ?? null) : null, bgm_disabled: false } : {}),
        updated_at: new Date().toISOString(),
      };
      if (typeof b.coverUrl === "string") {
        try { const url = new URL(b.coverUrl); values.image_url = ["https:", "http:"].includes(url.protocol) ? url.toString() : null; }
        catch { throw new ApiError(400, "封面图片地址无效"); }
      }
      let result = existing
        ? await db.from("posts").update(values).eq("id", existing.id).eq("author_id", user!.id).select(libraryFields).single()
        : await db.from("posts").insert(values).select(libraryFields).single();
      if (result.error?.code === "23505") {
        const racedDraft = await db.from("posts").select("id").eq("author_id", user!.id).eq("status", "draft").eq("is_demo", false).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        dbError(racedDraft.error);
        if (racedDraft.data) result = await db.from("posts").update(values).eq("id", racedDraft.data.id).eq("author_id", user!.id).select(libraryFields).single();
      }
      dbError(result.error);
      const postId = (result.data as { id: string }).id;
      if (Array.isArray(b.topics)) await replaceTopics(db, postId, b.topics);
      await replacePoll(db, postId, b.poll);
      if (Array.isArray(b.mediaPaths)) {
        const mediaPaths = [...new Set(b.mediaPaths.filter((path): path is string => typeof path === "string"))];
        const splitMedia = splitPostMediaPaths(mediaPaths);
        if (mediaPaths.length > 9 || mediaPaths.some((path) => !path.startsWith(`${user!.id}/`) || path.length > 300 || path.includes(".."))) throw new ApiError(400, "草稿媒体无效；最多添加 9 项媒体（图片、实况动图与视频混排）");
        if (splitMedia.videos.length) {
          const beta = await getVideoBetaAccess(user!.id);
          if (!beta.allowed) throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
        }
        const mediaMeta = await hydrateAndValidateMediaMeta(db, user!.id, mediaPaths, b.mediaMeta, postId);
        const motionPaths = mediaMeta.flatMap((m) => m.kind === "live_photo" && m.motionVideoPath ? [m.motionVideoPath] : []);
        const pathsToCheck = [...new Set([...mediaPaths, ...motionPaths])];
        if (pathsToCheck.length) {
          const storedMedia = await signPostMedia(db, pathsToCheck, 60);
          dbError(storedMedia.error);
          if ((storedMedia.data || []).length !== pathsToCheck.length || storedMedia.data?.some((item) => !item.signedUrl)) throw new ApiError(400, "有媒体尚未同步完成，请重新上传后再保存");
        }
        const rebuilt = await rebuildPostMedia(db, user!.id, postId, mediaPaths, mediaMeta);
        if (rebuilt.error) dbError(rebuilt.error);
        if (!rebuilt.verified) throw new ApiError(409, `有媒体尚未同步完成，请重新上传后再保存（缺失 ${rebuilt.missing.length} 项）`);
      }
      const refreshed = await db.from("posts").select(libraryFields).eq("id", postId).single();
      dbError(refreshed.error);
      return (await presentMany(db, [refreshed.data as unknown as LibraryRow]))[0];
    }
    if (action === "publish") {
      const suppliedSubmissionKey = b.submissionKey === undefined || b.submissionKey === null || b.submissionKey === ""
        ? null
        : uuid(b.submissionKey, "提交编号");
      const publishMediaPaths = Array.isArray(b.mediaPaths) ? [...new Set(b.mediaPaths.filter((path): path is string => typeof path === "string"))] : [];
      const publishMedia = splitPostMediaPaths(publishMediaPaths);
      if (publishMediaPaths.length > 9 || publishMediaPaths.some((path) => !path.startsWith(`${user!.id}/`) || path.length > 300 || path.includes(".."))) {
        throw new ApiError(400, "投稿媒体无效；一篇内容最多添加 9 项媒体（图片、实况动图与视频混排）");
      }
      if (publishMedia.videos.length) {
        const beta = await getVideoBetaAccess(user!.id);
        if (!beta.allowed) throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
      }
      const publishMediaSet = new Set(publishMediaPaths);
      const publishMotionPaths = sanitizeMediaMetaInput(b.mediaMeta, user!.id).flatMap((m) =>
        publishMediaSet.has(m.path) && m.kind === "live_photo" && m.motionVideoPath ? [m.motionVideoPath] : [],
      );
      const publishPathsToCheck = [...new Set([...publishMediaPaths, ...publishMotionPaths])];
      if (publishPathsToCheck.length) {
        const uploaded = await signPostMedia(db, publishPathsToCheck, 60);
        if (uploaded.error) dbError(uploaded.error);
        if ((uploaded.data || []).length !== publishPathsToCheck.length || uploaded.data?.some((item) => !item.signedUrl)) {
          throw new ApiError(409, "图片尚未上传完成，请重试");
        }
      }
      const { data: tag, error: tagError } = await db
        .from("interest_tags")
        .select("id")
        .eq("name", String(b.tag))
        .single();
      dbError(tagError);
      const clientId = b.id === undefined || b.id === null || b.id === "" ? null : Number(b.id);
      if (clientId !== null && (!Number.isSafeInteger(clientId) || clientId < 1)) throw new ApiError(400, "草稿编号无效");
      const title = textField(b.title, "标题", 1, 80);
      const rawBody = String(b.body ?? "").trim().slice(0, 5000);
      const body = publishMedia.videos.length ? (rawBody || title) : textField(b.body, "正文", 1, 5000);
      const checkedTopics = validateTopicNames(b.topics);
      if (checkedTopics.error) throw new ApiError(400, checkedTopics.error);
      const submissionKey = clientId === null ? suppliedSubmissionKey : null;
      const submissionHash = submissionKey ? publishSubmissionHash({
        channel: "community",
        title,
        body,
        tag: String(b.tag),
        topics: checkedTopics.names,
        mediaPaths: publishMediaPaths,
        attachments: Array.isArray(b.attachments) ? b.attachments : [],
        seriesId: typeof b.seriesId === "string" ? b.seriesId : "",
      }) : null;
      const existingByKey = submissionKey
        ? await db.from("posts").select("id,status,resource_data,submission_hash,submission_completed_at")
          .eq("author_id", user!.id).eq("submission_key", submissionKey).maybeSingle()
        : null;
      if (existingByKey) dbError(existingByKey.error);
      if (existingByKey?.data && existingByKey.data.submission_hash !== submissionHash) {
        throw new ApiError(409, "提交编号对应的内容已变化，请返回编辑后重新提交");
      }
      if (existingByKey?.data?.submission_completed_at) {
        const completed = await db.from("posts").select(libraryFields).eq("id", existingByKey.data.id).single();
        dbError(completed.error);
        return (await presentMany(db, [completed.data as unknown as LibraryRow]))[0];
      }
      const existingPost = clientId !== null
        ? await db.from("posts").select("id,status,resource_data").eq("client_id", clientId).eq("author_id", user!.id).single()
        : existingByKey;
      if (existingPost) {
        dbError(existingPost.error);
      }
      const attachments = await postAttachments(b.attachments, user!.id, existingPost?.data?.resource_data);
      const resourceData = withPostAttachments(existingPost?.data?.resource_data, attachments);
      if (existingPost?.data) await ensurePollEditable(db, existingPost.data.id, b.poll);
      const seriesId = typeof b.seriesId === "string" && b.seriesId ? b.seriesId : null;
      if (seriesId) {
        const owned = await db.from("post_series").select("id").eq("id", seriesId).eq("creator_id", user!.id).maybeSingle();
        dbError(owned.error);
        if (!owned.data) throw new ApiError(400, "请选择自己的作品系列");
      }
      if (existingPost?.data?.status === "published") {
        const pollInput = b.poll && typeof b.poll === "object" ? b.poll as Record<string, unknown> : null;
        let poll: { question: string; options: string[] } | null = null;
        if (pollInput) {
          const question = typeof pollInput.question === "string" ? pollInput.question.trim() : "";
          const options = Array.isArray(pollInput.options) ? [...new Set(pollInput.options.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))] : [];
          if (!question || question.length > 180 || options.length < 2 || options.length > 4 || options.some((item) => item.length > 80)) throw new ApiError(400, "投票需要填写问题，并设置 2–4 个不重复选项");
          poll = { question, options };
        }
        const oldMedia = await db.from("post_media").select("storage_path").eq("post_id", existingPost.data.id).order("sort_order");
        dbError(oldMedia.error);
        const mediaPaths = Array.isArray(b.mediaPaths) ? [...new Set(b.mediaPaths.filter((path): path is string => typeof path === "string"))] : (oldMedia.data || []).map((item) => item.storage_path);
        const splitMedia = splitPostMediaPaths(mediaPaths);
        if (mediaPaths.length > 9 || mediaPaths.some((path) => !path.startsWith(`${user!.id}/`) || path.length > 300 || path.includes(".."))) throw new ApiError(400, "投稿媒体无效；一篇内容最多添加 9 项媒体（图片、实况动图与视频混排）");
        if (splitMedia.videos.length) {
          const beta = await getVideoBetaAccess(user!.id);
          if (!beta.allowed) throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
        }
        const mediaMeta = await hydrateAndValidateMediaMeta(db, user!.id, mediaPaths, b.mediaMeta, existingPost.data.id);
        const motionPaths = mediaMeta.flatMap((m) => m.kind === "live_photo" && m.motionVideoPath ? [m.motionVideoPath] : []);
        const pathsToCheck = [...new Set([...mediaPaths, ...motionPaths])];
        if (pathsToCheck.length) {
          const storedMedia = await signPostMedia(db, pathsToCheck, 60);
          dbError(storedMedia.error);
          if ((storedMedia.data || []).length !== pathsToCheck.length || storedMedia.data?.some((item) => !item.signedUrl)) throw new ApiError(400, "有媒体尚未同步完成，请重新上传后再提交");
        }
        let coverUrl: string | null = null;
        if (typeof b.coverUrl === "string") {
          try { const url = new URL(b.coverUrl); if (["https:", "http:"].includes(url.protocol)) coverUrl = url.toString(); }
          catch { throw new ApiError(400, "封面图片地址无效"); }
        }
        const payload = { title, body, tag: String(b.tag), topics: checkedTopics.names, seriesId, poll, mediaPaths, mediaMeta, coverUrl, resourceData };
        const revision = await db.from("post_revisions").upsert({
          post_id: existingPost.data.id, author_id: user!.id, payload, status: "pending", review_note: null,
          reviewed_at: null, reviewed_by: null, updated_at: new Date().toISOString(),
        }, { onConflict: "post_id" }).select("status,review_note").single();
        dbError(revision.error);
        if (!revision.data) throw new ApiError(500, "待审核修改未能保存");
        const current = await db.from("posts").select(libraryFields).eq("id", existingPost.data.id).single();
        dbError(current.error);
        const presented = (await presentMany(db, [current.data as unknown as LibraryRow]))[0];
        const signed = pathsToCheck.length ? await signPostMedia(db, pathsToCheck, 3600) : { data: [], error: null };
        dbError(signed.error);
        const signedByPath = new Map((signed.data || []).flatMap((item) => item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : []));
        return { ...presented, pendingRevision: { status: revision.data.status, reviewNote: revision.data.review_note, payload: { ...payload, ...buildRevisionMediaView(payload, signedByPath) } } };
      }
      const pubBgmPath = parseBgmPath(b.bgmPath, user!.id);
      if (pubBgmPath) await assertBgmNotTakenDown(pubBgmPath);
      const pubBgmTitle = typeof b.bgmTitle === "string" ? b.bgmTitle.trim().slice(0, 60) : (b.bgmTitle === null ? null : undefined);
      const pubBgmDur = typeof b.bgmDurationSec === "number" && Number.isFinite(b.bgmDurationSec) ? Math.max(0, Math.min(600, Math.round(b.bgmDurationSec))) : (b.bgmDurationSec === null ? null : undefined);
      const values = {
        author_id: user!.id,
        tag_id: tag!.id,
        title,
        body,
        series_id: seriesId,
        status: existingPost?.data?.status === "draft" ? "draft" : "pending_review",
        post_kind: b.postKind === "help" ? "help" : "normal",
        image_url: typeof b.coverUrl === "string" ? (() => { try { const url = new URL(b.coverUrl); return ["https:", "http:"].includes(url.protocol) ? url.toString() : null; } catch { return null; } })() : null,
        resource_data: resourceData,
        ...(pubBgmPath !== undefined ? { bgm_path: pubBgmPath, bgm_title: pubBgmPath ? (pubBgmTitle || "背景音乐") : null, bgm_duration_sec: pubBgmPath ? (pubBgmDur ?? null) : null, bgm_disabled: false } : {}),
        ...(typeof b.scheduledAt === "string" && b.scheduledAt && !Number.isNaN(Date.parse(b.scheduledAt))
          ? { scheduled_at: new Date(b.scheduledAt).toISOString() }
          : {}),
        ...(submissionKey ? { submission_key: submissionKey, submission_hash: submissionHash } : {}),
        ...(submissionKey ? { submission_completed_at: null } : {}),
      };
      const q = db.from("posts");
      let saved = clientId !== null
        ? await q
            .update(values)
            .eq("client_id", clientId)
            .eq("author_id", user!.id)
            .select(libraryFields)
            .single()
        : existingPost?.data
          ? await q.update(values).eq("id", existingPost.data.id).eq("author_id", user!.id).select(libraryFields).single()
          : await q.insert(values).select(libraryFields).single();
      if (saved.error?.code === "23505" && submissionKey) {
        const raced = await db.from("posts").select("id,submission_hash,submission_completed_at")
          .eq("author_id", user!.id).eq("submission_key", submissionKey).maybeSingle();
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
      const postId = (saved.data as { id: string }).id;
      if (pubBgmPath) {
        const adm = adminClient();
        await adm.from("audio_copyright_consents").update({ post_id: postId }).eq("user_id", user!.id).eq("storage_path", pubBgmPath).is("post_id", null);
      }
      if (Array.isArray(b.topics)) await replaceTopics(db, postId, b.topics);
      await replacePoll(db, postId, b.poll);
      if (Array.isArray(b.mediaPaths)) {
        const mediaPaths = [...new Set(b.mediaPaths.filter((path): path is string => typeof path === "string"))];
        const splitMedia = splitPostMediaPaths(mediaPaths);
        if (mediaPaths.length > 9 || mediaPaths.some((path) => !path.startsWith(`${user!.id}/`) || path.length > 300 || path.includes("..")))
          throw new ApiError(400, "投稿媒体无效；一篇内容最多添加 9 项媒体（图片、实况动图与视频混排）");
        if (splitMedia.videos.length) {
          const beta = await getVideoBetaAccess(user!.id);
          if (!beta.allowed) throw new ApiError(403, "视频发布为 Beta 灰度功能，请先申请开通或输入邀请码解锁");
        }
        const mediaMeta = await hydrateAndValidateMediaMeta(db, user!.id, mediaPaths, b.mediaMeta, postId);
        const rebuilt = await rebuildPostMedia(db, user!.id, postId, mediaPaths, mediaMeta);
        if (rebuilt.error) dbError(rebuilt.error);
        if (!rebuilt.verified) throw new ApiError(409, `媒体尚未上传完成或已失效，请重新上传后再发布（缺失 ${rebuilt.missing.length} 项）`);
      }
      const { error: publishError } = await db.from("posts").update({ status: "pending_review", updated_at: new Date().toISOString() }).eq("id", postId).eq("author_id", user!.id);
      dbError(publishError);
      const refreshed = await db.from("posts").select(libraryFields).eq("id", postId).single();
      dbError(refreshed.error);
      // 发布前已完成一次 AI 分类时，不再重复入队分类任务；安全审核始终保留。
            if (Array.isArray(b.appIds)) {
        const appIds = [...new Set(b.appIds.filter((item: unknown): item is string => typeof item === "string" && /^[0-9a-f-]{36}$/i.test(item)))].slice(0, 5);
        const adm = (await import("@/lib/server/admin-client")).adminClient();
        await adm.from("post_app_links").delete().eq("post_id", postId);
        if (appIds.length) {
          await adm.from("post_app_links").insert(appIds.map((app_id, sort_order) => ({ post_id: postId, app_id, sort_order })));
        }
      }
      if (b.routeConfirmed !== true) await enqueuePostClassification(postId);
      await enqueuePostReview(postId);
      const admForMode = (await import("@/lib/server/admin-client")).adminClient();
      const reviewMode = await getReviewModeForPost(admForMode, postId);
      if (submissionKey) {
        const completed = await db.from("posts").update({ submission_completed_at: new Date().toISOString() })
          .eq("id", postId).eq("author_id", user!.id).eq("submission_key", submissionKey);
        dbError(completed.error);
      }
      const presentedPost = (await presentMany(db, [refreshed.data as unknown as LibraryRow]))[0];
      return { ...presentedPost, reviewMode };
    }
    let postQuery = db
      .from("posts")
      .select("id,author_id")
      .eq("client_id", Number(b.id));
    if (action === "delete") postQuery = postQuery.eq("author_id", user!.id);
    else postQuery = postQuery.eq("status", "published");
    const { data: post, error } = await postQuery.single();
    dbError(error);
    if (action === "delete") {
      const media = await db.from("post_media").select("storage_path,thumbnail_path,retina_thumbnail_path,motion_video_path").eq("post_id", post!.id);
      dbError(media.error);
      const revision = await db.from("post_revisions").select("payload").eq("post_id", post!.id).maybeSingle();
      dbError(revision.error);
      const revisionPaths: string[] = Array.isArray(revision.data?.payload?.mediaPaths) ? revision.data.payload.mediaPaths.filter((path: unknown): path is string => typeof path === "string" && path.startsWith(`${user!.id}/`)) : [];
      const revisionMotionPaths: string[] = Array.isArray(revision.data?.payload?.mediaMeta)
        ? revision.data.payload.mediaMeta.flatMap((entry: unknown) => {
            const p = entry && typeof entry === "object" ? (entry as { motionVideoPath?: unknown }).motionVideoPath : null;
            return typeof p === "string" && p.startsWith(`${user!.id}/`) ? [p] : [];
          })
        : [];
      const paths = [...new Set([
        ...(media.data || []).flatMap((item) => [
          item.storage_path,
          item.thumbnail_path,
          item.retina_thumbnail_path,
          item.motion_video_path && item.motion_video_path.startsWith(`${user!.id}/`) ? item.motion_video_path : null,
        ].filter((path): path is string => Boolean(path))),
        ...revisionPaths.flatMap((path) => [path, ...mediaVariants(path)]),
        ...revisionMotionPaths,
      ])];
      const grouped = new Map<string, string[]>();
      for (const path of paths) {
        const bucket = mediaBucketForPath(path);
        grouped.set(bucket, [...(grouped.get(bucket) || []), path]);
      }
      const removed = await Promise.all([...grouped].map(([bucket, bucketPaths]) => db.storage.from(bucket).remove(bucketPaths)));
      dbError(removed.find((result) => result.error)?.error ?? null);
      // 探索页广告位引用了这篇内容时，外键置空会撞上"广告开启必须有内容"的约束，
      // 导致整条删除回滚。先解除引用再删。
      await detachExplorationAd(db, post!.id);
      await removePostAttachments(db, post!.id);
      const { error } = await db
        .from("posts")
        .delete()
        .eq("id", post!.id)
        .eq("author_id", user!.id);
      dbError(error);
      return { removed: true };
    }
    if (action === "bookmark") {
      const result = b.value
        ? await db
            .from("bookmarks")
            .upsert({ user_id: user!.id, post_id: post!.id })
        : await db
            .from("bookmarks")
            .delete()
            .eq("user_id", user!.id)
            .eq("post_id", post!.id);
      dbError(result.error);
      if (b.value) {
        try {
          await maybeNotifyPostMilestones({ admin: adminClient(), postId: post!.id, metric: "save" });
        } catch {
          // Milestone check failure must never break bookmarking.
        }
      }
      return { saved: !!b.value };
    }
    const fields: Record<string, unknown> = {
      user_id: user!.id,
      post_id: post!.id,
    };
    if (action === "view") {
      const { data: viewCount, error: viewError } = await db.rpc("record_post_view", { p_post_id: post!.id });
      dbError(viewError);
      return { saved: true, viewCount: Number(viewCount) || 0 };
    }
    else if (action === "complete")
      fields.completed_at = new Date().toISOString();
    else if (action === "like") fields.liked = !!b.value;
    else if (action === "dismiss") fields.skipped_at = new Date().toISOString();
    else throw new ApiError(400, "操作无效");
    const { error: write } = await db.from("user_interactions").upsert(fields);
    dbError(write);
    if (action === "like" && b.value) {
      try {
        await maybeNotifyPostMilestones({ admin: adminClient(), postId: post!.id, metric: "like" });
      } catch {
        // Milestone check failure must never break liking.
      }
    }
    return { saved: true };
  });
}
