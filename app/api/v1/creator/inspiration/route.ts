import { NextRequest } from "next/server";
import { context, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type TabKey = "events" | "topics" | "trending" | "fans";

function normalizeTab(raw: string | null): TabKey {
  if (raw === "topics" || raw === "trending" || raw === "fans") return raw;
  return "events";
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const admin = adminClient();
    const tab = normalizeTab(req.nextUrl.searchParams.get("tab"));
    const nowIso = new Date().toISOString();

    if (tab === "events") {
      const eventsRes = await admin
        .from("topic_events")
        .select("id,title,description,starts_at,ends_at,topic_id,interest_tags(id,name)")
        .lte("starts_at", nowIso)
        .gt("ends_at", nowIso)
        .order("ends_at", { ascending: true })
        .limit(20);

      if (eventsRes.error || !eventsRes.data) {
        return { tab, items: [] };
      }

      const eventIds = eventsRes.data.map((row) => String(row.id));
      const participantCounts = new Map<string, number>();
      if (eventIds.length) {
        const partRes = await admin
          .from("topic_event_participants")
          .select("event_id")
          .in("event_id", eventIds)
          .limit(5000);
        if (!partRes.error && partRes.data) {
          for (const row of partRes.data) {
            const eid = String(row.event_id);
            participantCounts.set(eid, (participantCounts.get(eid) || 0) + 1);
          }
        }
      }

      const items = eventsRes.data.map((row) => {
        const tag = row.interest_tags as { id?: number; name?: string } | { id?: number; name?: string }[] | null;
        const tagName = Array.isArray(tag) ? tag[0]?.name || null : tag?.name || null;
        const participantCount = participantCounts.get(String(row.id)) || 0;
        const title = String(row.title || tagName || "官方创作活动").trim() || "官方创作活动";
        const description = String(
          row.description || "参与官方主题活动，优质作品有机会获得流量激励与精选推荐。",
        ).trim();
        return {
          id: String(row.id),
          title,
          description,
          badge: row.topic_id ? "官方活动" : "流量激励",
          metricLabel: `${participantCount} 人参与`,
          topicId: row.topic_id ? Number(row.topic_id) : null,
          topicName: tagName,
          coverUrl: null,
          startsAt: row.starts_at || null,
          endsAt: row.ends_at || null,
          href: tagName ? `/topic/${encodeURIComponent(tagName)}` : "/?compose=1",
          participantCount,
        };
      });

      return { tab, items };
    }

    if (tab === "topics") {
      const [tagsRes, postsRes] = await Promise.all([
        admin
          .from("interest_tags")
          .select("id,name,description,is_featured")
          .eq("active", true)
          .limit(100),
        admin
          .from("posts")
          .select("tag_id,view_count")
          .eq("status", "published")
          .limit(3000),
      ]);

      if (tagsRes.error || !tagsRes.data) {
        return { tab, items: [] };
      }

      const postCountByTag = new Map<number, number>();
      const viewsByTag = new Map<number, number>();
      if (!postsRes.error && postsRes.data) {
        for (const p of postsRes.data) {
          const tid = Number(p.tag_id);
          if (!Number.isFinite(tid)) continue;
          postCountByTag.set(tid, (postCountByTag.get(tid) || 0) + 1);
          viewsByTag.set(tid, (viewsByTag.get(tid) || 0) + Number(p.view_count || 0));
        }
      }

      const items = tagsRes.data
        .map((t) => {
          const id = Number(t.id);
          const name = String(t.name || "").trim();
          const isFeatured = Boolean((t as { is_featured?: boolean }).is_featured);
          const postCount = postCountByTag.get(id) || 0;
          const totalViews = viewsByTag.get(id) || 0;
          const rawDesc = String((t as { description?: string }).description || "").trim();
          const description = rawDesc || (
            isFeatured
              ? "平台推荐话题，发布相关作品可享 +40 流量激励加成。"
              : "热门创作话题，持续吸引同好浏览与互动。"
          );
          return {
            id: String(id),
            title: `#${name}`,
            description,
            badge: isFeatured ? "流量激励" : "推荐话题",
            metricLabel: `${postCount} 篇作品 · ${totalViews} 阅读`,
            topicName: name,
            coverUrl: null,
            startsAt: null,
            endsAt: null,
            href: `/topic/${encodeURIComponent(name)}`,
            name,
            isFeatured,
            postCount,
            totalViews,
          };
        })
        .filter((item) => item.name.length > 0)
        .sort((a, b) => b.postCount - a.postCount || b.totalViews - a.totalViews || Number(b.isFeatured) - Number(a.isFeatured))
        .slice(0, 24);

      return { tab, items };
    }

    if (tab === "trending") {
      const sinceIso = new Date(Date.now() - 14 * 86400 * 1000).toISOString();
      const postsRes = await admin
        .from("posts")
        .select("id,client_id,title,image_url,view_count,tag_id,created_at,interest_tags!posts_tag_id_fkey(name)")
        .eq("status", "published")
        .gte("created_at", sinceIso)
        .order("view_count", { ascending: false })
        .limit(40);

      let posts = !postsRes.error && postsRes.data ? postsRes.data : [];
      if (posts.length < 6) {
        const fallbackRes = await admin
          .from("posts")
          .select("id,client_id,title,image_url,view_count,tag_id,created_at,interest_tags!posts_tag_id_fkey(name)")
          .eq("status", "published")
          .order("view_count", { ascending: false })
          .limit(20);
        if (!fallbackRes.error && fallbackRes.data) posts = fallbackRes.data;
      }

      const postIds = posts.map((p) => String(p.id));
      const likesMap = new Map<string, number>();
      const savesMap = new Map<string, number>();

      if (postIds.length) {
        const [likesRes, savesRes] = await Promise.all([
          admin
            .from("user_interactions")
            .select("post_id")
            .in("post_id", postIds)
            .eq("liked", true)
            .limit(3000),
          admin
            .from("bookmarks")
            .select("post_id")
            .in("post_id", postIds)
            .limit(3000),
        ]);
        if (!likesRes.error && likesRes.data) {
          for (const r of likesRes.data) {
            const pid = String(r.post_id);
            likesMap.set(pid, (likesMap.get(pid) || 0) + 1);
          }
        }
        if (!savesRes.error && savesRes.data) {
          for (const r of savesRes.data) {
            const pid = String(r.post_id);
            savesMap.set(pid, (savesMap.get(pid) || 0) + 1);
          }
        }
      }

      const items = posts
        .map((p) => {
          const pid = String(p.id);
          const clientId = Number(p.client_id);
          const views = Number(p.view_count || 0);
          const likes = likesMap.get(pid) || 0;
          const saves = savesMap.get(pid) || 0;
          const tag = p.interest_tags as { name?: string } | { name?: string }[] | null;
          const tagName = Array.isArray(tag) ? tag[0]?.name || null : tag?.name || null;
          const title = String(p.title || (tagName ? `#${tagName}` : "热门作品")).trim() || "热门作品";
          const description = tagName
            ? `相关话题 #${tagName} · 近期高互动参考`
            : "近期热度飙升的优质作品，适合拆解标题与视觉节奏。";
          return {
            id: pid,
            clientId,
            title,
            description,
            badge: "热度飙升",
            metricLabel: `${views} 阅读 · ${likes} 赞 · ${saves} 收藏`,
            topicName: tagName,
            coverUrl: p.image_url || null,
            startsAt: p.created_at || null,
            endsAt: null,
            href: `/?post=${clientId}`,
            tagName,
            views,
            likes,
            saves,
            score: views + likes * 4 + saves * 5,
            createdAt: p.created_at,
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 16);

      return { tab, items };
    }

    // tab === "fans"
    if (!user) {
      return { tab, items: [], message: "登录后可查看粉丝偏好的话题与内容形式" };
    }

    const followersRes = await admin
      .from("creator_follows")
      .select("follower_id")
      .eq("creator_id", user.id)
      .limit(500);

    const followerIds = (!followersRes.error && followersRes.data)
      ? followersRes.data.map((r) => String(r.follower_id))
      : [];

    if (!followerIds.length) {
      return { tab, items: [], message: "暂无粉丝互动数据，发布更多优质作品后会在这里呈现粉丝偏好" };
    }

    const [likesRes, savesRes] = await Promise.all([
      admin
        .from("user_interactions")
        .select("post_id")
        .in("user_id", followerIds)
        .eq("liked", true)
        .limit(2000),
      admin
        .from("bookmarks")
        .select("post_id")
        .in("user_id", followerIds)
        .limit(2000),
    ]);

    const postWeight = new Map<string, number>();
    if (!likesRes.error && likesRes.data) {
      for (const r of likesRes.data) {
        const pid = String(r.post_id);
        postWeight.set(pid, (postWeight.get(pid) || 0) + 1);
      }
    }
    if (!savesRes.error && savesRes.data) {
      for (const r of savesRes.data) {
        const pid = String(r.post_id);
        postWeight.set(pid, (postWeight.get(pid) || 0) + 2);
      }
    }

    const topPostIds = [...postWeight.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300)
      .map(([pid]) => pid);

    if (!topPostIds.length) {
      return { tab, items: [], message: "粉丝近期暂无点赞或收藏记录" };
    }

    const [postsRes, mediaRes] = await Promise.all([
      admin
        .from("posts")
        .select("id,tag_id,interest_tags!posts_tag_id_fkey(name)")
        .in("id", topPostIds)
        .eq("status", "published"),
      admin
        .from("post_media")
        .select("post_id,is_video,storage_path")
        .in("post_id", topPostIds),
    ]);

    const videoPostIds = new Set<string>();
    if (!mediaRes.error && mediaRes.data) {
      for (const m of mediaRes.data) {
        const isVid = Boolean((m as { is_video?: boolean }).is_video) ||
          /\.(mp4|webm|mov|m4v)$/i.test(String(m.storage_path || ""));
        if (isVid) videoPostIds.add(String(m.post_id));
      }
    }

    const tagScores = new Map<string, { name: string; count: number; videoCount: number; imageCount: number }>();
    let totalWeight = 0;

    if (!postsRes.error && postsRes.data) {
      for (const p of postsRes.data) {
        const pid = String(p.id);
        const w = postWeight.get(pid) || 1;
        totalWeight += w;
        const tag = p.interest_tags as { name?: string } | { name?: string }[] | null;
        const name = (Array.isArray(tag) ? tag[0]?.name : tag?.name) || "未分类";
        const cur = tagScores.get(name) || { name, count: 0, videoCount: 0, imageCount: 0 };
        cur.count += w;
        if (videoPostIds.has(pid)) cur.videoCount += w;
        else cur.imageCount += w;
        tagScores.set(name, cur);
      }
    }

    const items = [...tagScores.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 12)
      .map((item, idx) => {
        const pct = totalWeight > 0 ? Math.round((item.count / totalWeight) * 100) : 0;
        const preferredFormat = item.videoCount > item.imageCount ? "video" : "image";
        const formatLabel = preferredFormat === "video" ? "视频" : "图文";
        const isUncategorized = item.name === "未分类";
        return {
          id: `fan-topic-${encodeURIComponent(item.name)}-${idx}`,
          title: `#${item.name}`,
          description: `粉丝近期偏好${formatLabel}形式，相关互动占比 ${pct}%。`,
          badge: "粉丝爱看",
          metricLabel: `互动占比 ${pct}% · ${formatLabel}偏好`,
          topicName: isUncategorized ? null : item.name,
          coverUrl: null,
          startsAt: null,
          endsAt: null,
          href: isUncategorized ? "/?compose=1" : `/topic/${encodeURIComponent(item.name)}`,
          name: item.name,
          count: item.count,
          pct,
          preferredFormat,
        };
      });

    return {
      tab,
      items,
      message: items.length ? null : "粉丝近期暂无点赞或收藏记录",
    };
  });
}
