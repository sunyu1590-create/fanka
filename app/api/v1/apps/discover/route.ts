import { NextRequest } from "next/server";
import { context, dbError } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { getUserStaffRole } from "@/lib/server/apps/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return appsRespond(async () => {
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const p = req.nextUrl.searchParams;
    const page = Math.max(1, Number(p.get("page") || 1) || 1);
    const pageSize = Math.min(40, Math.max(1, Number(p.get("pageSize") || 20) || 20));
    const q = (p.get("q") || "").trim().slice(0, 60);
    const os = (p.get("os") || "").trim().toLowerCase();
    const channelType = (p.get("channelType") || "").trim().toLowerCase();
    const pricingMode = (p.get("pricingMode") || "").trim().toLowerCase();
    const openSource = p.get("openSource");
    const categorySlug = (p.get("category") || "").trim().toLowerCase();

    const db = appsAdminDb();
    let candidateIds: string[] | null = null;

    if (categorySlug) {
      const { data: cat } = await db.from("app_categories").select("id").eq("slug", categorySlug).maybeSingle();
      if (!cat) return { items: [], page, pageSize, total: 0 };
      const { data: maps } = await db.from("app_category_map").select("app_id").eq("category_id", cat.id);
      candidateIds = (maps || []).map((m) => m.app_id);
      if (!candidateIds.length) return { items: [], page, pageSize, total: 0 };
    }

    if (os) {
      const { data: compat } = await db.from("app_platform_compat").select("app_id").eq("os", os);
      const osIds = new Set((compat || []).map((c) => c.app_id));
      candidateIds = candidateIds ? candidateIds.filter((id) => osIds.has(id)) : [...osIds];
      if (!candidateIds.length) return { items: [], page, pageSize, total: 0 };
    }

    if (channelType) {
      const { data: chans } = await db
        .from("app_channels")
        .select("app_id")
        .eq("channel_type", channelType)
        .eq("review_status", "approved")
        .eq("availability", "active");
      const chIds = new Set((chans || []).map((c) => c.app_id));
      candidateIds = candidateIds ? candidateIds.filter((id) => chIds.has(id)) : [...chIds];
      if (!candidateIds.length) return { items: [], page, pageSize, total: 0 };
    }

    let query = db
      .from("apps")
      .select("id,slug,name,subtitle,icon_url,cover_url,is_open_source,pricing_mode,published_at,developer_id", { count: "exact" })
      .eq("status", "published")
      .is("deleted_at", null);

    if (candidateIds) query = query.in("id", candidateIds);
    if (pricingMode && ["free", "paid_once", "freemium", "external", "donation"].includes(pricingMode)) {
      query = query.eq("pricing_mode", pricingMode);
    }
    if (openSource === "true") query = query.eq("is_open_source", true);
    if (q) query = query.or(`name.ilike.%${q}%,subtitle.ilike.%${q}%,description.ilike.%${q}%`);

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = await query
      .order("published_at", { ascending: false })
      .range(from, to);
    dbError(error);

    return {
      items: data || [],
      page,
      pageSize,
      total: count || 0,
    };
  });
}
