import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError, dbError } from "@/lib/server/api";
import {
  MAX_COMMENT_REFERENCES,
  extractCommentReferences,
  formatAppReferenceToken,
  formatPostReferenceToken,
  replaceCommentReferenceTokens,
} from "@/lib/comment-tokens";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_ID_RE = /^[1-9]\d{0,18}$/;

type PostRefRow = {
  id: string;
  client_id: number | null;
  title: string | null;
  status: string;
  visibility: string | null;
};

type AppRefRow = {
  id: string;
  slug: string;
  status: string;
  public_revision_id: string | null;
  developer_id: string;
  deleted_at: string | null;
};

type RevisionNameRow = { id: string; name: string | null };
type DeveloperStatusRow = { id: string; status: string };

async function resolvePublishedPosts(
  admin: SupabaseClient,
  keys: string[],
): Promise<Map<string, PostRefRow>> {
  const map = new Map<string, PostRefRow>();
  if (!keys.length) return map;

  const numericIds: number[] = [];
  const uuidIds: string[] = [];
  for (const key of new Set(keys)) {
    if (NUMERIC_ID_RE.test(key)) {
      const n = Number(key);
      if (Number.isSafeInteger(n) && n > 0) numericIds.push(n);
    } else if (UUID_RE.test(key)) {
      uuidIds.push(key);
    }
  }

  const queries = [];
  if (numericIds.length) {
    queries.push(
      admin
        .from("posts")
        .select("id,client_id,title,status,visibility")
        .in("client_id", numericIds)
        .eq("status", "published")
        .eq("visibility", "public"),
    );
  }
  if (uuidIds.length) {
    queries.push(
      admin
        .from("posts")
        .select("id,client_id,title,status,visibility")
        .in("id", uuidIds)
        .eq("status", "published")
        .eq("visibility", "public"),
    );
  }

  const results = await Promise.all(queries);
  for (const res of results) {
    dbError(res.error);
    for (const row of (res.data || []) as PostRefRow[]) {
      if (row.status !== "published") continue;
      if (row.visibility && row.visibility !== "public") continue;
      map.set(String(row.id).toLowerCase(), row);
      if (row.client_id != null) {
        map.set(String(row.client_id), row);
      }
    }
  }
  return map;
}

async function resolvePublishedApps(
  admin: SupabaseClient,
  slugs: string[],
): Promise<Map<string, { slug: string; name: string }>> {
  const resolved = new Map<string, { slug: string; name: string }>();
  const uniqueSlugs = [...new Set(slugs.filter(Boolean))];
  if (!uniqueSlugs.length) return resolved;

  const directRes = await admin
    .from("apps")
    .select("id,slug,status,public_revision_id,developer_id,deleted_at")
    .in("slug", uniqueSlugs)
    .eq("status", "published")
    .not("public_revision_id", "is", null)
    .is("deleted_at", null);
  dbError(directRes.error);

  const appsByKey = new Map<string, AppRefRow>();
  for (const row of (directRes.data || []) as AppRefRow[]) {
    appsByKey.set(row.slug, row);
  }

  const missingSlugs = uniqueSlugs.filter((slug) => !appsByKey.has(slug));
  if (missingSlugs.length) {
    const redirRes = await admin
      .from("app_slug_redirects")
      .select("old_slug,app_id")
      .in("old_slug", missingSlugs);
    dbError(redirRes.error);
    const redirects = (redirRes.data || []) as { old_slug: string; app_id: string }[];
    const redirIds = [...new Set(redirects.map((r) => r.app_id).filter(Boolean))];
    if (redirIds.length) {
      const targetRes = await admin
        .from("apps")
        .select("id,slug,status,public_revision_id,developer_id,deleted_at")
        .in("id", redirIds)
        .eq("status", "published")
        .not("public_revision_id", "is", null)
        .is("deleted_at", null);
      dbError(targetRes.error);
      const targetById = new Map(((targetRes.data || []) as AppRefRow[]).map((r) => [r.id, r]));
      for (const redir of redirects) {
        const target = targetById.get(redir.app_id);
        if (target) appsByKey.set(redir.old_slug, target);
      }
    }
  }

  const matchedApps = [...new Map([...appsByKey.values()].map((a) => [a.id, a])).values()];
  if (!matchedApps.length) return resolved;

  const revIds = [...new Set(matchedApps.map((a) => a.public_revision_id).filter((id): id is string => Boolean(id)))];
  const devIds = [...new Set(matchedApps.map((a) => a.developer_id).filter(Boolean))];

  const [revRes, devRes] = await Promise.all([
    revIds.length
      ? admin.from("app_revisions").select("id,name").in("id", revIds)
      : Promise.resolve({ data: [] as RevisionNameRow[], error: null }),
    devIds.length
      ? admin.from("developers").select("id,status").in("id", devIds).eq("status", "active")
      : Promise.resolve({ data: [] as DeveloperStatusRow[], error: null }),
  ]);
  dbError(revRes.error);
  dbError(devRes.error);

  const nameByRev = new Map(((revRes.data || []) as RevisionNameRow[]).map((r) => [r.id, String(r.name || "").trim()]));
  const activeDevIds = new Set(((devRes.data || []) as DeveloperStatusRow[]).map((d) => d.id));

  for (const [requestedSlug, app] of appsByKey.entries()) {
    if (!app.public_revision_id || !activeDevIds.has(app.developer_id)) continue;
    const revName = nameByRev.get(app.public_revision_id) || app.slug;
    resolved.set(requestedSlug, { slug: app.slug, name: revName });
  }
  return resolved;
}

export async function sanitizeAndCanonicalizeCommentReferences(
  admin: SupabaseClient,
  commentText: string,
): Promise<string> {
  const refs = extractCommentReferences(commentText);
  if (refs.length === 0) return commentText;
  if (refs.length > MAX_COMMENT_REFERENCES) {
    throw new ApiError(400, `单条评论最多插入 ${MAX_COMMENT_REFERENCES} 个文章或应用引用`);
  }

  const postKeys = refs.filter((r) => r.kind === "post").map((r) => r.key);
  const appSlugs = refs.filter((r) => r.kind === "app").map((r) => r.key);

  const [postMap, appMap] = await Promise.all([
    resolvePublishedPosts(admin, postKeys),
    resolvePublishedApps(admin, appSlugs),
  ]);

  const rewritten = replaceCommentReferenceTokens(commentText, (ref) => {
    if (ref.kind === "post") {
      const lookupKey = NUMERIC_ID_RE.test(ref.key) ? ref.key : ref.key.toLowerCase();
      const post = postMap.get(lookupKey);
      if (!post) throw new ApiError(400, "引用的文章不存在或未公开");
      const canonicalId = post.client_id != null ? String(post.client_id) : post.id;
      return formatPostReferenceToken(canonicalId, post.title || "文章");
    }
    const app = appMap.get(ref.key);
    if (!app) throw new ApiError(400, "引用的应用不存在或已下架");
    return formatAppReferenceToken(app.slug, app.name);
  });

  if (rewritten.length > 1000) {
    throw new ApiError(400, "评论长度须为 1-1000");
  }
  return rewritten;
}
