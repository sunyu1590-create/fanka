import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, textField } from "@/lib/server/api";
import { appsAdminDb, appsRespond as respond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";
import { validateExternalChannelUrl } from "@/lib/server/apps/security";
import { recordAppAudit } from "@/lib/server/apps/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function slugify(input: string) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const params = req.nextUrl.searchParams;
    const page = Math.max(1, Number(params.get("page") || 1) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(params.get("pageSize") || 20) || 20));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const q = (params.get("q") || "").trim().slice(0, 60);

    const db = appsAdminDb();
    let query = db
      .from("apps")
      .select("id,slug,name,subtitle,icon_url,cover_url,is_open_source,pricing_mode,published_at,developer_id", { count: "exact" })
      .eq("status", "published")
      .is("deleted_at", null)
      .order("published_at", { ascending: false })
      .range(from, to);

    if (q) {
      query = query.or(`name.ilike.%${q}%,subtitle.ilike.%${q}%`);
    }

    const { data, count, error } = await query;
    dbError(error);

    return {
      items: data || [],
      page,
      pageSize,
      total: count || 0,
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const staffRole = await getUserStaffRole(user!.id);
    await requireAppsFeature("developer", { allowAdminBypass: true, userRole: staffRole });

    const body = await jsonBody(req);
    const name = textField(body.name, "应用名称", 1, 80);
    const rawSlug = typeof body.slug === "string" && body.slug.trim() ? body.slug : name;
    const slug = slugify(rawSlug) || `app-${crypto.randomUUID().slice(0, 8)}`;
    const subtitle = typeof body.subtitle === "string" ? body.subtitle.trim().slice(0, 160) || null : null;
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 20000) || null : null;
    const isOpenSource = Boolean(body.isOpenSource);
    const repoUrl = body.repoUrl ? validateExternalChannelUrl(body.repoUrl, "github_repo") : null;
    const pricingMode =
      typeof body.pricingMode === "string" && ["free", "paid_once", "freemium", "external", "donation"].includes(body.pricingMode)
        ? body.pricingMode
        : "free";

    const db = appsAdminDb();
    let { data: dev } = await db
      .from("app_developers")
      .select("id")
      .eq("user_id", user!.id)
      .maybeSingle();

    if (!dev) {
      const devSlug = `dev-${user!.id.slice(0, 8)}`;
      const { data: createdDev, error: devErr } = await db
        .from("app_developers")
        .insert({
          user_id: user!.id,
          kind: "individual",
          display_name: typeof body.developerName === "string" && body.developerName.trim() ? body.developerName.trim().slice(0, 80) : "独立开发者",
          slug: devSlug,
        })
        .select("id")
        .single();
      dbError(devErr);
      dev = createdDev;

      if (dev) {
        await db.from("app_developer_members").upsert(
          { developer_id: dev.id, user_id: user!.id, role: "owner", status: "active" },
          { onConflict: "developer_id,user_id" },
        );
      }
    }

    if (!dev) throw new ApiError(500, "无法初始化开发者档案");

    const { data: app, error } = await db
      .from("apps")
      .insert({
        developer_id: dev.id,
        owner_user_id: user!.id,
        slug,
        name,
        subtitle,
        description,
        is_open_source: isOpenSource,
        repo_url: repoUrl,
        pricing_mode: pricingMode,
        status: "draft",
        review_status: "none",
      })
      .select("id,slug,name,subtitle,status,review_status,pricing_mode,created_at")
      .single();
    dbError(error);

    await recordAppAudit({
      actorId: user!.id,
      action: "app.draft.create",
      targetType: "app",
      targetId: app?.id,
      afterState: app as Record<string, unknown>,
    });

    return { app };
  });
}
