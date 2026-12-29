import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import {
  milestoneBadgeLabel,
  pickHighestThreshold,
  FAN_MILESTONE_THRESHOLDS,
  POST_LIKE_MILESTONE_THRESHOLDS,
  POST_SAVE_MILESTONE_THRESHOLDS,
  type MilestoneMetric,
} from "@/lib/server/creator-notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parsePosterMode(raw: string | null): "fan_milestone" | "post_milestone" | null {
  if (raw === "fan_milestone" || raw === "post_milestone") return raw;
  return null;
}

function parseMetric(raw: string | null): MilestoneMetric | null {
  if (raw === "followers" || raw === "like" || raw === "save") return raw;
  return null;
}

type MilestoneRow = {
  id: string;
  creator_id: string;
  post_id: string | null;
  metric: MilestoneMetric;
  threshold: number;
  value_at_trigger: number;
  created_at: string;
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, true);
    const admin = adminClient();
    const sp = req.nextUrl.searchParams;

    const milestoneIdParam = sp.get("milestoneId")?.trim() || null;
    const postIdParam = sp.get("postId")?.trim() || null;
    const thresholdParam = Number(sp.get("threshold"));
    const explicitMode = parsePosterMode(sp.get("mode")?.trim() || null);
    const explicitMetric = parseMetric(sp.get("metric")?.trim() || null);

    const { data: viewerProfile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user!.id)
      .maybeSingle();
    const isAdmin = viewerProfile?.role === "admin";

    let milestoneRow: MilestoneRow | null = null;

    if (milestoneIdParam) {
      uuid(milestoneIdParam, "里程碑");
      const mRes = await admin
        .from("creator_milestones")
        .select("id,creator_id,post_id,metric,threshold,value_at_trigger,created_at")
        .eq("id", milestoneIdParam)
        .maybeSingle();
      if (mRes.error && !["42P01", "PGRST205"].includes(mRes.error.code || "")) {
        dbError(mRes.error);
      }
      if (!mRes.data) {
        throw new ApiError(404, "里程碑记录不存在");
      }
      const loaded = mRes.data as MilestoneRow;
      if (loaded.creator_id !== user!.id && !isAdmin) {
        throw new ApiError(403, "无权查看该里程碑海报");
      }
      milestoneRow = loaded;
    }

    const mode = explicitMode
      || (milestoneRow ? (milestoneRow.metric === "followers" ? "fan_milestone" : "post_milestone") : null);
    if (!mode) {
      throw new ApiError(400, "缺少有效的海报模式（fan_milestone 或 post_milestone）");
    }

    const baseUrl = (process.env.OFFICIAL_ORIGIN || process.env.PUBLIC_BASE_URL || "https://heika.cloud").replace(/\/$/, "");

    if (mode === "fan_milestone") {
      const targetCreatorId = milestoneRow?.creator_id || user!.id;
      if (targetCreatorId !== user!.id && !isAdmin) {
        throw new ApiError(403, "无权查看该里程碑海报");
      }

      const [authorRes, followersRes] = await Promise.all([
        admin.from("profiles").select("id,nickname,avatar_url").eq("id", targetCreatorId).maybeSingle(),
        admin.from("creator_follows").select("follower_id", { count: "exact", head: true }).eq("creator_id", targetCreatorId),
      ]);
      dbError(authorRes.error);
      dbError(followersRes.error);

      const liveCount = Math.max(0, Number(followersRes.count || 0));
      const threshold = milestoneRow?.threshold
        || (Number.isInteger(thresholdParam) && thresholdParam > 0 ? thresholdParam : null)
        || pickHighestThreshold(liveCount, FAN_MILESTONE_THRESHOLDS)
        || Math.max(1, liveCount);

      return {
        mode: "fan_milestone",
        milestoneId: milestoneRow?.id || null,
        metric: "followers" as const,
        threshold,
        liveCount,
        valueAtTrigger: milestoneRow?.value_at_trigger ?? liveCount,
        avgMultiplier: null,
        badgeLabel: milestoneBadgeLabel("followers", threshold),
        achievedAt: milestoneRow?.created_at || new Date().toISOString(),
        shareUrl: `${baseUrl}/u/${targetCreatorId}`,
        author: {
          id: targetCreatorId,
          nickname: authorRes.data?.nickname || "创作者",
          avatarUrl: authorRes.data?.avatar_url || null,
        },
        post: null,
      };
    }

    // post_milestone
    const metric: "like" | "save" =
      milestoneRow && (milestoneRow.metric === "like" || milestoneRow.metric === "save")
        ? milestoneRow.metric
        : explicitMetric === "save"
          ? "save"
          : "like";

    let postQuery = admin
      .from("posts")
      .select("id,client_id,author_id,title,image_url,created_at,status");

    if (milestoneRow?.post_id) {
      postQuery = postQuery.eq("id", milestoneRow.post_id);
    } else if (postIdParam) {
      if (UUID_RE.test(postIdParam)) {
        postQuery = postQuery.eq("id", postIdParam);
      } else {
        const numericId = Number(postIdParam);
        if (!Number.isSafeInteger(numericId) || numericId <= 0) {
          throw new ApiError(400, "作品编号无效");
        }
        postQuery = postQuery.eq("client_id", numericId);
      }
    } else {
      throw new ApiError(400, "缺少作品编号");
    }

    const postRes = await postQuery.maybeSingle();
    dbError(postRes.error);
    if (!postRes.data || !postRes.data.author_id) {
      throw new ApiError(404, "作品不存在");
    }
    const post = postRes.data as {
      id: string;
      client_id: number;
      author_id: string;
      title: string;
      image_url: string | null;
      created_at: string;
      status: string;
    };

    if (post.author_id !== user!.id && !isAdmin) {
      throw new ApiError(403, "无权查看该作品里程碑海报");
    }

    const [authorRes, liveCountRes, authorPostsRes] = await Promise.all([
      admin.from("profiles").select("id,nickname,avatar_url").eq("id", post.author_id).maybeSingle(),
      metric === "like"
        ? admin.from("user_interactions").select("post_id", { count: "exact", head: true }).eq("post_id", post.id).eq("liked", true)
        : admin.from("bookmarks").select("post_id", { count: "exact", head: true }).eq("post_id", post.id),
      admin.from("posts").select("id").eq("author_id", post.author_id).eq("status", "published").limit(500),
    ]);
    dbError(authorRes.error);
    dbError(liveCountRes.error);

    const liveCount = Math.max(0, Number(liveCountRes.count || 0));
    const authorPostIds = (authorPostsRes.data || []).map((p) => String(p.id));
    let avgMultiplier: number | null = null;
    let creatorAvg: number | null = null;

    if (authorPostIds.length > 0) {
      const totalMetricRes = metric === "like"
        ? await admin.from("user_interactions").select("post_id", { count: "exact", head: true }).in("post_id", authorPostIds).eq("liked", true)
        : await admin.from("bookmarks").select("post_id", { count: "exact", head: true }).in("post_id", authorPostIds);

      if (!totalMetricRes.error) {
        const total = Math.max(0, Number(totalMetricRes.count || 0));
        const avg = total / authorPostIds.length;
        creatorAvg = Math.round(avg * 10) / 10;
        if (avg > 0) {
          avgMultiplier = Math.round((liveCount / avg) * 10) / 10;
        }
      }
    }

    const thresholds = metric === "like" ? POST_LIKE_MILESTONE_THRESHOLDS : POST_SAVE_MILESTONE_THRESHOLDS;
    const threshold = milestoneRow?.threshold
      || (Number.isInteger(thresholdParam) && thresholdParam > 0 ? thresholdParam : null)
      || pickHighestThreshold(liveCount, thresholds)
      || Math.max(1, liveCount);

    return {
      mode: "post_milestone",
      milestoneId: milestoneRow?.id || null,
      metric,
      threshold,
      liveCount,
      valueAtTrigger: milestoneRow?.value_at_trigger ?? liveCount,
      creatorAvg,
      avgMultiplier,
      badgeLabel: milestoneBadgeLabel(metric, threshold),
      achievedAt: milestoneRow?.created_at || post.created_at || new Date().toISOString(),
      shareUrl: `${baseUrl}/?post=${post.client_id}`,
      author: {
        id: post.author_id,
        nickname: authorRes.data?.nickname || "创作者",
        avatarUrl: authorRes.data?.avatar_url || null,
      },
      post: {
        id: post.id,
        clientId: Number(post.client_id),
        title: String(post.title || ""),
        coverUrl: post.image_url || null,
      },
    };
  });
}
