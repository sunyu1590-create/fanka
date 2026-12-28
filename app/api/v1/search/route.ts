import { NextRequest } from "next/server";
import { context, dbError, respond, ApiError } from "@/lib/server/api";
import { libraryFeedFields, presentFeedMany, type LibraryRow } from "@/lib/server/library";
import { recordSearch, type SearchSort, type SearchTab } from "@/lib/server/search";
import { queryUnifiedSearch } from "@/lib/server/unified-search";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";
import { guestAccessLimits } from "@/lib/server/guest-flip-quota";

type Cursor = { created_at: string; id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function decodeCursor(value: string | null): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<Cursor>;
    if (typeof parsed.created_at !== "string" || !Number.isFinite(Date.parse(parsed.created_at)) || typeof parsed.id !== "string" || !UUID.test(parsed.id)) throw new Error("cursor");
    return { created_at: new Date(parsed.created_at).toISOString(), id: parsed.id };
  } catch {
    throw new ApiError(400, "搜索游标无效");
  }
}

function encodeCursor(row: Pick<LibraryRow, "created_at" | "id">) {
  return Buffer.from(JSON.stringify({ created_at: row.created_at, id: row.id })).toString("base64url");
}

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const kindParam = params.get("kind");
  const kind = kindParam === "people" ? "people" : kindParam === "collections" ? "collections" : "content";
  let isAuthed = false;
  let isGuestCapped = false;
  const response = await respond(async () => {
    const { db, user } = await context(req, false);
    isAuthed = Boolean(user);
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "search");
    }
    const query = (params.get("q") || "").trim().replace(/[%,_()."\\*,]/g, "").slice(0, 60);

    // 统一智能搜索：Orama 多域索引 + 拼音 + 同义词 + 模糊纠错 + 下一句补全。旧版 kind 参数继续兼容原生端。
    if (params.get("mode") === "unified") {
      const tabParam = params.get("tab") || "all";
      const tab = (["all", "apps", "featured", "videos", "ai", "series", "people", "topics"].includes(tabParam) ? tabParam : "all") as SearchTab | "videos";
      const sort = (["relevance", "hot", "latest", "updated", "bookmarks", "likes"].includes(params.get("sort") || "") ? params.get("sort") : "relevance") as SearchSort;
      const scope = params.get("scope") || "all";
      const payload = await queryUnifiedSearch(db, {
        query,
        tab,
        sort,
        scope,
        page: user ? Math.max(1, Math.min(200, Number(params.get("page")) || 1)) : 1,
        limit: user ? Math.max(4, Math.min(24, Number(params.get("limit")) || 12)) : guestAccessLimits.search,
      });
      if (query) void recordSearch(query, user?.id || null, payload.counts.all).catch(() => {});
      isGuestCapped = !user && payload.counts.all > guestAccessLimits.search;
      return { ...payload, guestCapped: isGuestCapped };
    }
    const page = user ? Math.max(1, Math.min(10000, Number(params.get("page")) || 1)) : 1;
    const limit = user ? Math.max(1, Math.min(24, Number(params.get("limit")) || 12)) : guestAccessLimits.search;
    if (query.length < 1) return { kind, items: [], total: 0, has_more: false, next_cursor: null, page, limit };

    if (kind === "collections") {
      const { data, error, count } = await db
        .from("post_series")
        .select("id,title,description,cover_url,kind,channel,status,updated_at", { count: "exact" })
        .eq("review_status", "approved")
        .eq("is_public", true)
        .or(`title.ilike.%${query}%,description.ilike.%${query}%`)
        .order("updated_at", { ascending: false })
        .range((page - 1) * limit, page * limit - 1);
      dbError(error);
      return { kind, items: data || [], total: count || 0, has_more: (page * limit) < (count || 0), next_cursor: null, page, limit };
    }

    if (kind === "people") {
      const { data, error, count } = await db
        .from("profiles")
        .select("id,nickname,bio,avatar_url", { count: "exact" })
        .or(`nickname.ilike.%${query}%,bio.ilike.%${query}%`)
        .order("nickname", { ascending: true })
        .order("id", { ascending: true })
        .range((page - 1) * limit, page * limit - 1);
      dbError(error);
      const people = data || [];
      const awards = people.length ? await db.from("user_badge_awards")
        .select("user_id,profile_badge_types!inner(id,label,description,color,active)")
        .in("user_id", people.map((person) => person.id))
        .is("revoked_at", null)
        .eq("profile_badge_types.active", true) : { data: [], error: null };
      dbError(awards.error);
      const badgesByUser = new Map<string, Array<{ id: string; label: string; description: string; color: string }>>();
      for (const award of awards.data || []) {
        const badge = Array.isArray(award.profile_badge_types) ? award.profile_badge_types[0] : award.profile_badge_types;
        if (!badge?.active) continue;
        const badges = badgesByUser.get(award.user_id) || [];
        badges.push({ id: badge.id, label: badge.label, description: badge.description, color: badge.color });
        badgesByUser.set(award.user_id, badges);
      }
      return { kind, items: people.map((person) => ({ ...person, badges: badgesByUser.get(person.id) || [] })), total: count || 0, has_more: false, next_cursor: null, page, limit };
    }

    const cursor = decodeCursor(params.get("cursor"));
    const textFilter = `title.ilike.%${query}%,body.ilike.%${query}%`;
    let request = db
      .from("posts")
      .select(libraryFeedFields)
      .eq("status", "published")
      .eq("channel", "community")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);
    if (cursor) request = request.or(`and(or(${textFilter}),or(created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})))`);
    else request = request.or(textFilter);
    const { data, error } = await request;
    dbError(error);
    const fetched = (data || []) as unknown as LibraryRow[];
    const hasMore = fetched.length > limit;
    isGuestCapped = !user && hasMore;
    const rows = fetched.slice(0, limit);
    return {
      kind,
      items: await presentFeedMany(db, rows),
      total: null,
      has_more: hasMore,
      next_cursor: hasMore && rows.length ? encodeCursor(rows[rows.length - 1]) : null,
      page,
      limit,
    };
  });
  response.headers.set("Vary", response.headers.get("Vary") ? `${response.headers.get("Vary")}, Authorization` : "Authorization");
  if (response.ok) {
    response.headers.set(
      "Cache-Control",
      !isAuthed && !isGuestCapped && kind === "content"
        ? "public, max-age=0, s-maxage=20, stale-while-revalidate=60"
        : "private, no-store",
    );
  }
  return response;
}
