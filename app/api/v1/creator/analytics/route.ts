import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { readUserMfaConfigVersioned } from "@/lib/server/security-center";
import {
  CREATOR_PERKS,
  INCENTIVE_RULES,
  shanghaiDateKey,
  shanghaiMonthKey,
  shanghaiWeekStart,
  syncCreatorIncentives,
} from "@/lib/server/creator-incentives";
import { getBoostSummaryForAnalytics } from "@/lib/server/boost-cards";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SOURCE_LABELS: Record<string, string> = {
  home: "首页推荐",
  discover: "发现页",
  video_feed: "视频流",
  search: "搜索",
  profile: "个人主页",
  detail: "作品详情",
  topic: "话题",
  series: "合集",
  share: "分享",
  other: "其他",
};

function shanghaiHour(input: string): number {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return 0;
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    hour12: false,
  }).format(d);
  const n = Number(h);
  return Number.isFinite(n) ? n % 24 : 0;
}

function deltaPct(curr: number, prev: number): number | null {
  if (prev <= 0) return curr > 0 ? 100 : null;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

function computeCreatorStage(publishedCount: number, totalViews: number, totalFollowers: number) {
  if (totalFollowers >= 500 || totalViews >= 50000) {
    return {
      key: "influential",
      title: "影响力创作者",
      description: "你的作品持续影响大量读者，保持稳定输出与系列沉淀",
      progress: totalFollowers,
      target: Math.max(1000, totalFollowers),
    };
  }
  if (totalFollowers >= 100 || totalViews >= 5000 || publishedCount >= 10) {
    return {
      key: "growing",
      title: "成长创作者",
      description: "内容已建立稳定受众，可以尝试合集连载提升复访",
      progress: Math.min(totalFollowers, 500),
      target: 500,
    };
  }
  if (publishedCount >= 1) {
    return {
      key: "rising",
      title: "新星创作者",
      description: "已经迈出创作第一步，冲刺 10 篇作品与 100 位粉丝",
      progress: Math.min(publishedCount, 10),
      target: 10,
    };
  }
  return {
    key: "starter",
    title: "萌新创作者",
    description: "发布你的第一篇作品，开启创作者成长之旅",
    progress: 0,
    target: 1,
  };
}

function computeLevel(expTotal: number): { level: number; levelTitle: string } {
  if (expTotal >= 2000) return { level: 5, levelTitle: "黑卡大师" };
  if (expTotal >= 1000) return { level: 4, levelTitle: "领航创作者" };
  if (expTotal >= 500) return { level: 3, levelTitle: "进阶创作者" };
  if (expTotal >= 150) return { level: 2, levelTitle: "活跃创作者" };
  return { level: 1, levelTitle: "初遇创作者" };
}

function normalizeDays(raw: string | null): 7 | 30 | 90 {
  if (raw === "30") return 30;
  if (raw === "90") return 90;
  return 7;
}

function radarScore(mine: number, peerAvg: number, floorMax = 1): { scoreMine: number; scorePeer: number; percentile: number } {
  const safeMine = Math.max(0, mine);
  const safePeer = Math.max(0, peerAvg);
  const ref = Math.max(floorMax, safePeer * 2, safeMine * 1.15);
  const scoreMine = Math.round(Math.min(100, (safeMine / ref) * 100));
  const scorePeer = Math.round(Math.min(100, (safePeer / ref) * 100));
  let percentile = 50;
  if (safePeer <= 0) {
    percentile = safeMine > 0 ? 85 : 50;
  } else {
    const ratio = safeMine / safePeer;
    percentile = Math.max(5, Math.min(99, Math.round(50 + (ratio - 1) * 35)));
  }
  return { scoreMine, scorePeer, percentile };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req, true);
    const admin = adminClient();
    const userId = user!.id;

    const days = normalizeDays(req.nextUrl.searchParams.get("days"));
    const filter = (req.nextUrl.searchParams.get("filter") || "all").trim().toLowerCase();
    const sort = (req.nextUrl.searchParams.get("sort") || "newest").trim().toLowerCase();
    const query = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const periodStartMs = nowMs - days * 86400 * 1000;
    const prevStartMs = periodStartMs - days * 86400 * 1000;
    const periodStartIso = new Date(periodStartMs).toISOString();
    const prevStartIso = new Date(prevStartMs).toISOString();

    // Build chronological Shanghai date keys for the requested window
    const dateKeys: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      dateKeys.push(shanghaiDateKey(new Date(nowMs - i * 86400 * 1000)));
    }
    const dailyMap = new Map(
      dateKeys.map((date) => [
        date,
        {
          date,
          views: 0,
          likes: 0,
          saves: 0,
          comments: 0,
          followsGained: 0,
          unfollows: 0,
          netFollowers: 0,
          revisits: 0,
          completions: 0,
        },
      ]),
    );

    // Fetch core profile, posts, series, followers, restrictions, badges, exp, apps in parallel
    const [
      profileRes,
      postsRes,
      seriesRes,
      followersTotalRes,
      followersRecentRes,
      restrictionsRes,
      badgesRes,
      expRes,
      appsRes,
      missionsRes,
      activeTopicEventsRes,
      featuredTagsRes,
      streakProtectionsRes,
      perkClaimsRes,
    ] = await Promise.all([
      admin
        .from("profiles")
        .select("id,nickname,avatar_url,bio")
        .eq("id", userId)
        .maybeSingle(),
      admin
        .from("posts")
        .select("id,client_id,title,image_url,status,visibility,tag_id,view_count,featured_at,created_at,updated_at")
        .eq("author_id", userId)
        .order("created_at", { ascending: false })
        .limit(500),
      admin
        .from("post_series")
        .select("id,title")
        .eq("creator_id", userId)
        .limit(100),
      admin
        .from("creator_follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("creator_id", userId),
      admin
        .from("creator_follows")
        .select("follower_id,created_at")
        .eq("creator_id", userId)
        .gte("created_at", prevStartIso)
        .limit(5000),
      admin
        .from("account_ability_restrictions")
        .select("ability,reason,until")
        .eq("user_id", userId)
        .eq("active", true),
      admin
        .from("user_badge_awards")
        .select("id,revoked_at,profile_badge_types(slug,label)")
        .eq("user_id", userId)
        .is("revoked_at", null),
      admin
        .from("experience_events")
        .select("points,event_key")
        .eq("user_id", userId)
        .limit(5000),
      admin
        .from("apps")
        .select("id,acquisition_count")
        .eq("owner_user_id", userId)
        .is("deleted_at", null)
        .limit(200),
      db.rpc("my_creator_missions"),
      admin
        .from("topic_events")
        .select("topic_id")
        .lte("starts_at", nowIso)
        .gt("ends_at", nowIso)
        .not("topic_id", "is", null)
        .limit(100),
      admin
        .from("interest_tags")
        .select("id")
        .eq("active", true)
        .eq("is_featured", true)
        .limit(200),
      admin
        .from("creator_streak_protections")
        .select("month_key,protected_date")
        .eq("creator_id", userId)
        .limit(60),
      admin
        .from("creator_incentive_perks_claims")
        .select("perk_key,reward_exp,claimed_at")
        .eq("creator_id", userId)
        .limit(50),
    ]);

    dbError(postsRes.error);

    const activeTopicIds = new Set<number>();
    if (!activeTopicEventsRes.error && activeTopicEventsRes.data) {
      for (const row of activeTopicEventsRes.data) {
        const tid = Number(row.topic_id);
        if (Number.isFinite(tid)) activeTopicIds.add(tid);
      }
    }
    if (!featuredTagsRes.error && featuredTagsRes.data) {
      for (const row of featuredTagsRes.data) {
        const tid = Number(row.id);
        if (Number.isFinite(tid)) activeTopicIds.add(tid);
      }
    }

    const profileRow = profileRes.data as { id?: string; nickname?: string; avatar_url?: string | null; bio?: string } | null;
    const allPosts = (postsRes.data || []) as Array<{
      id: string;
      client_id: number;
      title: string;
      image_url: string | null;
      status: string;
      visibility?: string | null;
      tag_id?: number | null;
      view_count: number | null;
      featured_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const publishedPosts = allPosts.filter((p) => p.status === "published");
    const publishedCount = publishedPosts.length;
    const draftCount = allPosts.filter((p) => p.status === "draft").length;
    const pendingCount = allPosts.filter((p) => p.status === "pending_review").length;
    const rejectedCount = allPosts.filter((p) => p.status === "hidden").length;
    const featuredCount = publishedPosts.filter((p) => Boolean(p.featured_at)).length;

    const allPostIds = allPosts.map((p) => String(p.id));
    const publishedIds = publishedPosts.map((p) => String(p.id));
    const sumPostViewCounts = publishedPosts.reduce((sum, p) => sum + Number(p.view_count || 0), 0);
    const totalFollowers = Number(followersTotalRes.count || 0);

    // Media info (isVideo, imageCount, hasLivePhoto) + linked app acquisitions
    const mediaStats = new Map<string, { isVideo: boolean; imageCount: number; hasLivePhoto: boolean }>();
    const appAcquisitionsByPost = new Map<string, number>();
    if (allPostIds.length) {
      const [mediaRes, appLinksRes] = await Promise.all([
        admin
          .from("post_media")
          .select("post_id,is_video,storage_path,media_kind")
          .in("post_id", allPostIds)
          .limit(5000),
        publishedIds.length
          ? admin
              .from("post_app_links")
              .select("post_id,apps(acquisition_count)")
              .in("post_id", publishedIds)
              .limit(5000)
          : Promise.resolve({ data: null, error: null }),
      ]);

      let mediaRows: Array<Record<string, unknown>> = [];
      if (!mediaRes.error && mediaRes.data) {
        mediaRows = mediaRes.data as Array<Record<string, unknown>>;
      } else {
        const fallbackMediaRes = await admin
          .from("post_media")
          .select("post_id,is_video,storage_path")
          .in("post_id", allPostIds)
          .limit(5000);
        if (!fallbackMediaRes.error && fallbackMediaRes.data) {
          mediaRows = fallbackMediaRes.data as Array<Record<string, unknown>>;
        }
      }

      for (const m of mediaRows) {
        const pid = String(m.post_id);
        const cur = mediaStats.get(pid) || { isVideo: false, imageCount: 0, hasLivePhoto: false };
        const mediaKind = typeof m.media_kind === "string" ? m.media_kind : "";
        const isVid = Boolean(m.is_video) ||
          mediaKind === "video" ||
          /\.(mp4|webm|mov|m4v)$/i.test(String(m.storage_path || ""));
        if (mediaKind === "live_photo") {
          cur.hasLivePhoto = true;
          cur.imageCount += 1;
        } else if (isVid) {
          cur.isVideo = true;
        } else {
          cur.imageCount += 1;
        }
        mediaStats.set(pid, cur);
      }

      if (!appLinksRes.error && appLinksRes.data) {
        for (const row of appLinksRes.data as Array<Record<string, unknown>>) {
          const pid = String(row.post_id || "");
          if (!pid) continue;
          const rel = row.apps as { acquisition_count?: number | null } | Array<{ acquisition_count?: number | null }> | null;
          const appList = Array.isArray(rel) ? rel : rel ? [rel] : [];
          let added = 0;
          for (const appItem of appList) {
            added += Math.max(0, Number(appItem?.acquisition_count || 0));
          }
          if (added > 0) {
            appAcquisitionsByPost.set(pid, (appAcquisitionsByPost.get(pid) || 0) + added);
          }
        }
      }
    }

    // Account restrictions & MFA & certification
    const activeRestrictions = (!restrictionsRes.error && restrictionsRes.data)
      ? restrictionsRes.data.filter((r) => !r.until || Date.parse(String(r.until)) > nowMs)
      : [];
    let accountStatus: "normal" | "warning" | "restricted" = "normal";
    let statusReason: string | null = null;
    if (activeRestrictions.length > 0) {
      const hard = activeRestrictions.some((r) => r.ability === "login" || r.ability === "publish");
      accountStatus = hard ? "restricted" : "warning";
      statusReason = String(activeRestrictions[0]?.reason || "") || null;
    }
    const accountStatusLabel =
      accountStatus === "restricted"
        ? "账号受限"
        : accountStatus === "warning"
          ? "状态待关注"
          : "账号正常";

    let mfaEnabled = false;
    try {
      const { config } = await readUserMfaConfigVersioned(userId);
      mfaEnabled = Boolean(config.methods.totp && config.totpSecret);
    } catch {
      mfaEnabled = false;
    }

    let certificationLabel: string | null = null;
    if (!badgesRes.error && badgesRes.data) {
      for (const row of badgesRes.data) {
        const badge = row.profile_badge_types as { slug?: string; label?: string } | { slug?: string; label?: string }[] | null;
        const b = Array.isArray(badge) ? badge[0] : badge;
        if (b?.label && (b.slug?.includes("certified") || b.slug?.includes("official"))) {
          certificationLabel = b.label;
          break;
        }
      }
    }

    // Metrics aggregation from user_interactions, bookmarks, comments
    let periodViews = 0;
    let prevViews = 0;
    let periodLikes = 0;
    let prevLikes = 0;
    let periodSaves = 0;
    let prevSaves = 0;
    let periodComments = 0;
    let prevComments = 0;
    let periodCompletions = 0;
    let prevCompletions = 0;
    let depthSum = 0;
    let depthCount = 0;
    let revisits = 0;

    const viewsByPost = new Map<string, number>();
    const likesByPost = new Map<string, number>();
    const savesByPost = new Map<string, number>();
    const commentsByPost = new Map<string, number>();
    const completionsByPost = new Map<string, number>();
    const depthSumByPost = new Map<string, number>();
    const depthCountByPost = new Map<string, number>();

    const sourceCounts = new Map<string, number>();
    const prevSourceCounts = new Map<string, number>();
    const activeHoursCounts = new Array<number>(24).fill(0);
    const interactorIds = new Set<string>();
    const videoDurationByPost = new Map<string, number>();

    let totalInteractionRowsForCreator = 0;
    const allTimeLikesByPost = new Map<string, number>();
    const allTimeSavesByPost = new Map<string, number>();
    const allTimeCommentsByPost = new Map<string, number>();
    const allTimeCompletionsByPost = new Map<string, number>();

    if (publishedIds.length) {
      // Try querying telemetry columns first; gracefully fall back if migration hasn't run.
      const [
        interRes,
        savesRes,
        commentsRes,
        allTimeInterCountRes,
        allTimeLikesRes,
        allTimeCompletionsRes,
        allTimeSavesRes,
        allTimeCommentsRes,
      ] = await Promise.all([
        admin
          .from("user_interactions")
          .select("user_id,post_id,opened_at,liked,liked_at,completed_at,exposure_count,source,image_depth,video_duration")
          .in("post_id", publishedIds)
          .gte("opened_at", prevStartIso)
          .limit(10000),
        admin
          .from("bookmarks")
          .select("user_id,post_id,created_at")
          .in("post_id", publishedIds)
          .gte("created_at", prevStartIso)
          .limit(5000),
        admin
          .from("comments")
          .select("author_id,post_id,created_at")
          .in("post_id", publishedIds)
          .eq("status", "visible")
          .neq("author_id", userId)
          .gte("created_at", prevStartIso)
          .limit(5000),
        admin
          .from("user_interactions")
          .select("post_id", { count: "exact", head: true })
          .in("post_id", publishedIds),
        admin
          .from("user_interactions")
          .select("post_id")
          .in("post_id", publishedIds)
          .eq("liked", true)
          .limit(20000),
        admin
          .from("user_interactions")
          .select("post_id")
          .in("post_id", publishedIds)
          .not("completed_at", "is", null)
          .limit(20000),
        admin
          .from("bookmarks")
          .select("post_id")
          .in("post_id", publishedIds)
          .limit(20000),
        admin
          .from("comments")
          .select("post_id")
          .in("post_id", publishedIds)
          .eq("status", "visible")
          .neq("author_id", userId)
          .limit(20000),
      ]);

      let interRows: Array<Record<string, unknown>> = [];
      if (!interRes.error && interRes.data) {
        interRows = interRes.data as Array<Record<string, unknown>>;
      } else {
        const fallbackInterRes = await admin
          .from("user_interactions")
          .select("user_id,post_id,opened_at,liked,liked_at,completed_at,exposure_count")
          .in("post_id", publishedIds)
          .gte("opened_at", prevStartIso)
          .limit(10000);
        if (!fallbackInterRes.error && fallbackInterRes.data) {
          interRows = fallbackInterRes.data as Array<Record<string, unknown>>;
        }
      }

      if (!allTimeInterCountRes.error) {
        totalInteractionRowsForCreator = Number(allTimeInterCountRes.count || 0);
      }
      if (!allTimeLikesRes.error && allTimeLikesRes.data) {
        for (const r of allTimeLikesRes.data) {
          const pid = String(r.post_id);
          allTimeLikesByPost.set(pid, (allTimeLikesByPost.get(pid) || 0) + 1);
        }
      }
      if (!allTimeCompletionsRes.error && allTimeCompletionsRes.data) {
        for (const r of allTimeCompletionsRes.data) {
          const pid = String(r.post_id);
          allTimeCompletionsByPost.set(pid, (allTimeCompletionsByPost.get(pid) || 0) + 1);
        }
      }
      if (!allTimeSavesRes.error && allTimeSavesRes.data) {
        for (const r of allTimeSavesRes.data) {
          const pid = String(r.post_id);
          allTimeSavesByPost.set(pid, (allTimeSavesByPost.get(pid) || 0) + 1);
        }
      }
      if (!allTimeCommentsRes.error && allTimeCommentsRes.data) {
        for (const r of allTimeCommentsRes.data) {
          const pid = String(r.post_id);
          allTimeCommentsByPost.set(pid, (allTimeCommentsByPost.get(pid) || 0) + 1);
        }
      }

      for (const r of interRows) {
        const pid = String(r.post_id);
        const openedAt = r.opened_at ? String(r.opened_at) : "";
        const openedMs = openedAt ? Date.parse(openedAt) : 0;
        const isCurrent = openedMs >= periodStartMs;
        const isPrev = openedMs >= prevStartMs && openedMs < periodStartMs;
        const isLiked = Boolean(r.liked);
        const likedAt = r.liked_at ? String(r.liked_at) : openedAt;
        const likedMs = likedAt ? Date.parse(likedAt) : 0;
        const isCompleted = Boolean(r.completed_at);
        const exposureCount = Number(r.exposure_count || 0);
        const depth = r.image_depth !== null && r.image_depth !== undefined ? Number(r.image_depth) : null;
        const vdur = r.video_duration !== null && r.video_duration !== undefined ? Number(r.video_duration) : null;
        const src = typeof r.source === "string" && r.source.trim() ? r.source.trim() : "other";

        if (vdur !== null && Number.isFinite(vdur) && vdur > 0) {
          const prevMax = videoDurationByPost.get(pid) || 0;
          if (vdur > prevMax) videoDurationByPost.set(pid, Math.round(vdur));
        }

        if (isCurrent) {
          periodViews += 1;
          viewsByPost.set(pid, (viewsByPost.get(pid) || 0) + 1);
          const dk = shanghaiDateKey(openedAt);
          const bucket = dailyMap.get(dk);
          if (bucket) {
            bucket.views += 1;
            if (isCompleted) bucket.completions += 1;
            if (exposureCount >= 2) bucket.revisits += 1;
          }
          if (isCompleted) {
            periodCompletions += 1;
            completionsByPost.set(pid, (completionsByPost.get(pid) || 0) + 1);
          }
          if (exposureCount >= 2) revisits += 1;
          if (depth !== null && Number.isFinite(depth)) {
            depthSum += depth;
            depthCount += 1;
            depthSumByPost.set(pid, (depthSumByPost.get(pid) || 0) + depth);
            depthCountByPost.set(pid, (depthCountByPost.get(pid) || 0) + 1);
          }
          sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
          if (openedAt) activeHoursCounts[shanghaiHour(openedAt)] += 1;
          if (r.user_id) interactorIds.add(String(r.user_id));
        } else if (isPrev) {
          prevViews += 1;
          if (isCompleted) prevCompletions += 1;
          prevSourceCounts.set(src, (prevSourceCounts.get(src) || 0) + 1);
        }

        if (isLiked) {
          if (likedMs >= periodStartMs) {
            periodLikes += 1;
            likesByPost.set(pid, (likesByPost.get(pid) || 0) + 1);
            const bucket = dailyMap.get(shanghaiDateKey(likedAt));
            if (bucket) bucket.likes += 1;
          } else if (likedMs >= prevStartMs && likedMs < periodStartMs) {
            prevLikes += 1;
          }
        }
      }

      if (!savesRes.error && savesRes.data) {
        for (const r of savesRes.data) {
          const pid = String(r.post_id);
          const createdAt = String(r.created_at);
          const ms = Date.parse(createdAt);
          if (ms >= periodStartMs) {
            periodSaves += 1;
            savesByPost.set(pid, (savesByPost.get(pid) || 0) + 1);
            const bucket = dailyMap.get(shanghaiDateKey(createdAt));
            if (bucket) bucket.saves += 1;
            if (r.user_id) interactorIds.add(String(r.user_id));
          } else if (ms >= prevStartMs) {
            prevSaves += 1;
          }
        }
      }

      if (!commentsRes.error && commentsRes.data) {
        for (const r of commentsRes.data) {
          const pid = String(r.post_id);
          const createdAt = String(r.created_at);
          const ms = Date.parse(createdAt);
          if (ms >= periodStartMs) {
            periodComments += 1;
            commentsByPost.set(pid, (commentsByPost.get(pid) || 0) + 1);
            const bucket = dailyMap.get(shanghaiDateKey(createdAt));
            if (bucket) bucket.comments += 1;
          } else if (ms >= prevStartMs) {
            prevComments += 1;
          }
        }
      }
    }

    // Follow events (prefer creator_follow_events, fall back to creator_follows)
    let periodGained = 0;
    let periodUnfollows = 0;
    let prevGained = 0;
    let prevUnfollows = 0;

    const followEventsRes = await admin
      .from("creator_follow_events")
      .select("event_type,created_at,follower_id")
      .eq("creator_id", userId)
      .gte("created_at", prevStartIso)
      .limit(10000);

    if (!followEventsRes.error && followEventsRes.data) {
      for (const ev of followEventsRes.data) {
        const createdAt = String(ev.created_at);
        const ms = Date.parse(createdAt);
        const isFollow = ev.event_type === "follow";
        if (ms >= periodStartMs) {
          if (isFollow) {
            periodGained += 1;
            if (ev.follower_id) interactorIds.add(String(ev.follower_id));
          } else {
            periodUnfollows += 1;
          }
          const bucket = dailyMap.get(shanghaiDateKey(createdAt));
          if (bucket) {
            if (isFollow) bucket.followsGained += 1;
            else bucket.unfollows += 1;
            bucket.netFollowers = bucket.followsGained - bucket.unfollows;
          }
        } else if (ms >= prevStartMs) {
          if (isFollow) prevGained += 1;
          else prevUnfollows += 1;
        }
      }
    } else if (!followersRecentRes.error && followersRecentRes.data) {
      for (const row of followersRecentRes.data) {
        const createdAt = String(row.created_at);
        const ms = Date.parse(createdAt);
        if (ms >= periodStartMs) {
          periodGained += 1;
          const bucket = dailyMap.get(shanghaiDateKey(createdAt));
          if (bucket) {
            bucket.followsGained += 1;
            bucket.netFollowers = bucket.followsGained - bucket.unfollows;
          }
          if (row.follower_id) interactorIds.add(String(row.follower_id));
        } else if (ms >= prevStartMs) {
          prevGained += 1;
        }
      }
    }

    const periodNetFollowers = periodGained - periodUnfollows;
    const prevNetFollowers = prevGained - prevUnfollows;

    const completionRate = periodViews > 0 ? Math.round((periodCompletions / periodViews) * 1000) / 10 : 0;
    const prevCompletionRate = prevViews > 0 ? Math.round((prevCompletions / prevViews) * 1000) / 10 : 0;
    const avgImageDepth = depthCount > 0 ? Math.round((depthSum / depthCount) * 10) / 10 : null;

    // Peer averages for radar (aggregate across published posts in the period, no PII exposed)
    let peerViewsAvg = 0;
    let peerEngagementAvg = 0;
    let peerPostsAvg = 1;
    let peerNetFollowersAvg = 0;
    let peerCompletionAvg = 0;

    const [peerPostsRes, peerFollowsRes] = await Promise.all([
      admin
        .from("posts")
        .select("author_id,view_count")
        .eq("status", "published")
        .gte("created_at", periodStartIso)
        .limit(2000),
      admin
        .from("creator_follows")
        .select("creator_id")
        .gte("created_at", periodStartIso)
        .limit(2000),
    ]);

    const peerCreators = new Set<string>();
    const peerViewsByCreator = new Map<string, number>();
    if (!peerPostsRes.error && peerPostsRes.data) {
      for (const p of peerPostsRes.data) {
        const aid = p.author_id ? String(p.author_id) : "";
        if (!aid) continue;
        peerCreators.add(aid);
        peerViewsByCreator.set(aid, (peerViewsByCreator.get(aid) || 0) + Number(p.view_count || 0));
      }
      if (peerCreators.size > 0) {
        peerPostsAvg = Math.round((peerPostsRes.data.length / peerCreators.size) * 10) / 10;
        const totalPeerViews = [...peerViewsByCreator.values()].reduce((a, b) => a + b, 0);
        peerViewsAvg = Math.round(totalPeerViews / peerCreators.size);
      }
    }

    if (!peerFollowsRes.error && peerFollowsRes.data && peerFollowsRes.data.length) {
      const creatorsWithFollows = new Set(peerFollowsRes.data.map((r) => String(r.creator_id)));
      const denom = Math.max(creatorsWithFollows.size, peerCreators.size, 1);
      peerNetFollowersAvg = Math.round((peerFollowsRes.data.length / denom) * 10) / 10;
    }

    // Use modest non-zero peer baseline for engagement & completion rate when DB is sparse
    peerEngagementAvg = 8.0;
    peerCompletionAvg = 35.0;

    const mineEngagementRate = periodViews > 0
      ? Math.round(((periodLikes + periodSaves + periodComments) / periodViews) * 1000) / 10
      : 0;
    const minePostsInPeriod = publishedPosts.filter((p) => Date.parse(p.created_at) >= periodStartMs).length;

    const viewsR = radarScore(periodViews, peerViewsAvg, 20);
    const engR = radarScore(mineEngagementRate, peerEngagementAvg, 20);
    const postsR = radarScore(minePostsInPeriod, peerPostsAvg, 3);
    const folR = radarScore(Math.max(0, periodNetFollowers), peerNetFollowersAvg, 5);
    const compR = radarScore(completionRate, peerCompletionAvg, 60);

    const radar = [
      { key: "views", label: "阅读量", mine: periodViews, peerAvg: peerViewsAvg, ...viewsR },
      { key: "engagementRate", label: "互动率", mine: mineEngagementRate, peerAvg: peerEngagementAvg, ...engR },
      { key: "postsCount", label: "投稿量", mine: minePostsInPeriod, peerAvg: peerPostsAvg, ...postsR },
      { key: "netFollowers", label: "粉丝净增", mine: periodNetFollowers, peerAvg: peerNetFollowersAvg, ...folR },
      { key: "completionRate", label: "完播率", mine: completionRate, peerAvg: peerCompletionAvg, ...compR },
    ];

    // Ensure all-time views is never smaller than period views or interaction row count.
    const allTimeViews = Math.max(sumPostViewCounts, totalInteractionRowsForCreator, periodViews);
    const totalViews = allTimeViews;

    // Weekly posting strip (Mon–Sun Asia/Shanghai)
    const weekMondayKey = shanghaiWeekStart(new Date(nowMs));
    const [wy, wm, wd] = weekMondayKey.split("-").map(Number);
    const weekMondayUtcMs = Date.UTC(wy, (wm || 1) - 1, wd || 1);
    const weekdayLabels = ["一", "二", "三", "四", "五", "六", "日"];
    const publishedCountByDate = new Map<string, number>();
    for (const p of publishedPosts) {
      const dk = shanghaiDateKey(p.created_at);
      if (dk) publishedCountByDate.set(dk, (publishedCountByDate.get(dk) || 0) + 1);
    }
    const weeklyPostingDays = weekdayLabels.map((label, idx) => {
      const date = new Date(weekMondayUtcMs + idx * 86400_000).toISOString().slice(0, 10);
      const count = publishedCountByDate.get(date) || 0;
      return { label, date, posted: count > 0, count };
    });

    // Streak protection state (gracefully empty if migration hasn't run)
    const currentMonthKey = shanghaiMonthKey(new Date(nowMs));
    const protectedDates = new Set<string>();
    let protectionUsedThisMonth = false;
    let protectedDate: string | null = null;
    if (!streakProtectionsRes.error && streakProtectionsRes.data) {
      for (const row of streakProtectionsRes.data) {
        const pd = row.protected_date ? String(row.protected_date).slice(0, 10) : "";
        if (pd) protectedDates.add(pd);
        if (String(row.month_key || "") === currentMonthKey) {
          protectionUsedThisMonth = true;
          protectedDate = pd || null;
        }
      }
    }

    // Idempotently compute & sync creator incentives based on all-time per-post engagement
    const incentiveInputs = publishedPosts.map((p) => {
      const pid = String(p.id);
      const ms = mediaStats.get(pid) || { isVideo: false, imageCount: 0, hasLivePhoto: false };
      const parsedTag = p.tag_id !== null && p.tag_id !== undefined ? Number(p.tag_id) : null;
      return {
        id: pid,
        createdAt: p.created_at,
        tagId: parsedTag !== null && Number.isFinite(parsedTag) ? parsedTag : null,
        isVideo: ms.isVideo,
        imageCount: ms.imageCount,
        likes: allTimeLikesByPost.get(pid) || 0,
        saves: allTimeSavesByPost.get(pid) || 0,
        comments: allTimeCommentsByPost.get(pid) || 0,
        completions: allTimeCompletionsByPost.get(pid) || 0,
        hasLivePhoto: ms.hasLivePhoto,
        linkedAppAcquisitions: appAcquisitionsByPost.get(pid) || 0,
        isFeatured: Boolean(p.featured_at),
      };
    });
    const incentiveResult = await syncCreatorIncentives(
      admin,
      userId,
      incentiveInputs,
      activeTopicIds,
      {
        protectedDates,
        protectionUsedThisMonth,
        protectedDate,
        nowMs,
      },
    );

    // Map all posts into work items
    const mapWork = (p: (typeof allPosts)[number]) => {
      const pid = String(p.id);
      const clientId = Number(p.client_id);
      const ms = mediaStats.get(pid) || { isVideo: false, imageCount: 0, hasLivePhoto: false };
      const v = viewsByPost.get(pid) ?? Number(p.view_count || 0);
      const l = likesByPost.get(pid) || 0;
      const s = savesByPost.get(pid) || 0;
      const c = commentsByPost.get(pid) || 0;
      const comp = completionsByPost.get(pid) || 0;
      const pViews = viewsByPost.get(pid) || 0;
      const dCount = depthCountByPost.get(pid) || 0;
      const dSum = depthSumByPost.get(pid) || 0;
      const breakdown = incentiveResult.byPostId.get(pid) || {
        basePoints: 0,
        qualityBonus: 0,
        topicBonus: 0,
        specialtyBonus: 0,
        multiplier: incentiveResult.multiplier,
        totalPoints: 0,
        reason: "",
      };
      return {
        id: pid,
        clientId,
        title: String(p.title || ""),
        status: p.status,
        visibility: String(p.visibility || "public"),
        coverUrl: p.image_url || null,
        isVideo: ms.isVideo,
        imageCount: ms.imageCount,
        videoDuration: videoDurationByPost.get(pid) ?? null,
        href: `/?post=${clientId}`,
        views: Math.max(v, pViews),
        likes: l,
        saves: s,
        comments: c,
        completionRate: pViews > 0 ? Math.round((comp / pViews) * 1000) / 10 : 0,
        avgImageDepth: dCount > 0 ? Math.round((dSum / dCount) * 10) / 10 : null,
        incentivePoints: breakdown.totalPoints,
        incentiveBreakdown: breakdown,
        createdAt: p.created_at,
      };
    };

    const publishedWorks = publishedPosts.map(mapWork);
    const latestWork = publishedWorks.length > 0 ? publishedWorks[0] : null;
    const topWork = publishedWorks.length > 0
      ? [...publishedWorks].sort((a, b) => (b.views + b.likes * 3 + b.saves * 4) - (a.views + a.likes * 3 + a.saves * 4))[0]
      : null;

    // Filter & sort works
    let filteredWorks = allPosts.map(mapWork);
    if (filter === "published") filteredWorks = filteredWorks.filter((w) => w.status === "published");
    else if (filter === "draft") filteredWorks = filteredWorks.filter((w) => w.status === "draft");
    else if (filter === "pending") filteredWorks = filteredWorks.filter((w) => w.status === "pending_review");
    else if (filter === "rejected" || filter === "hidden") filteredWorks = filteredWorks.filter((w) => w.status === "hidden");
    else if (filter === "video") filteredWorks = filteredWorks.filter((w) => w.isVideo);
    else if (filter === "image") filteredWorks = filteredWorks.filter((w) => !w.isVideo);

    if (query) {
      filteredWorks = filteredWorks.filter((w) => w.title.toLowerCase().includes(query));
    }

    if (sort === "views") filteredWorks.sort((a, b) => b.views - a.views);
    else if (sort === "likes") filteredWorks.sort((a, b) => b.likes - a.likes);
    else if (sort === "saves") filteredWorks.sort((a, b) => b.saves - a.saves);
    else if (sort === "comments") filteredWorks.sort((a, b) => b.comments - a.comments);
    else if (sort === "completion") filteredWorks.sort((a, b) => b.completionRate - a.completionRate);
    else filteredWorks.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    // Fan sources
    const totalSources = [...sourceCounts.values()].reduce((a, b) => a + b, 0);
    const sources = [...sourceCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        key,
        label: SOURCE_LABELS[key] || SOURCE_LABELS.other,
        count,
        pct: totalSources > 0 ? Math.round((count / totalSources) * 100) : 0,
        deltaPct: deltaPct(count, prevSourceCounts.get(key) || 0) ?? 0,
      }));

    // Fan interests (from user_interests of recent interactors/followers)
    let interests: Array<{ name: string; count: number; pct: number }> = [];
    const audienceIds = [...interactorIds].slice(0, 300);
    if (audienceIds.length) {
      const uiRes = await admin
        .from("user_interests")
        .select("tag_id,interest_tags(name)")
        .in("user_id", audienceIds)
        .limit(2000);
      if (!uiRes.error && uiRes.data) {
        const tagCounts = new Map<string, number>();
        let tagTotal = 0;
        for (const r of uiRes.data) {
          const tag = r.interest_tags as { name?: string } | { name?: string }[] | null;
          const name = Array.isArray(tag) ? tag[0]?.name : tag?.name;
          if (!name) continue;
          tagCounts.set(name, (tagCounts.get(name) || 0) + 1);
          tagTotal += 1;
        }
        interests = [...tagCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([name, count]) => ({
            name,
            count,
            pct: tagTotal > 0 ? Math.round((count / tagTotal) * 100) : 0,
          }));
      }
    }

    const activeHours = activeHoursCounts.map((count, hour) => ({ hour, count }));

    // Rewards & series urges & apps
    const seriesList = (!seriesRes.error && seriesRes.data) ? seriesRes.data : [];
    const seriesIds = seriesList.map((s) => String(s.id));
    let totalUrges = 0;
    let periodUrges = 0;
    if (seriesIds.length) {
      const urgesRes = await admin
        .from("series_urges")
        .select("created_at")
        .in("series_id", seriesIds)
        .limit(5000);
      if (!urgesRes.error && urgesRes.data) {
        for (const r of urgesRes.data) {
          totalUrges += 1;
          if (Date.parse(String(r.created_at)) >= periodStartMs) periodUrges += 1;
        }
      }
    }

    const recordedEventKeys = new Set<string>();
    let expTotal = 0;
    if (!expRes.error && expRes.data) {
      for (const e of expRes.data as Array<{ points?: number | null; event_key?: string | null }>) {
        expTotal += Number(e.points || 0);
        if (e.event_key) recordedEventKeys.add(String(e.event_key));
      }
    }

    const claimedPerksMap = new Map<string, string>();
    if (!perkClaimsRes.error && perkClaimsRes.data) {
      for (const row of perkClaimsRes.data as Array<{
        perk_key?: string | null;
        reward_exp?: number | null;
        claimed_at?: string | null;
      }>) {
        const key = String(row.perk_key || "");
        if (!key) continue;
        claimedPerksMap.set(key, row.claimed_at ? String(row.claimed_at) : "");
        if (!recordedEventKeys.has(`perk_claim:${key}`)) {
          expTotal += Math.max(0, Number(row.reward_exp || 0));
        }
      }
    }
    const { level, levelTitle } = computeLevel(expTotal);

    const perks = CREATOR_PERKS.map((p) => {
      const claimedAt = claimedPerksMap.get(p.key) || null;
      return {
        key: p.key,
        title: p.title,
        description: p.description,
        thresholdPoints: p.thresholdPoints,
        rewardExp: p.rewardExp,
        rewardType: p.rewardType,
        unlocked: incentiveResult.totalPool >= p.thresholdPoints,
        claimed: claimedPerksMap.has(p.key),
        claimedAt,
      };
    });
    const hasClaimablePerk = perks.some((p) => p.unlocked && !p.claimed);

    // Privacy-safe same-level peer rank (never exposes user IDs or raw peer totals)
    const LEVEL_BENCHMARK_POOL: Record<number, number> = {
      1: 400,
      2: 1200,
      3: 2800,
      4: 6000,
      5: 12000,
    };
    let peerCount = 0;
    let peerPercentile = 5;
    let sampleSufficient = false;
    try {
      const [allLedgerRes, allExpRes] = await Promise.all([
        admin
          .from("creator_incentive_ledger")
          .select("creator_id,total_points")
          .eq("status", "active")
          .limit(5000),
        admin
          .from("experience_events")
          .select("user_id,points")
          .limit(10000),
      ]);
      if (!allLedgerRes.error && allLedgerRes.data) {
        const poolByCreator = new Map<string, number>();
        for (const row of allLedgerRes.data as Array<{ creator_id?: string | null; total_points?: number | null }>) {
          const cid = row.creator_id ? String(row.creator_id) : "";
          if (!cid) continue;
          poolByCreator.set(cid, (poolByCreator.get(cid) || 0) + Math.max(0, Number(row.total_points || 0)));
        }
        const expByUser = new Map<string, number>();
        if (!allExpRes.error && allExpRes.data) {
          for (const row of allExpRes.data as Array<{ user_id?: string | null; points?: number | null }>) {
            const uid = row.user_id ? String(row.user_id) : "";
            if (!uid) continue;
            expByUser.set(uid, (expByUser.get(uid) || 0) + Math.max(0, Number(row.points || 0)));
          }
        }
        const sameLevelPools: number[] = [];
        for (const [cid, pool] of poolByCreator.entries()) {
          if (cid === userId) continue;
          const peerLv = computeLevel(expByUser.get(cid) || 0).level;
          if (peerLv === level) {
            sameLevelPools.push(pool);
          }
        }
        peerCount = sameLevelPools.length;
        if (peerCount >= 3) {
          sampleSufficient = true;
          let below = 0;
          let equal = 0;
          for (const peerPool of sameLevelPools) {
            if (peerPool < incentiveResult.totalPool) below += 1;
            else if (peerPool === incentiveResult.totalPool) equal += 1;
          }
          peerPercentile = Math.max(5, Math.min(99, Math.round(((below + equal * 0.5) / peerCount) * 100)));
        }
      }
    } catch {
      // Fall back to honest baseline benchmark below.
    }
    if (!sampleSufficient) {
      const benchmark = LEVEL_BENCHMARK_POOL[level] ?? 400;
      const ratio = benchmark > 0 ? incentiveResult.totalPool / benchmark : 0;
      peerPercentile = Math.max(5, Math.min(99, Math.round(50 + (ratio - 1) * 35)));
    }
    const peerRank = {
      level,
      levelTitle,
      percentile: peerPercentile,
      peerCount,
      sampleSufficient,
      label: sampleSufficient
        ? `超过同等级 ${peerPercentile}% 的创作者`
        : `同段位参考分位 · 超过约 ${peerPercentile}%`,
    };

    const appRows = (!appsRes.error && appsRes.data) ? appsRes.data : [];
    const appCount = appRows.length;
    const appAcquisitions = appRows.reduce((sum, a) => sum + Number(a.acquisition_count || 0), 0);

    const missionPayload = (!missionsRes.error && missionsRes.data)
      ? (missionsRes.data as { weekStart?: string; missions?: unknown[] })
      : {};
    const weeklyMissions = Array.isArray(missionPayload.missions)
      ? (missionPayload.missions as Array<{ claimed?: boolean; progress?: number; target?: number }>)
      : [];
    const hasClaimableMission = weeklyMissions.some(
      (m) => !m.claimed && Number(m.progress || 0) >= Number(m.target || 1),
    );

    const searchExposure = sourceCounts.get("search") || 0;

    const incentiveLedger = publishedPosts
      .map((p) => {
        const pid = String(p.id);
        const b = incentiveResult.byPostId.get(pid);
        if (!b) return null;
        return {
          postId: pid,
          clientId: Number(p.client_id),
          title: String(p.title || ""),
          coverUrl: p.image_url || null,
          basePoints: b.basePoints,
          qualityBonus: b.qualityBonus,
          topicBonus: b.topicBonus,
          specialtyBonus: b.specialtyBonus,
          multiplier: b.multiplier,
          totalPoints: b.totalPoints,
          reason: b.reason,
          createdAt: p.created_at,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.totalPoints - a.totalPoints || Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const diagnosticTips: string[] = [];
    if (incentiveResult.periodPublishedCount < 3) {
      diagnosticTips.push(`本周再发 ${3 - incentiveResult.periodPublishedCount} 篇可解锁 ×1.2 流量激励倍率`);
    } else if (incentiveResult.periodPublishedCount < 5) {
      diagnosticTips.push(`本周再发 ${5 - incentiveResult.periodPublishedCount} 篇可解锁 ×1.5 最高流量激励倍率`);
    }
    if (periodViews > 0 && mineEngagementRate > peerEngagementAvg) {
      diagnosticTips.push("互动率超过同类创作者，整理进合集更容易持续涨粉");
    } else if (publishedCount > 0 && seriesList.length === 0) {
      diagnosticTips.push("将相关作品整理进合集，有助于提升读者连读与关注转化");
    }
    if (!(profileRow?.bio || "").trim()) {
      diagnosticTips.push("完善个人简介有助于提升主页关注转化率");
    }
    if (diagnosticTips.length === 0 && pendingCount > 0) {
      diagnosticTips.push(`你有 ${pendingCount} 篇作品正在审核中，通过后将自动计入流量激励`);
    }
    if (diagnosticTips.length === 0) {
      diagnosticTips.push("参与官方活动或推荐话题，单篇可额外获得 +40 话题激励");
    }
    const finalDiagnosticTips = diagnosticTips.slice(0, 3);

    const boostSummary = await getBoostSummaryForAnalytics(admin, userId, publishedCount);

    const redDots = {
      overview: hasClaimableMission,
      works: pendingCount > 0 || rejectedCount > 0,
      fans: periodGained > 0 && periodNetFollowers > 0,
      incentives: hasClaimablePerk || incentiveResult.streak.canProtectToday || incentiveResult.totalPool > 0,
      rewards: hasClaimablePerk || hasClaimableMission,
    };

    return {
      days,
      generatedAt: new Date().toISOString(),
      boostSummary,
      profile: {
        id: userId,
        nickname: profileRow?.nickname || "探索者",
        avatarUrl: profileRow?.avatar_url || null,
        bio: profileRow?.bio || "",
        accountStatus,
        accountStatusLabel,
        statusReason,
        certificationLabel,
        mfaEnabled,
        stage: computeCreatorStage(publishedCount, totalViews, totalFollowers),
      },
      weeklyPostingDays,
      redDots,
      diagnosticTips: finalDiagnosticTips,
      kpis: {
        periodViews,
        prevViews,
        viewsDeltaPct: deltaPct(periodViews, prevViews),
        periodLikes,
        prevLikes,
        likesDeltaPct: deltaPct(periodLikes, prevLikes),
        periodSaves,
        prevSaves,
        savesDeltaPct: deltaPct(periodSaves, prevSaves),
        periodComments,
        prevComments,
        commentsDeltaPct: deltaPct(periodComments, prevComments),
        periodNetFollowers,
        prevNetFollowers,
        followersDeltaPct: deltaPct(periodNetFollowers, prevNetFollowers),
        totalFollowers,
        totalViews,
        completionRate,
        prevCompletionRate,
        engagementRate: mineEngagementRate,
        engagementIndex: mineEngagementRate,
        searchExposure,
        avgImageDepth,
        publishedCount,
        draftCount,
        pendingCount,
        rejectedCount,
      },
      radar,
      daily: dateKeys.map((dk) => dailyMap.get(dk)!),
      latestWork,
      topWork,
      works: filteredWorks,
      incentives: {
        totalPool: incentiveResult.totalPool,
        periodPoints: incentiveResult.periodPoints,
        multiplier: incentiveResult.multiplier,
        activityMultiplier: incentiveResult.activityMultiplier,
        dailyCapUsed: incentiveResult.dailyCapUsed,
        dailyCapMax: incentiveResult.dailyCapMax,
        periodPublishedCount: incentiveResult.periodPublishedCount,
        nextTier: incentiveResult.nextTier,
        streak: incentiveResult.streak,
        specialtySummary: incentiveResult.specialtySummary,
        perks,
        peerRank,
        rules: INCENTIVE_RULES,
        ledger: incentiveLedger,
      },
      fans: {
        total: totalFollowers,
        gained: periodGained,
        unfollows: periodUnfollows,
        netGained: periodNetFollowers,
        revisits,
        sources,
        interests,
        activeHours,
      },
      rewards: {
        expTotal,
        level,
        levelTitle,
        seriesCount: seriesList.length,
        totalUrges,
        periodUrges,
        appCount,
        appAcquisitions,
        featuredCount,
        weekStart: missionPayload.weekStart || null,
        weeklyMissions,
      },
    };
  });
}
