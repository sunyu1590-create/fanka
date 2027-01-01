import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { enforceGuestRate, enforceGuestTotal } from "@/lib/server/guest-rate";

export const dynamic = "force-dynamic";

const IN_CHUNK_SIZE = 100;

type ReferencePickerItem = {
  kind: "post" | "app";
  id: string;
  client_id: number | null;
  slug: string | null;
  title: string;
  subtitle: string;
  href: string;
};

type PostPickerRow = {
  id: string;
  client_id: number | null;
  title: string | null;
  author_id: string | null;
  channel: string | null;
  created_at: string;
};

type AppPickerRow = {
  id: string;
  slug: string;
  public_revision_id: string | null;
  developer_id: string;
  featured: boolean;
  acquisition_count: number;
  created_at: string;
};

type AppRevPickerRow = { id: string; name: string | null; tagline: string | null };
type DevPickerRow = { id: string; display_name: string | null; status: string };

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

function chunkIds<T>(ids: T[], size = IN_CHUNK_SIZE): T[][] {
  if (ids.length <= size) return ids.length ? [ids] : [];
  const chunks: T[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

async function queryInChunks<T>(
  ids: string[],
  fetcher: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>,
): Promise<T[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return [];
  const results = await Promise.all(chunkIds(uniqueIds).map((chunk) => fetcher(chunk)));
  const rows: T[] = [];
  for (const res of results) {
    dbError(res.error);
    if (res.data?.length) rows.push(...res.data);
  }
  return rows;
}

export async function GET(req: NextRequest) {
  const scopeState: { value: "mine" | "all" } = { value: "all" };
  const response = await respond(async () => {
    const { user } = await context(req, false);
    const params = req.nextUrl.searchParams;
    const kind = params.get("kind") === "apps" ? "apps" : "posts";
    const rawScope = params.get("scope");
    if (kind === "posts") {
      if (rawScope === "mine") scopeState.value = "mine";
      else if (rawScope === "all") scopeState.value = "all";
      else scopeState.value = user?.id ? "mine" : "all";
    } else {
      scopeState.value = "all";
    }
    const resolvedScope = scopeState.value;

    if (kind === "posts" && resolvedScope === "mine" && !user?.id) {
      throw new ApiError(401, "请先登录后查看自己的文章");
    }
    if (!user) {
      enforceGuestTotal(req);
      enforceGuestRate(req, "search");
    }

    const q = (params.get("q") || "").trim().slice(0, 60);
    const limit = Math.max(1, Math.min(30, Math.floor(Number(params.get("limit")) || 15)));
    const admin = adminClient();

    if (kind === "posts") {
      let query = admin
        .from("posts")
        .select("id,client_id,title,author_id,channel,created_at")
        .eq("status", "published")
        .eq("visibility", "public")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit);

      if (resolvedScope === "mine") {
        query = query.eq("author_id", user!.id);
      }
      if (q) {
        query = query.ilike("title", `%${escapeLike(q)}%`);
      }

      const { data, error } = await query;
      dbError(error);
      const rows = (data || []) as PostPickerRow[];
      const authorIds = [...new Set(rows.map((r) => r.author_id).filter((id): id is string => Boolean(id)))];
      const authorById = new Map<string, string>();
      if (authorIds.length && resolvedScope === "all") {
        const profiles = await queryInChunks<{ id: string; nickname: string | null }>(authorIds, (chunk) =>
          admin.from("profiles").select("id,nickname").in("id", chunk),
        );
        for (const p of profiles) {
          if (p.nickname?.trim()) authorById.set(p.id, p.nickname.trim());
        }
      }

      const items: ReferencePickerItem[] = rows.map((row) => {
        const clientId = row.client_id != null ? Number(row.client_id) : null;
        const channelLabel = row.channel === "ai" ? "AI 空间" : "社区";
        const authorName = row.author_id ? authorById.get(row.author_id) : undefined;
        const subtitle =
          resolvedScope === "mine"
            ? channelLabel
            : authorName
              ? `${authorName} · ${channelLabel}`
              : channelLabel;
        return {
          kind: "post",
          id: String(row.id),
          client_id: clientId,
          slug: null,
          title: String(row.title || "无标题文章"),
          subtitle,
          href: `/p/${clientId != null ? clientId : row.id}`,
        };
      });
      return { items };
    }

    const { data: appRows, error: appErr } = await admin
      .from("apps")
      .select("id,slug,public_revision_id,developer_id,featured,acquisition_count,created_at")
      .eq("status", "published")
      .not("public_revision_id", "is", null)
      .is("deleted_at", null)
      .order("featured", { ascending: false })
      .order("acquisition_count", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(0, 999);
    dbError(appErr);

    const rows = (appRows || []) as AppPickerRow[];
    if (!rows.length) return { items: [] as ReferencePickerItem[] };

    const revIds = rows.map((r) => r.public_revision_id).filter((id): id is string => Boolean(id));
    const devIds = rows.map((r) => r.developer_id).filter(Boolean);

    const [revs, devs] = await Promise.all([
      queryInChunks<AppRevPickerRow>(revIds, (chunk) =>
        admin.from("app_revisions").select("id,name,tagline").in("id", chunk),
      ),
      queryInChunks<DevPickerRow>(devIds, (chunk) =>
        admin.from("developers").select("id,display_name,status").in("id", chunk).eq("status", "active"),
      ),
    ]);

    const revById = new Map(revs.map((r) => [r.id, r]));
    const devById = new Map(devs.map((d) => [d.id, d]));
    const ql = q.toLowerCase();

    const items: ReferencePickerItem[] = [];
    for (const app of rows) {
      if (!app.public_revision_id) continue;
      const dev = devById.get(app.developer_id);
      if (!dev) continue;
      const rev = revById.get(app.public_revision_id);
      if (!rev) continue;
      const name = String(rev.name || app.slug).trim();
      const tagline = String(rev.tagline || "").trim();
      if (ql) {
        const hit =
          name.toLowerCase().includes(ql) ||
          tagline.toLowerCase().includes(ql) ||
          app.slug.toLowerCase().includes(ql);
        if (!hit) continue;
      }
      items.push({
        kind: "app",
        id: String(app.id),
        client_id: null,
        slug: String(app.slug),
        title: name,
        subtitle: tagline || String(dev.display_name || "应用"),
        href: `/apps/${encodeURIComponent(app.slug)}`,
      });
      if (items.length >= limit) break;
    }

    return { items };
  });

  response.headers.set(
    "Vary",
    response.headers.get("Vary") ? `${response.headers.get("Vary")}, Authorization` : "Authorization",
  );
  if (response.ok) {
    response.headers.set(
      "Cache-Control",
      scopeState.value === "mine" ? "private, no-store" : "public, max-age=15",
    );
  }
  return response;
}
