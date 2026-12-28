import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";

export const dynamic = "force-dynamic";

type AppRow = {
  id: string;
  slug: string;
  status: string;
  owner_user_id: string;
  public_revision_id: string | null;
  deleted_at: string | null;
};

type RevMeta = {
  id?: string;
  app_id?: string;
  name?: string | null;
  tagline?: string | null;
  icon_url?: string | null;
  revision_number?: number | null;
};

type LinkedAppItem = {
  appId: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  status: string;
  sortOrder: number;
};

type CandidateAppItem = {
  appId: string;
  slug: string;
  name: string;
  tagline: string;
  iconUrl: string | null;
  isMine: boolean;
  status: string;
};

async function requirePostOwnerOrAdmin(admin: ReturnType<typeof adminClient>, postId: string, userId: string) {
  const [postRes, profileRes] = await Promise.all([
    admin.from("posts").select("id,author_id,status").eq("id", postId).maybeSingle(),
    admin.from("profiles").select("role").eq("id", userId).maybeSingle(),
  ]);
  dbError(postRes.error);
  dbError(profileRes.error);
  if (!postRes.data) throw new ApiError(404, "作品不存在");
  const isAdmin = profileRes.data?.role === "admin";
  if (postRes.data.author_id !== userId && !isAdmin) {
    throw new ApiError(403, "仅作者或管理员可管理该作品的关联应用");
  }
  return { post: postRes.data as { id: string; author_id: string; status: string }, isAdmin };
}

async function loadRevisionMeta(admin: ReturnType<typeof adminClient>, apps: AppRow[]) {
  const publicRevIds = [...new Set(apps.map((a) => a.public_revision_id).filter((id): id is string => Boolean(id)))];
  const fallbackAppIds = apps.filter((a) => !a.public_revision_id).map((a) => a.id);

  const [pubRes, fallbackRes] = await Promise.all([
    publicRevIds.length
      ? admin.from("app_revisions").select("id,app_id,name,tagline,icon_url").in("id", publicRevIds)
      : Promise.resolve({ data: [] as RevMeta[], error: null }),
    fallbackAppIds.length
      ? admin
          .from("app_revisions")
          .select("id,app_id,name,tagline,icon_url,revision_number")
          .in("app_id", fallbackAppIds)
          .order("revision_number", { ascending: false })
      : Promise.resolve({ data: [] as RevMeta[], error: null }),
  ]);
  dbError(pubRes.error);
  dbError(fallbackRes.error);

  const byAppId = new Map<string, RevMeta>();
  const pubById = new Map(((pubRes.data || []) as RevMeta[]).map((r) => [String(r.id), r]));
  for (const app of apps) {
    if (app.public_revision_id && pubById.has(app.public_revision_id)) {
      byAppId.set(app.id, pubById.get(app.public_revision_id)!);
    }
  }
  for (const rev of (fallbackRes.data || []) as RevMeta[]) {
    const appId = String(rev.app_id || "");
    if (appId && !byAppId.has(appId)) byAppId.set(appId, rev);
  }
  return byAppId;
}

async function fetchLinkedApps(admin: ReturnType<typeof adminClient>, postId: string): Promise<LinkedAppItem[]> {
  const { data: links, error: linksErr } = await admin
    .from("post_app_links")
    .select("app_id,sort_order")
    .eq("post_id", postId)
    .order("sort_order", { ascending: true });
  dbError(linksErr);
  if (!links?.length) return [];

  const appIds = links.map((l) => String(l.app_id));
  const { data: appsData, error: appsErr } = await admin
    .from("apps")
    .select("id,slug,status,owner_user_id,public_revision_id,deleted_at")
    .in("id", appIds)
    .is("deleted_at", null);
  dbError(appsErr);
  const appRows = (appsData || []) as AppRow[];
  const appById = new Map(appRows.map((a) => [a.id, a]));
  const revByAppId = await loadRevisionMeta(admin, appRows);

  return links.flatMap((l) => {
    const app = appById.get(String(l.app_id));
    if (!app) return [];
    const rev = revByAppId.get(app.id);
    return [{
      appId: app.id,
      slug: app.slug,
      name: rev?.name || app.slug,
      tagline: rev?.tagline || "",
      iconUrl: rev?.icon_url ?? null,
      status: app.status,
      sortOrder: Number(l.sort_order ?? 0),
    }];
  });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await context(req);
    const postId = uuid((await params).id, "作品");
    const admin = adminClient();
    const { post } = await requirePostOwnerOrAdmin(admin, postId, user!.id);

    const rawQ = (req.nextUrl.searchParams.get("q") || "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 60);
    const safeQ = rawQ.replace(/[%,_()."\\*;:\u0000-\u001f\u007f]/g, "").trim();
    const likeQ = rawQ.replace(/[\\%_]/g, "\\$&").trim();
    const lowerQ = rawQ.toLowerCase();

    const [linked, mineRes, pubRes, matchedRevsRes] = await Promise.all([
      fetchLinkedApps(admin, postId),
      admin
        .from("apps")
        .select("id,slug,status,owner_user_id,public_revision_id,deleted_at")
        .eq("owner_user_id", post.author_id)
        .in("status", ["published", "pending_review"])
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(24),
      likeQ
        ? admin
            .from("apps")
            .select("id,slug,status,owner_user_id,public_revision_id,deleted_at")
            .eq("status", "published")
            .is("deleted_at", null)
            .ilike("slug", `%${likeQ}%`)
            .order("acquisition_count", { ascending: false })
            .limit(24)
        : admin
            .from("apps")
            .select("id,slug,status,owner_user_id,public_revision_id,deleted_at")
            .eq("status", "published")
            .is("deleted_at", null)
            .order("acquisition_count", { ascending: false })
            .limit(36),
      safeQ
        ? admin
            .from("app_revisions")
            .select("app_id")
            .or(`name.ilike.%${safeQ}%,tagline.ilike.%${safeQ}%`)
            .limit(40)
        : Promise.resolve({ data: [] as { app_id: string }[], error: null }),
    ]);
    dbError(mineRes.error);
    dbError(pubRes.error);
    dbError(matchedRevsRes.error);

    let extraPubApps: AppRow[] = [];
    const matchedAppIds = [...new Set(((matchedRevsRes.data || []) as { app_id: string }[]).map((r) => String(r.app_id)).filter(Boolean))];
    if (safeQ && matchedAppIds.length) {
      const { data: revApps, error: revAppsErr } = await admin
        .from("apps")
        .select("id,slug,status,owner_user_id,public_revision_id,deleted_at")
        .in("id", matchedAppIds)
        .eq("status", "published")
        .is("deleted_at", null)
        .limit(36);
      dbError(revAppsErr);
      extraPubApps = (revApps || []) as AppRow[];
    }

    const mineRows = (mineRes.data || []) as AppRow[];
    const pubRows = [...((pubRes.data || []) as AppRow[]), ...extraPubApps];
    const allById = new Map<string, AppRow>();
    for (const row of [...mineRows, ...pubRows]) {
      if (!allById.has(row.id)) allById.set(row.id, row);
    }
    const allRows = [...allById.values()];
    const revByAppId = await loadRevisionMeta(admin, allRows);

    const matchesQuery = (app: AppRow) => {
      if (!lowerQ) return true;
      const rev = revByAppId.get(app.id);
      return (
        app.slug.toLowerCase().includes(lowerQ) ||
        String(rev?.name || "").toLowerCase().includes(lowerQ) ||
        String(rev?.tagline || "").toLowerCase().includes(lowerQ)
      );
    };

    const mineCandidates: CandidateAppItem[] = mineRows
      .filter(matchesQuery)
      .sort((a, b) => (a.status === "published" ? 0 : 1) - (b.status === "published" ? 0 : 1))
      .map((app) => {
        const rev = revByAppId.get(app.id);
        return {
          appId: app.id,
          slug: app.slug,
          name: rev?.name || app.slug,
          tagline: rev?.tagline || "",
          iconUrl: rev?.icon_url ?? null,
          isMine: true,
          status: app.status,
        };
      });

    const seen = new Set(mineCandidates.map((c) => c.appId));
    const otherCandidates: CandidateAppItem[] = pubRows
      .filter((app) => !seen.has(app.id) && matchesQuery(app))
      .map((app) => {
        seen.add(app.id);
        const rev = revByAppId.get(app.id);
        return {
          appId: app.id,
          slug: app.slug,
          name: rev?.name || app.slug,
          tagline: rev?.tagline || "",
          iconUrl: rev?.icon_url ?? null,
          isMine: app.owner_user_id === post.author_id,
          status: app.status,
        };
      });

    const candidates = [...mineCandidates, ...otherCandidates].slice(0, 24);
    return { linked, candidates };
  });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { user } = await context(req);
    const postId = uuid((await params).id, "作品");
    const admin = adminClient();
    const { post } = await requirePostOwnerOrAdmin(admin, postId, user!.id);

    const body = await jsonBody(req);
    if (!Array.isArray(body.appIds)) {
      throw new ApiError(400, "appIds 必须为应用 ID 数组");
    }
    const appIds: string[] = [];
    const seen = new Set<string>();
    for (const raw of body.appIds) {
      const id = uuid(raw, "应用 ID");
      if (!seen.has(id)) {
        seen.add(id);
        appIds.push(id);
      }
    }
    if (appIds.length > 5) {
      throw new ApiError(400, "每篇作品最多关联 5 个应用");
    }

    if (appIds.length > 0) {
      const { data: appsData, error: appsErr } = await admin
        .from("apps")
        .select("id,status,owner_user_id,deleted_at")
        .in("id", appIds)
        .is("deleted_at", null);
      dbError(appsErr);
      const found = (appsData || []) as { id: string; status: string; owner_user_id: string }[];
      if (found.length !== appIds.length) {
        throw new ApiError(400, "部分关联应用不存在或已删除");
      }
      for (const app of found) {
        const isAuthorOrCallerApp = app.owner_user_id === post.author_id || app.owner_user_id === user!.id;
        const allowed =
          app.status === "published" ||
          (app.status === "pending_review" && isAuthorOrCallerApp);
        if (!allowed) {
          throw new ApiError(400, "仅支持关联已上架应用，或作者本人审核中的应用");
        }
      }
    }

    const { error: delErr } = await admin.from("post_app_links").delete().eq("post_id", postId);
    dbError(delErr);

    if (appIds.length > 0) {
      const rows = appIds.map((app_id, sort_order) => ({ post_id: postId, app_id, sort_order }));
      const { error: insErr } = await admin.from("post_app_links").insert(rows);
      dbError(insErr);
    }

    const linked = await fetchLinkedApps(admin, postId);
    return { linked };
  });
}
