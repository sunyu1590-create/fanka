import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, respondCached, textField } from "@/lib/server/api";
import { loadTopicsList } from "@/lib/server/topics";
import { canonicalQueryKey } from "@/lib/server/ttl-cache";
import { getTopicIconKey, topicDescriptions, type TopicListSort } from "@/lib/topics";

const TOPICS_QUERY_KEYS = ["q", "featured", "followed", "sort"];

function appendVaryAuthCookie(headers: Headers) {
  const tokens = new Set((headers.get("Vary") || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  const out = (headers.get("Vary") || "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const name of ["Authorization", "Cookie"]) {
    if (!tokens.has(name.toLowerCase())) {
      tokens.add(name.toLowerCase());
      out.push(name);
    }
  }
  headers.set("Vary", out.join(", "));
}

export async function GET(req: NextRequest) {
  const query = (req.nextUrl.searchParams.get("q") || "").trim();
  const featured = req.nextUrl.searchParams.get("featured") === "1";
  const followedOnly = req.nextUrl.searchParams.get("followed") === "1";
  const rawSort = req.nextUrl.searchParams.get("sort");
  const sort: TopicListSort =
    rawSort === "hot" || rawSort === "followers" || rawSort === "latest" ? rawSort : "default";
  const hasAuth = Boolean(req.headers.get("authorization") || req.headers.get("cookie")?.includes("sb-"));

  if (followedOnly || hasAuth) {
    const res = await respond(async () => {
      const { db, user } = await context(req, followedOnly);
      return loadTopicsList(db, { userId: user?.id || null, query, featured, followedOnly, sort });
    });
    appendVaryAuthCookie(res.headers);
    if (res.ok) res.headers.set("Cache-Control", "private, no-store");
    return res;
  }

  const res = await respondCached(
    req,
    async () => {
      const { db } = await context(req, false);
      return loadTopicsList(db, { query, featured, sort });
    },
    { key: `topics:${canonicalQueryKey(req.nextUrl.searchParams, TOPICS_QUERY_KEYS)}`, ttlMs: 30_000, staleMs: 90_000, swr: 90 },
  );
  appendVaryAuthCookie(res.headers);
  return res;
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const body = await jsonBody(req);
    const name = textField(body.name, "话题名称", 2, 24).replace(/^#+/, "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 24 || !/^[\p{L}\p{N} _-]+$/u.test(name)) {
      throw new ApiError(400, "话题请使用 2–24 个中英文、数字、空格、下划线或短横线");
    }
    const { data, error } = await db.rpc("create_custom_topic", { p_name: name });
    dbError(error);
    const topic = Array.isArray(data) ? data[0] : data;
    const topicId = topic?.topic_id ?? topic?.id;
    const topicName = topic?.topic_name ?? topic?.name;
    if (!topicId || !topicName) throw new ApiError(400, "话题未能创建，请换一个名称");
    return {
      id: Number(topicId),
      name: topicName,
      description: topicDescriptions[topicName] || "围绕这个话题，发现新的内容与观察。",
      postCount: 0,
      participantCount: 0,
      followerCount: 0,
      following: false,
      isCustom: true,
      iconKey: getTopicIconKey(topicName),
      createdBy: user!.id,
    };
  });
}
