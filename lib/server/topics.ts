import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError } from "./api";
import { libraryFeedFields, presentMany, type LibraryRow } from "./library";
import {
  getTopicIconKey,
  topicDescriptions,
  type RelatedTopicSummary,
  type TopicChannelFilter,
  type TopicCreatorSummary,
  type TopicDetailPayload,
  type TopicEventSummary,
  type TopicListSort,
  type TopicSort,
  type TopicSummary,
} from "../topics";

type TopicRow = {
  id: number;
  name: string;
  channel?: string | null;
  is_custom?: boolean | null;
  created_by?: string | null;
  active?: boolean;
};

type TopicCoverRow = {
  topic_id: number;
  cover_url?: string | null;
  storage_path?: string | null;
  accent?: string | null;
  template_id?: string | null;
  description?: string | null;
};

type TopicStatsRow = {
  topic_id: number;
  post_count: number | string;
  participant_count: number | string;
};

type FollowRow = { topic_id: number; user_id?: string };

const DEFAULT_TOPIC_DESC = "";

export async function canEditTopicCover(
  db: SupabaseClient,
  topic: { is_custom?: boolean | null; created_by?: string | null },
  userId: string | null | undefined,
): Promise<boolean> {
  if (!userId) return false;
  if (topic.is_custom && topic.created_by && topic.created_by === userId) return true;
  try {
    const { data } = await db.from("profiles").select("role").eq("id", userId).maybeSingle();
    const role = (data as { role?: string | null } | null)?.role;
    return role === "admin" || role === "super_admin";
  } catch {
    return false;
  }
}

export async function loadTopicsList(
  db: SupabaseClient,
  options: {
    userId?: string | null;
    query?: string;
    featured?: boolean;
    followedOnly?: boolean;
    sort?: TopicListSort;
  } = {},
): Promise<TopicSummary[]> {
  const query = (options.query || "").trim().replace(/^#+/, "").toLocaleLowerCase("zh-CN");
  const sort = options.sort || "default";

  const [topicsRes, statsRes, followRes, coversRes] = await Promise.all([
    db
      .from("interest_tags")
      .select("id,name,channel,is_custom")
      .eq("active", true)
      .is("merged_into_id", null)
      .order("sort_order")
      .order("id"),
    db.rpc("get_topic_stats"),
    db.from("topic_follows").select("topic_id,user_id").limit(5000),
    db.from("topic_covers").select("topic_id,cover_url,accent,template_id,description"),
  ]);

  dbError(topicsRes.error);
  dbError(statsRes.error);

  const coversById = new Map<number, TopicCoverRow>(
    (!coversRes.error && Array.isArray(coversRes.data) ? (coversRes.data as TopicCoverRow[]) : []).map(
      (row) => [Number(row.topic_id), row],
    ),
  );

  const statsById = new Map<number, TopicStatsRow>(
    ((statsRes.data || []) as TopicStatsRow[]).map((row) => [Number(row.topic_id), row]),
  );

  const followerCounts = new Map<number, number>();
  const myFollows = new Set<number>();
  if (!followRes.error && Array.isArray(followRes.data)) {
    for (const row of followRes.data as FollowRow[]) {
      const id = Number(row.topic_id);
      followerCounts.set(id, (followerCounts.get(id) || 0) + 1);
      if (options.userId && row.user_id === options.userId) myFollows.add(id);
    }
  } else if (options.userId) {
    // Fallback if RLS hides other users' follows: at least load current user's follow state.
    const own = await db.from("topic_follows").select("topic_id").eq("user_id", options.userId);
    if (!own.error && Array.isArray(own.data)) {
      for (const row of own.data as { topic_id: number }[]) {
        const id = Number(row.topic_id);
        myFollows.add(id);
        followerCounts.set(id, Math.max(1, followerCounts.get(id) || 0));
      }
    }
  }

  let results: TopicSummary[] = ((topicsRes.data || []) as TopicRow[])
    .filter((topic) => !query || topic.name.toLocaleLowerCase("zh-CN").includes(query))
    .map((topic) => {
      const stat = statsById.get(Number(topic.id));
      const cover = coversById.get(Number(topic.id));
      const postCount = Number(stat?.post_count || 0);
      const participantCount = Number(stat?.participant_count || 0);
      const followerCount = followerCounts.get(Number(topic.id)) || 0;
      return {
        id: Number(topic.id),
        name: topic.name,
        description: cover?.description?.trim() || topicDescriptions[topic.name] || DEFAULT_TOPIC_DESC,
        postCount,
        participantCount,
        followerCount,
        following: myFollows.has(Number(topic.id)),
        isCustom: Boolean(topic.is_custom),
        channel: topic.channel || "community",
        iconKey: getTopicIconKey(topic.name),
        coverUrl: cover?.cover_url || null,
        coverAccent: cover?.accent || null,
        coverTemplateId: cover?.template_id || null,
      };
    });

  if (options.followedOnly) {
    results = results.filter((topic) => topic.following);
  }

  if (options.featured) {
    return results
      .sort(
        (a, b) =>
          b.postCount - a.postCount ||
          (b.followerCount || 0) - (a.followerCount || 0) ||
          b.participantCount - a.participantCount ||
          a.id - b.id,
      )
      .slice(0, 8);
  }

  if (sort === "hot") {
    results.sort(
      (a, b) =>
        b.postCount - a.postCount ||
        (b.followerCount || 0) - (a.followerCount || 0) ||
        b.participantCount - a.participantCount ||
        a.id - b.id,
    );
  } else if (sort === "followers") {
    results.sort(
      (a, b) =>
        (b.followerCount || 0) - (a.followerCount || 0) ||
        b.postCount - a.postCount ||
        a.id - b.id,
    );
  } else if (sort === "latest") {
    results.sort((a, b) => b.id - a.id);
  }

  return results;
}

export async function resolveTopicRecord(db: SupabaseClient, rawKey: string): Promise<TopicRow | null> {
  const normalizedRaw = (rawKey || "").replace(/\+/g, " ");
  let decoded = normalizedRaw;
  try {
    decoded = decodeURIComponent(normalizedRaw);
  } catch {
    decoded = normalizedRaw;
  }
  const cleaned = decoded.trim().replace(/^#+/, "").replace(/\s+/g, " ");
  if (!cleaned) return null;

  if (/^\d+$/.test(cleaned)) {
    const id = Number(cleaned);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    const res = await db
      .from("interest_tags")
      .select("id,name,channel,is_custom,created_by,active")
      .eq("id", id)
      .eq("active", true)
      .maybeSingle();
    dbError(res.error);
    return (res.data as TopicRow | null) || null;
  }

  const exact = await db
    .from("interest_tags")
    .select("id,name,channel,is_custom,created_by,active")
    .ilike("name", cleaned.replace(/[\\%_]/g, "\\$&"))
    .eq("active", true)
    .is("merged_into_id", null)
    .maybeSingle();
  dbError(exact.error);
  return (exact.data as TopicRow | null) || null;
}

export async function loadTopicDetail(
  db: SupabaseClient,
  rawKey: string,
  options: {
    userId?: string | null;
    page?: number;
    limit?: number;
    sort?: TopicSort;
    channel?: TopicChannelFilter;
  } = {},
): Promise<TopicDetailPayload | null> {
  const record = await resolveTopicRecord(db, rawKey);
  if (!record) return null;

  const topicId = Number(record.id);
  const page = Math.max(1, Math.min(10000, Number(options.page) || 1));
  const limit = Math.max(1, Math.min(24, Number(options.limit) || 12));
  const sort: TopicSort =
    options.sort === "hot" || options.sort === "featured" ? options.sort : "latest";
  const channel: TopicChannelFilter =
    options.channel === "community" || options.channel === "ai" ? options.channel : "all";
  const nowIso = new Date().toISOString();

  const [statRowsRes, followCountRes, myFollowRes, linkRowsRes, eventsRes, coverRowRes, editable] = await Promise.all([
    db.rpc("get_topic_stats"),
    db.from("topic_follows").select("topic_id", { count: "exact", head: true }).eq("topic_id", topicId),
    options.userId
      ? db
          .from("topic_follows")
          .select("topic_id")
          .eq("topic_id", topicId)
          .eq("user_id", options.userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db
      .from("post_topics")
      .select(
        "post_id,posts!inner(id,created_at,status,channel,view_count,featured_at,author_id,profiles!posts_author_id_fkey(nickname,avatar_url),post_like_stats(like_count))",
      )
      .eq("topic_id", topicId)
      .eq("posts.status", "published")
      .limit(500),
    db
      .from("topic_events")
      .select("id,title,description,starts_at,ends_at")
      .eq("topic_id", topicId)
      .eq("is_active", true)
      .lte("starts_at", nowIso)
      .gt("ends_at", nowIso)
      .order("ends_at"),
    db
      .from("topic_covers")
      .select("topic_id,cover_url,storage_path,accent,template_id,description")
      .eq("topic_id", topicId)
      .maybeSingle(),
    canEditTopicCover(db, record, options.userId),
  ]);

  const coverRow = (!coverRowRes.error && coverRowRes.data ? coverRowRes.data : null) as TopicCoverRow | null;

  dbError(statRowsRes.error);
  dbError(linkRowsRes.error);

  const stat = ((statRowsRes.data || []) as TopicStatsRow[]).find(
    (item) => Number(item.topic_id) === topicId,
  );
  const followerCount =
    !followCountRes.error && typeof followCountRes.count === "number"
      ? followCountRes.count
      : myFollowRes.data
        ? 1
        : 0;

  type LinkPostMeta = {
    id: string;
    created_at: string;
    status: string;
    channel?: string | null;
    view_count?: number | null;
    featured_at?: string | null;
    author_id?: string | null;
    profiles?: { nickname?: string; avatar_url?: string | null } | { nickname?: string; avatar_url?: string | null }[] | null;
    post_like_stats?: { like_count?: number } | { like_count?: number }[] | null;
  };
  type LinkRow = { post_id: string; posts: LinkPostMeta | LinkPostMeta[] | null };

  const allLinks = ((linkRowsRes.data || []) as unknown as LinkRow[])
    .map((row) => {
      const post = Array.isArray(row.posts) ? row.posts[0] : row.posts;
      return post ? { postId: row.post_id, post } : null;
    })
    .filter((entry): entry is { postId: string; post: LinkPostMeta } => Boolean(entry));

  // Build top creators from all published posts in this topic (up to 500 sampled)
  const creatorMap = new Map<string, TopicCreatorSummary>();
  for (const { post } of allLinks) {
    if (!post.author_id) continue;
    const profile = Array.isArray(post.profiles) ? post.profiles[0] : post.profiles;
    const existing = creatorMap.get(post.author_id);
    if (existing) {
      existing.postCount += 1;
    } else {
      creatorMap.set(post.author_id, {
        id: post.author_id,
        nickname: profile?.nickname || "黑卡用户",
        avatar: profile?.avatar_url || null,
        postCount: 1,
      });
    }
  }
  const topCreators = [...creatorMap.values()]
    .sort((a, b) => b.postCount - a.postCount)
    .slice(0, 6);

  // Filter by channel & sort
  let filteredLinks =
    channel === "all"
      ? allLinks
      : allLinks.filter((entry) => (entry.post.channel || "community") === channel);

  const likeCountOf = (post: LinkPostMeta) => {
    const raw = Array.isArray(post.post_like_stats) ? post.post_like_stats[0] : post.post_like_stats;
    return Number(raw?.like_count || 0);
  };

  if (sort === "featured") {
    const featured = filteredLinks.filter((entry) => Boolean(entry.post.featured_at));
    filteredLinks = (featured.length ? featured : filteredLinks).slice().sort((a, b) => {
      const featDiff =
        Date.parse(b.post.featured_at || "0") - Date.parse(a.post.featured_at || "0");
      if (featDiff !== 0) return featDiff;
      return likeCountOf(b.post) * 5 + Number(b.post.view_count || 0) - (likeCountOf(a.post) * 5 + Number(a.post.view_count || 0));
    });
  } else if (sort === "hot") {
    filteredLinks = filteredLinks.slice().sort((a, b) => {
      const scoreB = likeCountOf(b.post) * 6 + Number(b.post.view_count || 0);
      const scoreA = likeCountOf(a.post) * 6 + Number(a.post.view_count || 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return Date.parse(b.post.created_at) - Date.parse(a.post.created_at);
    });
  } else {
    filteredLinks = filteredLinks
      .slice()
      .sort(
        (a, b) =>
          Date.parse(b.post.created_at) - Date.parse(a.post.created_at) ||
          b.postId.localeCompare(a.postId),
      );
  }

  const total = filteredLinks.length;
  const pageIds = filteredLinks.slice((page - 1) * limit, page * limit).map((item) => item.postId);

  // Co-occurring related topics + active events + hydrated posts
  const samplePostIds = allLinks.slice(0, 120).map((item) => item.postId);
  const eventRows = (!eventsRes.error && Array.isArray(eventsRes.data) ? eventsRes.data : []) as {
    id: string;
    title: string;
    description: string;
    starts_at: string;
    ends_at: string;
  }[];
  const eventIds = eventRows.map((event) => event.id);

  const [postsRes, relatedRes, participantsRes, joinedRes] = await Promise.all([
    pageIds.length
      ? db.from("posts").select(libraryFeedFields).in("id", pageIds).eq("status", "published")
      : Promise.resolve({ data: [], error: null }),
    samplePostIds.length
      ? db
          .from("post_topics")
          .select("topic_id,interest_tags(id,name,active,merged_into_id)")
          .in("post_id", samplePostIds)
          .neq("topic_id", topicId)
          .limit(600)
      : Promise.resolve({ data: [], error: null }),
    eventIds.length
      ? db.from("topic_event_participants").select("event_id,user_id").in("event_id", eventIds)
      : Promise.resolve({ data: [], error: null }),
    eventIds.length && options.userId
      ? db
          .from("topic_event_participants")
          .select("event_id")
          .in("event_id", eventIds)
          .eq("user_id", options.userId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  dbError(postsRes.error);

  let items: TopicDetailPayload["items"] = [];
  if (pageIds.length && postsRes.data) {
    const presented = await presentMany(db, postsRes.data as unknown as LibraryRow[]);
    const byId = new Map(presented.map((post) => [post.cloudId, post]));
    items = pageIds.flatMap((id) =>
      byId.has(id) ? [byId.get(id)! as unknown as TopicDetailPayload["items"][number]] : [],
    );
  }

  const relatedMap = new Map<number, RelatedTopicSummary>();
  if (!relatedRes.error && Array.isArray(relatedRes.data)) {
    for (const row of relatedRes.data as {
      topic_id: number;
      interest_tags:
        | { id: number; name: string; active?: boolean; merged_into_id?: number | null }
        | { id: number; name: string; active?: boolean; merged_into_id?: number | null }[]
        | null;
    }[]) {
      const tag = Array.isArray(row.interest_tags) ? row.interest_tags[0] : row.interest_tags;
      if (!tag || tag.active === false || tag.merged_into_id) continue;
      const existing = relatedMap.get(Number(tag.id));
      if (existing) {
        existing.postCount += 1;
      } else {
        relatedMap.set(Number(tag.id), {
          id: Number(tag.id),
          name: tag.name,
          postCount: 1,
          iconKey: getTopicIconKey(tag.name),
        });
      }
    }
  }
  const relatedTopics = [...relatedMap.values()]
    .sort((a, b) => b.postCount - a.postCount || a.id - b.id)
    .slice(0, 8);

  const participantsByEvent = new Map<string, number>();
  if (!participantsRes.error && Array.isArray(participantsRes.data)) {
    for (const row of participantsRes.data as { event_id: string }[]) {
      participantsByEvent.set(row.event_id, (participantsByEvent.get(row.event_id) || 0) + 1);
    }
  }
  const joinedSet = new Set<string>(
    (!joinedRes.error && Array.isArray(joinedRes.data) ? joinedRes.data : []).map(
      (row: { event_id: string }) => row.event_id,
    ),
  );

  const postCount = Number(stat?.post_count ?? allLinks.length);
  const participantCount = Number(stat?.participant_count ?? creatorMap.size);

  const activeEvents: TopicEventSummary[] = eventRows.map((event) => ({
    id: event.id,
    title: event.title,
    description: event.description,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    postCount,
    participantCount: participantsByEvent.get(event.id) || 0,
    joined: joinedSet.has(event.id),
  }));

  return {
    topic: {
      id: topicId,
      name: record.name,
      description: coverRow?.description?.trim() || topicDescriptions[record.name] || DEFAULT_TOPIC_DESC,
      postCount,
      participantCount,
      followerCount,
      following: Boolean(myFollowRes.data),
      isCustom: Boolean(record.is_custom),
      iconKey: getTopicIconKey(record.name),
      coverUrl: coverRow?.cover_url || null,
      coverAccent: coverRow?.accent || null,
      coverTemplateId: coverRow?.template_id || null,
      canEditCover: editable,
    },
    items,
    total,
    page,
    limit,
    sort,
    channel,
    activeEvents,
    topCreators,
    relatedTopics,
  };
}
