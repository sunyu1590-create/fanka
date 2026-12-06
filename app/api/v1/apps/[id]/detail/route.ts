import { NextRequest } from "next/server";
import { ApiError, context, dbError } from "@/lib/server/api";
import { appsAdminDb, appsRespond } from "@/lib/server/apps/db";
import { requireAppsFeature } from "@/lib/server/apps/config";
import { selectDistributionChannel, type ChannelRecord } from "@/lib/server/apps/distribution";
import { ensureCanViewApp, getUserStaffRole } from "@/lib/server/apps/permissions";
import { toPublicAppDto, toPublicChannelDto, toPublicDeveloperDto } from "@/lib/server/apps/dto";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return appsRespond(async () => {
    const { id } = await ctx.params;
    const { user } = await context(req, false);
    const staffRole = user ? await getUserStaffRole(user.id) : null;
    await requireAppsFeature("browse", { allowAdminBypass: true, userRole: staffRole });

    const db = appsAdminDb();
    let app: Record<string, unknown> | null = null;
    let redirectedFrom: string | null = null;

    if (UUID_RE.test(id)) {
      const { data, error } = await db.from("apps").select("*").eq("id", id).maybeSingle();
      dbError(error);
      app = data;
    } else {
      const { data, error } = await db.from("apps").select("*").eq("slug", id).maybeSingle();
      dbError(error);
      if (data) {
        app = data;
      } else {
        const { data: redir } = await db.from("app_slug_redirects").select("app_id").eq("old_slug", id).maybeSingle();
        if (redir?.app_id) {
          const { data: target, error: tErr } = await db.from("apps").select("*").eq("id", redir.app_id).maybeSingle();
          dbError(tErr);
          app = target;
          if (target) redirectedFrom = id;
        }
      }
    }

    if (!app) throw new ApiError(404, "应用不存在");
    await ensureCanViewApp(app as { status: string; deleted_at?: string | null; owner_user_id: string; developer_id: string }, user?.id ?? null);

    const appId = String(app.id);
    const os = req.nextUrl.searchParams.get("os") || "web";
    const arch = req.nextUrl.searchParams.get("arch") || "universal";

    const [
      { data: developer },
      { data: compat },
      { data: media },
      { data: versions },
      { data: channels },
      { data: postLinks },
      { data: productLinks },
      { data: reviews },
      { data: tags },
      favRes,
      entRes,
    ] = await Promise.all([
      db.from("app_developers").select("id,kind,display_name,slug,bio,avatar_url,website_url,verification_status").eq("id", app.developer_id).maybeSingle(),
      db.from("app_platform_compat").select("os,min_version,arch,notes").eq("app_id", appId),
      db.from("app_media").select("id,kind,storage_path,external_url,mime,width,height,sort_order,status").eq("app_id", appId).eq("status", "approved").order("sort_order"),
      db.from("app_versions").select("id,version_code,version_name,changelog,status,published_at,recalled_at").eq("app_id", appId).in("status", ["published", "recalled"]).order("version_code", { ascending: false }).limit(20),
      db.from("app_channels").select("id,channel_type,os,arch,label,url,hosted_file_id,wechat_appid,wechat_path,priority,availability,review_status,fallback_channel_id").eq("app_id", appId).eq("review_status", "approved").order("priority", { ascending: false }),
      db.from("app_post_links").select("id,post_id,link_kind,sort_order").eq("app_id", appId).order("sort_order").limit(20),
      db.from("app_product_links").select("id,product_id,entitlement_scope,valid_days,is_primary").eq("app_id", appId).eq("status", "active"),
      db.from("app_reviews").select("id,user_id,rating,title,body,created_at").eq("app_id", appId).eq("status", "published").order("created_at", { ascending: false }).limit(20),
      db.from("app_tags").select("tag").eq("app_id", appId),
      user ? db.from("app_favorites").select("app_id").eq("user_id", user.id).eq("app_id", appId).maybeSingle() : Promise.resolve({ data: null }),
      user ? db.from("app_user_entitlements").select("id,status,valid_until,source").eq("user_id", user.id).eq("app_id", appId).eq("status", "active").maybeSingle() : Promise.resolve({ data: null }),
    ]);

    const recommendation = selectDistributionChannel((channels || []) as ChannelRecord[], { os, arch });
    const reviewList = reviews || [];
    const avgRating = reviewList.length
      ? Number((reviewList.reduce((s, r) => s + Number(r.rating || 0), 0) / reviewList.length).toFixed(1))
      : null;

    return {
      app: toPublicAppDto(app),
      redirectedFrom,
      developer: toPublicDeveloperDto(developer as Record<string, unknown> | null),
      compat: compat || [],
      media: media || [],
      versions: versions || [],
      channels: (channels || []).map((c) => toPublicChannelDto(c as Record<string, unknown>)),
      recommendation: {
        recommended: recommendation.recommended
          ? toPublicChannelDto(recommendation.recommended as unknown as Record<string, unknown>)
          : null,
        reason: recommendation.reason,
        alternatives: recommendation.alternatives.map((c) => toPublicChannelDto(c as unknown as Record<string, unknown>)),
      },
      postLinks: postLinks || [],
      productLinks: productLinks || [],
      tags: (tags || []).map((t) => t.tag),
      reviews: reviewList,
      reviewStats: { count: reviewList.length, average: avgRating },
      viewer: {
        isAuthenticated: Boolean(user),
        isFavorited: Boolean(favRes.data),
        hasEntitlement: Boolean(
          entRes.data && (!entRes.data.valid_until || Date.parse(entRes.data.valid_until) > Date.now()),
        ),
        entitlement: entRes.data || null,
      },
    };
  });
}
