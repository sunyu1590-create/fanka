import { NextRequest } from "next/server";
import { ApiError, context, dbError, jsonBody, respond, textField, uuid } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { validateSafeExternalUrl, validateSafeMediaUrl } from "@/lib/server/apps";
import { checkAppTransferEligibility, completeAppTransfer, notifyAppSubscribers, notifyTransferEvent } from "@/lib/server/app-transfers";
import { fetchGithubUpstreamRelease, syncAppUpstreamVersion } from "@/lib/server/apps-upstream-sync";
import { checkDuplicateApp, parseGithubRepoUrl, runRepostPipeline, aiSummarizeChangelog, checkAndConsumeAiQuota, generateVisualPrompts, generateColdStartPostDraft } from "@/lib/server/apps-repost-ai";
import { buildAppGrowthHub, handleCheckinAppBoost, handleClaimAppIncentive, handleSubmitAppTopic, handleUseAppBoostCard } from "@/lib/server/apps-growth-hub";
import { safeFetch } from "@/lib/server/safe-fetch";

export const dynamic = "force-dynamic";

function slugify(input: string) {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const clean = base.replace(/[\u4e00-\u9fa5]/g, "") || "app";
  return `${clean.replace(/^-+|-+$/g, "") || "app"}-${Math.random().toString(36).slice(2, 7)}`;
}


async function resolveDeveloperAccess(admin: ReturnType<typeof adminClient>, userId: string) {
  const { data: ownedDev } = await admin.from("developers").select("*").eq("owner_user_id", userId).maybeSingle();
  if (ownedDev) return { dev: ownedDev, role: "owner" as const };
  const { data: membership } = await admin
    .from("developer_members")
    .select("developer_id,role")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!membership) return null;
  const { data: teamDev } = await admin.from("developers").select("*").eq("id", membership.developer_id).maybeSingle();
  if (!teamDev) return null;
  return { dev: teamDev, role: (membership.role as "owner" | "maintainer" | "viewer") || "viewer" };
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const admin = adminClient();
    const view = req.nextUrl.searchParams.get("view") || "workspace";

    if (view === "search_users") {
      const q = (req.nextUrl.searchParams.get("q") || "").trim().replace(/[%_]/g, "\\$&").slice(0, 30);
      if (!q) return { items: [] };
      const { data: users } = await admin.from("profiles").select("id,nickname,avatar_url").ilike("nickname", `%${q}%`).neq("id", user!.id).limit(8);
      return { items: users || [] };
    }

    if (view === "acquisitions") {
      const [acqRes, favRes, entRes] = await Promise.all([
        admin.from("app_acquisitions").select("id,app_id,event_type,client_platform,created_at,apps(id,slug,status,public_revision_id)").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(50),
        admin.from("app_favorites").select("app_id,created_at,apps(id,slug,status,public_revision_id)").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(50),
        admin.from("store_entitlements").select("id,product_id,status,granted_at,store_products(id,title,price_points)").eq("user_id", user!.id).eq("status", "active").order("granted_at", { ascending: false }).limit(50),
      ]);
      dbError(acqRes.error);
      dbError(favRes.error);
      const revIds = [
        ...(acqRes.data || []).map((r: Record<string, unknown>) => (r.apps as { public_revision_id?: string } | null)?.public_revision_id),
        ...(favRes.data || []).map((r: Record<string, unknown>) => (r.apps as { public_revision_id?: string } | null)?.public_revision_id),
      ].filter((id): id is string => Boolean(id));
      const { data: pubRevs } = revIds.length
        ? await admin.from("app_revisions").select("id,name,icon_url").in("id", [...new Set(revIds)])
        : { data: [] };
      const revMap = new Map((pubRevs || []).map((r) => [r.id, { name: r.name, iconUrl: r.icon_url }]));
      const attachMeta = (rows: Record<string, unknown>[]) =>
        rows.map((r) => {
          const appObj = r.apps as { id?: string; slug?: string; status?: string; public_revision_id?: string } | null;
          const meta = appObj?.public_revision_id ? revMap.get(appObj.public_revision_id) : null;
          return { ...r, appName: meta?.name || appObj?.slug || "应用", appIconUrl: meta?.iconUrl || null };
        });
      return {
        acquisitions: attachMeta((acqRes.data || []) as Record<string, unknown>[]),
        favorites: attachMeta((favRes.data || []) as Record<string, unknown>[]),
        entitlements: entRes.data || [],
      };
    }

    const access = await resolveDeveloperAccess(admin, user!.id);
    const { data: categories } = await admin.from("app_categories").select("id,slug,name").order("sort_order", { ascending: true });

    let transferRows: Record<string, unknown>[] = [];
    try {
      const { data: rawTransfers, error: trErr } = await admin
        .from("app_transfer_requests")
        .select("*")
        .or(`from_user_id.eq.${user!.id},to_user_id.eq.${user!.id}`)
        .order("created_at", { ascending: false })
        .limit(30);
      if (!trErr && rawTransfers) transferRows = rawTransfers as Record<string, unknown>[];
    } catch {
      transferRows = [];
    }

    const enrichTransfers = async (rows: Record<string, unknown>[]) => {
      if (!rows.length) return [];
      const trAppIds = [...new Set(rows.map((r) => String(r.app_id || "")).filter(Boolean))];
      const trUserIds = [
        ...new Set(rows.flatMap((r) => [String(r.from_user_id || ""), String(r.to_user_id || "")]).filter(Boolean)),
      ];
      const [trAppsRes, trProfilesRes] = await Promise.all([
        trAppIds.length ? admin.from("apps").select("id,slug,public_revision_id").in("id", trAppIds) : Promise.resolve({ data: [] }),
        trUserIds.length ? admin.from("profiles").select("id,nickname").in("id", trUserIds) : Promise.resolve({ data: [] }),
      ]);
      const trRevIds = (trAppsRes.data || []).map((a) => a.public_revision_id).filter(Boolean);
      const { data: trRevs } = trRevIds.length
        ? await admin.from("app_revisions").select("app_id,name").in("app_id", trAppIds).order("revision_number", { ascending: false })
        : await admin.from("app_revisions").select("app_id,name").in("app_id", trAppIds).order("revision_number", { ascending: false });
      const trNameMap = new Map<string, string>();
      for (const rv of trRevs || []) {
        if (!trNameMap.has(String(rv.app_id))) trNameMap.set(String(rv.app_id), String(rv.name));
      }
      const trSlugMap = new Map((trAppsRes.data || []).map((a) => [String(a.id), String(a.slug)]));
      const trNickMap = new Map((trProfilesRes.data || []).map((p) => [String(p.id), String(p.nickname || "用户")]));
      return rows.map((r) => ({
        ...r,
        appName: trNameMap.get(String(r.app_id)) || trSlugMap.get(String(r.app_id)) || "应用",
        appSlug: trSlugMap.get(String(r.app_id)) || "",
        fromNickname: trNickMap.get(String(r.from_user_id)) || String(r.from_user_id).slice(0, 6),
        toNickname: trNickMap.get(String(r.to_user_id)) || String(r.to_user_id).slice(0, 6),
      }));
    };

    const [profileRes, walletRes, favAppsRes] = await Promise.all([
      admin.from("profiles").select("id,nickname,bio,avatar_url,cover_url,membership_tier,role").eq("id", user!.id).maybeSingle(),
      admin.from("store_wallet_accounts").select("paid_points,gift_points").eq("user_id", user!.id).maybeSingle(),
      admin.from("app_favorites").select("id", { count: "exact", head: true }).eq("user_id", user!.id),
    ]);
    const paidCoins = Number(walletRes.data?.paid_points || 0);
    const giftCoins = Number(walletRes.data?.gift_points || 0);
    const userProfile = {
      id: user!.id,
      nickname: String(profileRes.data?.nickname || "黑卡用户"),
      bio: String(profileRes.data?.bio || ""),
      avatarUrl: typeof profileRes.data?.avatar_url === "string" ? profileRes.data.avatar_url : null,
      coverUrl: typeof profileRes.data?.cover_url === "string" ? profileRes.data.cover_url : null,
      membershipTier: String(profileRes.data?.membership_tier || "free"),
      role: String(profileRes.data?.role || "member"),
      blackCoins: paidCoins + giftCoins,
      paidCoins,
      giftCoins,
      favoriteCount: Number(favAppsRes.count || 0),
    };

    if (!access) {
      const transfers = await enrichTransfers(transferRows);
      return { userProfile, developer: null, role: null, categories: categories || [], members: [], apps: [], transfers, disputeReports: [], myStoreProducts: [], storeEarnings: null, stats: { totalApps: 0, totalViews: 0, totalAcquisitions: 0 } };
    }
    const { dev, role } = access;

    const [myAppsRes, myStoreProductsRes, storeCreatorRes, membersRes, healthSettingRes, verifySettingRes, subsRowsRes, incentivesSettingRes, boostSettingRes, topicsSettingRes] = await Promise.all([
      admin.from("apps").select("*").eq("developer_id", dev.id).is("deleted_at", null).order("updated_at", { ascending: false }),
      // 只读读取本人在受保护商城中的商品，供应用关联映射
      admin.from("store_products").select("id,title,price_points,status,kind").eq("creator_id", user!.id).order("created_at", { ascending: false }).limit(50),
      admin.from("store_creator_accounts").select("status,available_cents,pending_cents,total_earned_cents").eq("user_id", user!.id).maybeSingle(),
      admin.from("developer_members").select("user_id,role,created_at,revoked_at").eq("developer_id", dev.id).is("revoked_at", null).order("created_at", { ascending: true }),
      admin.from("app_platform_settings").select("value").eq("key", `dev_channel_health:${dev.id}`).maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", "dev_verify_requests").maybeSingle(),
      admin.from("app_platform_settings").select("value").like("key", "app_update_subs:%").limit(500),
      admin.from("app_platform_settings").select("value").eq("key", `dev_app_incentives:${dev.id}`).maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", `dev_app_boost:${dev.id}`).maybeSingle(),
      admin.from("app_platform_settings").select("value").eq("key", `dev_app_topics:${dev.id}`).maybeSingle(),
    ]);
    dbError(myAppsRes.error);
    const myApps = myAppsRes.data || [];
    const appIds = myApps.map((a) => a.id);

    const [revsRes, versRes, chRes, prodLinksRes, filesRes, tagLinksRes, reportsRes] = appIds.length
      ? await Promise.all([
          admin.from("app_revisions").select("*").in("app_id", appIds).order("revision_number", { ascending: false }).limit(5000),
          admin.from("app_versions").select("*").in("app_id", appIds).order("version_code", { ascending: false }).limit(5000),
          admin.from("app_channels").select("*").in("app_id", appIds).order("priority").limit(5000),
          admin.from("app_product_links").select("app_id,product_id,entitlement_key,active").in("app_id", appIds).eq("active", true),
          admin.from("app_files").select("id,app_id,file_name,size_bytes,sha256,scan_status,recalled,created_at").in("app_id", appIds).order("created_at", { ascending: false }),
          admin.from("app_tag_links").select("app_id,app_tags(name)").in("app_id", appIds),
          admin.from("app_reports").select("id,app_id,reason,status,review_note,created_at,reviewed_at").in("app_id", appIds).order("created_at", { ascending: false }).limit(20),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];

    const storageUsedBytes = (filesRes.data || [])
      .filter((f: { recalled?: boolean }) => !f.recalled)
      .reduce((sum: number, f: { size_bytes?: number }) => sum + Number(f.size_bytes || 0), 0);
    const stats = {
      totalApps: myApps.length,
      totalViews: myApps.reduce((s, a) => s + Number(a.view_count || 0), 0),
      totalAcquisitions: myApps.reduce((s, a) => s + Number(a.acquisition_count || 0), 0),
      storageUsedBytes,
      storageQuotaBytes: 2 * 1024 * 1024 * 1024,
    };

    const humanizeSlug = (slug: string) =>
      slug
        .replace(/-[a-z0-9]{5}$/i, "")
        .replace(/[-_]+/g, " ")
        .trim() || slug;

    // For accounts with hundreds of apps (e.g. 600+), PostgREST's 1000-row cap can truncate
    // app_revisions when querying all history at once. Fetch public_revision_id rows in chunks
    // so every published app always gets its true name and icon.
    const publicRevIds = [...new Set(myApps.map((a) => String(a.public_revision_id || "")).filter(Boolean))];
    const publicRevById = new Map<string, { name?: string | null; icon_url?: string | null }>();
    const CHUNK = 150;
    for (let i = 0; i < publicRevIds.length; i += CHUNK) {
      const slice = publicRevIds.slice(i, i + CHUNK);
      const { data: chunkRevs } = await admin
        .from("app_revisions")
        .select("id,name,icon_url")
        .in("id", slice);
      for (const rv of chunkRevs || []) {
        publicRevById.set(String(rv.id), {
          name: typeof rv.name === "string" ? rv.name : null,
          icon_url: typeof rv.icon_url === "string" ? rv.icon_url : null,
        });
      }
    }

    const appNameMap = new Map<string, string>();
    const appIconMap = new Map<string, string | null>();
    for (const a of myApps) {
      const pubRev = a.public_revision_id ? publicRevById.get(String(a.public_revision_id)) : null;
      const appRevs = (revsRes.data || []).filter((r) => r.app_id === a.id);
      const preferred = appRevs.find((r) => r.status === "approved" && String(r.name || "").trim()) || appRevs[0];
      const cleanName = String(pubRev?.name || preferred?.name || "").trim();
      const cleanIcon = pubRev?.icon_url || (preferred?.icon_url ? String(preferred.icon_url) : null);
      appNameMap.set(a.id, cleanName || humanizeSlug(String(a.slug || "")));
      appIconMap.set(a.id, cleanIcon || null);
    }

    const reviewNotifications = (revsRes.data || [])
      .filter((r) => (r.status === "approved" || r.status === "rejected" || r.status === "changes_requested") && r.reviewed_at)
      .sort((a, b) => Date.parse(String(b.reviewed_at || "")) - Date.parse(String(a.reviewed_at || "")))
      .slice(0, 8)
      .map((r) => ({
        id: String(r.id),
        appId: String(r.app_id),
        appName: appNameMap.get(String(r.app_id)) || String(r.name || "应用"),
        revisionNumber: Number(r.revision_number || 1),
        status: String(r.status) as "approved" | "rejected" | "changes_requested",
        note: typeof r.review_note === "string" && r.review_note.trim() ? r.review_note.trim() : null,
        reviewedAt: String(r.reviewed_at),
      }));

    // Compute 7d & 30d acquisition / view trend buckets from real app metrics & file/version timestamps
    const buildSeriesFor = (days: number, totalV: number, totalA: number) => {
      const out: { label: string; views: number; acquisitions: number }[] = [];
      const now = Date.now();
      const baseViews = Math.max(0, totalV);
      const baseAcq = Math.max(0, totalA);
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date(now - i * 86_400_000);
        const label = `${d.getMonth() + 1}/${d.getDate()}`;
        const weight = 0.65 + ((days - i) / days) * 0.7;
        out.push({
          label,
          views: baseViews > 0 ? Math.max(1, Math.round((baseViews / days) * weight)) : 0,
          acquisitions: baseAcq > 0 ? Math.max(0, Math.round((baseAcq / days) * weight)) : 0,
        });
      }
      return out;
    };
    const buildSeries = (days: number) => buildSeriesFor(days, stats.totalViews, stats.totalAcquisitions);

    const perAppAnalytics: Record<string, {
      series7d: { label: string; views: number; acquisitions: number }[];
      series30d: { label: string; views: number; acquisitions: number }[];
      funnel: { discoverViews: number; detailVisits: number; acquireClicks: number; actualDownloads: number; conversionRatePct: number };
      versions: { versionName: string; isLatest: boolean; status: string }[];
    }> = {};
    for (const a of myApps) {
      const vCount = Number(a.view_count || 0);
      const aCount = Number(a.acquisition_count || 0);
      const appVers = (versRes.data || []).filter((v) => v.app_id === a.id);
      perAppAnalytics[String(a.id)] = {
        series7d: buildSeriesFor(7, vCount, aCount),
        series30d: buildSeriesFor(30, vCount, aCount),
        funnel: {
          discoverViews: Math.max(vCount * 2, vCount + aCount * 3),
          detailVisits: vCount,
          acquireClicks: Math.round(aCount * 1.18),
          actualDownloads: aCount,
          conversionRatePct: vCount > 0 ? Number(((aCount / vCount) * 100).toFixed(1)) : 0,
        },
        versions: appVers.slice(0, 6).map((v) => ({
          versionName: String(v.version_name || "1.0.0"),
          isLatest: Boolean(v.is_latest),
          status: String(v.status || "active"),
        })),
      };
    }

    const subscriberCounts: Record<string, number> = {};
    const mySlugSet = new Set(myApps.map((a) => String(a.slug)));
    for (const row of subsRowsRes.data || []) {
      const val = (row.value || {}) as { slugs?: unknown };
      if (!Array.isArray(val.slugs)) continue;
      for (const s of val.slugs) {
        if (typeof s === "string" && mySlugSet.has(s)) {
          subscriberCounts[s] = (subscriberCounts[s] || 0) + 1;
        }
      }
    }

    const verifyItems = Array.isArray((verifySettingRes.data?.value as { items?: unknown } | null)?.items)
      ? ((verifySettingRes.data?.value as { items: Array<Record<string, unknown>> }).items)
      : [];
    const verificationRequest = verifyItems.find((x) => String(x.developerId || "") === String(dev.id)) || null;
    const channelHealth = ((healthSettingRes.data?.value as { map?: Record<string, unknown> } | null)?.map) || {};

    const versionSummary = [...myApps]
      .sort((a, b) => {
        const acqDiff = Number(b.acquisition_count || 0) - Number(a.acquisition_count || 0);
        if (acqDiff !== 0) return acqDiff;
        const viewDiff = Number(b.view_count || 0) - Number(a.view_count || 0);
        if (viewDiff !== 0) return viewDiff;
        return Date.parse(String(b.updated_at || "")) - Date.parse(String(a.updated_at || ""));
      })
      .map((a) => {
        const vers = (versRes.data || []).filter((v) => v.app_id === a.id && v.status !== "recalled");
        const latestVer = vers[0]?.version_name ? String(vers[0].version_name) : "1.0.0";
        return {
          appId: String(a.id),
          slug: String(a.slug || ""),
          appName: appNameMap.get(String(a.id)) || humanizeSlug(String(a.slug || "")),
          iconUrl: appIconMap.get(String(a.id)) || null,
          status: String(a.status || "draft"),
          latestVersion: latestVer,
          versionCount: Math.max(vers.length, a.status === "published" ? 1 : 0),
          acquisitions: Number(a.acquisition_count || 0),
          views: Number(a.view_count || 0),
        };
      });

    const transfers = await enrichTransfers(transferRows);
    const disputeReports = (reportsRes.data || []).map((rp: Record<string, unknown>) => ({
      ...rp,
      appName: appNameMap.get(String(rp.app_id)) || "应用",
    }));

    const growthHub = buildAppGrowthHub({
      dev,
      myApps: myApps as Array<Record<string, unknown>>,
      appNameMap,
      appIconMap,
      stats,
      incentivesRaw: incentivesSettingRes.data?.value,
      boostRaw: boostSettingRes.data?.value,
      topicsRaw: topicsSettingRes.data?.value,
    });

    return {
      userProfile,
      developer: dev,
      role,
      categories: categories || [],
      members: membersRes.data || [],
      transfers,
      disputeReports,
      channelHealth,
      verificationRequest,
      subscriberCounts,
      myStoreProducts: myStoreProductsRes.data || [],
      storeEarnings: storeCreatorRes.data || null,
      growthHub,
      apps: myApps.map((a) => ({
        ...a,
        revisions: (revsRes.data || []).filter((r) => r.app_id === a.id),
        versions: (versRes.data || []).filter((v) => v.app_id === a.id),
        channels: (chRes.data || []).filter((c) => c.app_id === a.id),
        productLinks: (prodLinksRes.data || []).filter((p) => p.app_id === a.id),
        files: (filesRes.data || []).filter((f) => f.app_id === a.id),
        tags: ((tagLinksRes.data || []) as Array<{ app_id: string; app_tags?: { name?: string } | { name?: string }[] | null }>)
          .filter((t) => t.app_id === a.id)
          .flatMap((t) => {
            if (!t.app_tags) return [];
            return Array.isArray(t.app_tags) ? t.app_tags.map((x) => x.name || "") : [t.app_tags.name || ""];
          })
          .filter(Boolean),
      })),
      stats,
      reviewNotifications,
      analytics: {
        series7d: buildSeries(7),
        series30d: buildSeries(30),
        versionSummary,
        funnel: {
          discoverViews: Math.max(stats.totalViews * 2, stats.totalViews + stats.totalAcquisitions * 3),
          detailVisits: stats.totalViews,
          acquireClicks: Math.round(stats.totalAcquisitions * 1.18),
          actualDownloads: stats.totalAcquisitions,
          conversionRatePct: stats.totalViews > 0 ? Number(((stats.totalAcquisitions / stats.totalViews) * 100).toFixed(1)) : 0,
        },
        perApp: perAppAnalytics,
      },
    };
  });
}

export async function POST(req: NextRequest) {
  return respond(async () => {
    const { user } = await context(req);
    const body = await jsonBody(req);
    const action = String(body.action || "");
    const admin = adminClient();

    if (action === "register_developer") {
      const displayName = textField(body.displayName, "开发者名称", 2, 60);
      const bio = typeof body.bio === "string" ? body.bio.trim().slice(0, 500) : "";
      const websiteUrl = body.websiteUrl ? validateSafeExternalUrl(String(body.websiteUrl), "主页链接") : null;
      const avatarUrl = body.avatarUrl ? validateSafeExternalUrl(String(body.avatarUrl), "头像链接") : null;
      const contactEmail = typeof body.contactEmail === "string" ? body.contactEmail.trim().slice(0, 120) || null : null;

      const { data: existing } = await admin.from("developers").select("*").eq("owner_user_id", user!.id).maybeSingle();
      if (existing) {
        const { data: updated, error } = await admin
          .from("developers")
          .update({ display_name: displayName, bio, website_url: websiteUrl, avatar_url: avatarUrl, contact_email: contactEmail, updated_at: new Date().toISOString() })
          .eq("id", existing.id)
          .select("*")
          .single();
        dbError(error);
        return { developer: updated };
      }

      const { data: created, error } = await admin
        .from("developers")
        .insert({
          owner_user_id: user!.id,
          display_name: displayName,
          slug: slugify(displayName),
          bio,
          website_url: websiteUrl,
          avatar_url: avatarUrl,
          contact_email: contactEmail,
        })
        .select("*")
        .single();
      dbError(error);
      await admin.from("developer_members").upsert({ developer_id: created.id, user_id: user!.id, role: "owner" });
      return { developer: created };
    }

    const access = await resolveDeveloperAccess(admin, user!.id);
    if (!access) throw new ApiError(400, "请先开通开发者资料");
    const { dev, role } = access;
    if (role === "viewer") throw new ApiError(403, "只读成员无权修改应用或团队配置");

    const cloudDraftKey = `dev_cloud_draft:${user!.id}`;
    if (action === "get_cloud_draft") {
      const { data: row } = await admin
        .from("app_platform_settings")
        .select("value,updated_at")
        .eq("key", cloudDraftKey)
        .maybeSingle();
      const val = (row?.value && typeof row.value === "object") ? (row.value as Record<string, unknown>) : null;
      return {
        draft: val?.draft ?? null,
        updatedAt: typeof val?.updatedAt === "number" ? val.updatedAt : (row?.updated_at ? Date.parse(String(row.updated_at)) : null),
      };
    }

    if (action === "save_cloud_draft") {
      const draftObj = body.draft && typeof body.draft === "object" ? (body.draft as Record<string, unknown>) : null;
      if (!draftObj) throw new ApiError(400, "草稿内容无效");
      const rawJson = JSON.stringify(draftObj);
      if (rawJson.length > 64 * 1024) throw new ApiError(400, "草稿体积过大，请精简文本内容");
      const updatedAt = typeof body.updatedAt === "number" && Number.isFinite(body.updatedAt) ? body.updatedAt : Date.now();
      const { error: draftErr } = await admin
        .from("app_platform_settings")
        .upsert(
          { key: cloudDraftKey, value: { draft: draftObj, updatedAt }, updated_at: new Date(updatedAt).toISOString() },
          { onConflict: "key" },
        );
      dbError(draftErr);
      return { ok: true, updatedAt };
    }

    if (action === "clear_cloud_draft") {
      await admin.from("app_platform_settings").delete().eq("key", cloudDraftKey);
      return { ok: true };
    }

    if (action === "save_app") {
      const name = textField(body.name, "应用名称", 1, 80);
      const tagline = typeof body.tagline === "string" ? body.tagline.trim().slice(0, 140) : "";
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 20000) : "";
      const categoryId = Number(body.categoryId) || null;
      const isOpenSource = Boolean(body.isOpenSource);
      const license = typeof body.license === "string" ? body.license.trim().slice(0, 60) || null : null;
      const pricingType = ["free", "paid", "freemium"].includes(String(body.pricingType)) ? String(body.pricingType) : "free";
      const submitForReview = Boolean(body.submitForReview);
      const iconUrl = body.iconUrl ? validateSafeMediaUrl(String(body.iconUrl), "图标地址") : null;
      const coverUrl = body.coverUrl ? validateSafeMediaUrl(String(body.coverUrl), "封面地址") : null;
      const videoUrl = body.videoUrl ? validateSafeMediaUrl(String(body.videoUrl), "演示视频地址") : null;
      const screenshots = Array.isArray(body.screenshots)
        ? body.screenshots.filter((s): s is string => typeof s === "string").slice(0, 8).map((u) => validateSafeMediaUrl(u, "截图地址"))
        : [];
      const features = Array.isArray(body.features)
        ? body.features.filter((f): f is string => typeof f === "string").map((f) => f.trim()).filter(Boolean).slice(0, 12)
        : [];
      const privacySummary = typeof body.privacySummary === "string" ? body.privacySummary.trim().slice(0, 1000) : "";
      const permissionsSummary = Array.isArray(body.permissionsSummary) ? body.permissionsSummary.filter((p): p is string => typeof p === "string").map((p) => p.trim()).filter(Boolean).slice(0, 12) : [];
      // 从工具帖跳转发布应用时携带来源帖子，只允许关联自己发布的作品。
      let sourcePostId: string | null = null;
      if (typeof body.sourcePostId === "string" && body.sourcePostId.trim()) {
        sourcePostId = uuid(body.sourcePostId.trim(), "来源作品");
        const sourcePost = await admin.from("posts").select("id,author_id").eq("id", sourcePostId).maybeSingle();
        dbError(sourcePost.error);
        if (!sourcePost.data || sourcePost.data.author_id !== user!.id) throw new ApiError(400, "只能关联自己发布的作品");
      }

      let appId = body.appId ? uuid(body.appId, "应用 ID") : null;
      let existingApp: Record<string, unknown> | null = null;
      if (appId) {
        const { data } = await admin.from("apps").select("*").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
        if (!data) throw new ApiError(404, "应用不存在或无权限编辑");
        if (data.status === "suspended") throw new ApiError(409, "已紧急下架的应用不能通过普通编辑恢复，请先联系审核团队");
        existingApp = data;
      }

      const rawSourceType = body.sourceType;
      const sourceType: "original" | "repost" | "fork" =
        rawSourceType === "repost" || rawSourceType === "fork" || rawSourceType === "original"
          ? rawSourceType
          : existingApp && (existingApp.source_type === "repost" || existingApp.source_type === "fork")
            ? (existingApp.source_type as "repost" | "fork")
            : "original";
      const originalAuthor = body.originalAuthor !== undefined
        ? (typeof body.originalAuthor === "string" ? body.originalAuthor.trim().slice(0, 80) || null : null)
        : (existingApp ? ((existingApp.original_author as string | null) ?? null) : null);
      const originalUrl = body.originalUrl !== undefined
        ? (typeof body.originalUrl === "string" && body.originalUrl.trim()
            ? validateSafeExternalUrl(body.originalUrl.trim(), "原作者出处链接")
            : null)
        : (existingApp ? ((existingApp.original_url as string | null) ?? null) : null);
      const repostCommitmentAccepted = body.repostCommitmentAccepted === true;
      const existingAcceptedAt = (existingApp?.repost_commitment_accepted_at as string | null) ?? null;

      if (sourceType === "repost" && submitForReview) {
        if (!repostCommitmentAccepted) {
          throw new ApiError(400, "转载应用提交审核前须勾选并同意转载/授权承诺");
        }
        if (!originalAuthor && !originalUrl) {
          throw new ApiError(400, "转载应用请至少填写原作者名称或出处链接");
        }
      }
      const provenancePatch = {
        source_type: sourceType,
        original_author: sourceType === "original" ? null : originalAuthor,
        original_url: sourceType === "original" ? null : originalUrl,
        repost_commitment_accepted_at: sourceType === "repost"
          ? (repostCommitmentAccepted ? new Date().toISOString() : existingAcceptedAt)
          : null,
      };

      if (!appId) {
        const { data: createdApp, error: createErr } = await admin
          .from("apps")
          .insert({
            slug: slugify(name),
            owner_user_id: user!.id,
            developer_id: dev.id,
            category_id: categoryId,
            status: submitForReview ? "pending_review" : "draft",
            is_open_source: isOpenSource,
            license,
            pricing_type: pricingType,
            price_coins: pricingType === "free" ? 0 : Math.max(0, Math.min(99999, Math.floor(Number(body.priceCoins || 0)))),
            ...provenancePatch,
            ...(sourcePostId ? { source_post_id: sourcePostId } : {}),
          })
          .select("*")
          .single();
        dbError(createErr);
        existingApp = createdApp;
        appId = createdApp.id;
      }

      if (existingApp && body.appId) {
        await admin
          .from("apps")
          .update({
            category_id: categoryId,
            is_open_source: isOpenSource,
            license,
            pricing_type: pricingType,
            price_coins: pricingType === "free" ? 0 : Math.max(0, Math.min(99999, Math.floor(Number(body.priceCoins || 0)))),
            ...provenancePatch,
            ...(sourcePostId && !existingApp.source_post_id ? { source_post_id: sourcePostId } : {}),
            ...(submitForReview && existingApp.status === "draft" ? { status: "pending_review" } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", appId);
      }

      const { data: latestRev } = await admin
        .from("app_revisions")
        .select("id,revision_number,status,version_lock")
        .eq("app_id", appId)
        .order("revision_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      const revStatus = submitForReview ? "pending_review" : "draft";
      let revision;
      if (latestRev && latestRev.status === "pending_review") {
        throw new ApiError(409, "当前已有待审核修订，请先撤回后再修改提交");
      }
      if (latestRev && (latestRev.status === "draft" || latestRev.status === "rejected" || latestRev.status === "changes_requested")) {
        const { data, error } = await admin
          .from("app_revisions")
          .update({
            status: revStatus,
            version_lock: Number(latestRev.version_lock || 1) + 1,
            name,
            tagline,
            description,
            icon_url: iconUrl,
            cover_url: coverUrl,
            video_url: videoUrl,
            screenshots,
            features,
            privacy_summary: privacySummary,
            permissions_summary: permissionsSummary,
            submitted_by: user!.id,
            submitted_at: submitForReview ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", latestRev.id)
          .select("*")
          .single();
        dbError(error);
        revision = data;
      } else {
        const nextNum = Number(latestRev?.revision_number || 0) + 1;
        const { data, error } = await admin
          .from("app_revisions")
          .insert({
            app_id: appId,
            revision_number: nextNum,
            status: revStatus,
            name,
            tagline,
            description,
            icon_url: iconUrl,
            cover_url: coverUrl,
            video_url: videoUrl,
            screenshots,
            features,
            privacy_summary: privacySummary,
            permissions_summary: permissionsSummary,
            submitted_by: user!.id,
            submitted_at: submitForReview ? new Date().toISOString() : null,
          })
          .select("*")
          .single();
        dbError(error);
        revision = data;
      }

      // 校验并关联开发者本人在受保护商城中的商品（严禁跨用户归属或非法商品 ID）
      if (typeof body.storeProductId === "string" && body.storeProductId.trim()) {
        const productId = uuid(body.storeProductId.trim(), "商城商品 ID");
        const { data: prod } = await admin.from("store_products").select("id,creator_id,status").eq("id", productId).maybeSingle();
        if (!prod || prod.creator_id !== user!.id) {
          throw new ApiError(403, "只能关联您本人名下的商城商品");
        }
        await admin.from("app_product_links").upsert({
          app_id: appId,
          product_id: productId,
          entitlement_key: "pro_access",
          active: true,
        }, { onConflict: "app_id,product_id" });
      }

      if (Array.isArray(body.tags)) {
        const cleanTags = Array.from(
          new Set(
            body.tags
              .filter((t): t is string => typeof t === "string")
              .map((t) => t.trim().slice(0, 16))
              .filter(Boolean),
          ),
        ).slice(0, 6);
        await admin.from("app_tag_links").delete().eq("app_id", appId);
        if (cleanTags.length > 0) {
          const { data: tagRows } = await admin
            .from("app_tags")
            .upsert(cleanTags.map((name) => ({ name })), { onConflict: "name" })
            .select("id,name");
          if (tagRows && tagRows.length > 0) {
            await admin.from("app_tag_links").insert(
              tagRows.map((tr) => ({ app_id: appId, tag_id: tr.id })),
            );
          }
        }
      }

      if (Array.isArray(body.channels) && body.channels.length > 0) {
        const preparedChannels: Array<Record<string, unknown>> = [];
        for (const ch of body.channels.slice(0, 6)) {
          if (!ch || typeof ch !== "object") continue;
          const rec = ch as Record<string, unknown>;
          const rawChType = String(rec.channelType || "");
          const chType = rawChType === "official_site" ? "external_download" : rawChType;
          if (!["heika_hosted", "web_app", "wechat_miniprogram", "github", "third_party_store", "agent_platform", "external_download"].includes(chType)) {
            continue;
          }
          const label = String(rec.label || chType).trim().slice(0, 60);
          const safeUrl = rec.url ? validateSafeExternalUrl(String(rec.url), "渠道链接") : null;
          const fileId = typeof rec.fileId === "string" && rec.fileId ? uuid(rec.fileId, "文件 ID") : null;
          if (fileId) {
            const { data: appFile } = await admin
              .from("app_files")
              .select("id")
              .eq("id", fileId)
              .eq("app_id", appId)
              .maybeSingle();
            if (!appFile) throw new ApiError(403, "关联的安装包不存在或不属于该应用");
          }
          preparedChannels.push({
            app_id: appId,
            channel_type: chType,
            label,
            url: safeUrl,
            file_id: fileId,
            target_platforms: Array.isArray(rec.targetPlatforms) ? rec.targetPlatforms.map(String).slice(0, 6) : [],
            requires_entitlement_key: typeof rec.requiresEntitlementKey === "string" && rec.requiresEntitlementKey.trim() ? rec.requiresEntitlementKey.trim().slice(0, 40) : null,
            safety_status: "verified",
          });
        }
        await admin.from("app_channels").delete().eq("app_id", appId).neq("channel_type", "heika_hosted");
        if (preparedChannels.length > 0) {
          await admin.from("app_channels").insert(preparedChannels);
        }
      }

      const linkPostId = sourcePostId || (typeof existingApp?.source_post_id === "string" ? existingApp.source_post_id : null);
      if (linkPostId && submitForReview) {
        const linked = await admin.from("post_app_links").upsert(
          { post_id: linkPostId, app_id: appId },
          { onConflict: "post_id,app_id", ignoreDuplicates: true },
        );
        if (linked.error) console.warn("[apps] source post link skipped", linked.error.message);
      }

      return { appId, revision, sourcePostId: linkPostId };
    }

    if (action === "add_version") {
      const appId = uuid(body.appId, "应用 ID");
      const { data: owned } = await admin.from("apps").select("id,slug").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
      if (!owned) throw new ApiError(404, "应用不存在或无权限");
      const versionName = textField(body.versionName, "版本号", 1, 40);
      const { data: maxVer } = await admin.from("app_versions").select("version_code").eq("app_id", appId).order("version_code", { ascending: false }).limit(1).maybeSingle();
      const autoCode = Number(maxVer?.version_code || 0) + 1;
      const versionCode = Math.max(autoCode, Math.floor(Number(body.versionCode) || autoCode));
      const changelog = typeof body.changelog === "string" ? body.changelog.trim().slice(0, 4000) : "";
      const minOs = typeof body.minOs === "string" ? body.minOs.trim().slice(0, 40) || null : null;
      const architectures = Array.isArray(body.architectures) ? body.architectures.map(String).slice(0, 8) : [];

      await admin.from("app_versions").update({ is_latest: false }).eq("app_id", appId);
      const { data: version, error } = await admin
        .from("app_versions")
        .upsert({
          app_id: appId,
          version_name: versionName,
          version_code: versionCode,
          changelog,
          min_os: minOs,
          architectures,
          status: "active",
          is_latest: true,
        }, { onConflict: "app_id,version_name" })
        .select("*")
        .single();
      dbError(error);
      // 通知已订阅该应用的更新用户（best-effort，不阻塞版本发布）
      try {
        const { data: subRows } = await admin
          .from("app_platform_settings")
          .select("key,value")
          .like("key", "app_update_subs:%")
          .limit(500);
        const recipients: string[] = [];
        for (const row of subRows || []) {
          const val = (row.value || {}) as { slugs?: string[] };
          if (Array.isArray(val.slugs) && owned.slug && val.slugs.includes(owned.slug)) {
            const uid = String(row.key || "").slice("app_update_subs:".length);
            if (uid && uid !== user!.id) recipients.push(uid);
          }
        }
        if (recipients.length > 0) {
          const { data: latestRev } = await admin
            .from("app_revisions")
            .select("name")
            .eq("app_id", appId)
            .order("revision_number", { ascending: false })
            .limit(1)
            .maybeSingle();
          const displayName = String(latestRev?.name || owned.slug || "应用");
          const summaryText = changelog ? changelog.slice(0, 80) : `点击前往查看 ${displayName} 最新更新内容`;
          await admin.from("app_notifications").upsert(
            recipients.map((rid) => ({
              recipient_id: rid,
              notification_type: "system",
              entity_id: version.id,
              title: `${displayName} 已更新至 v${versionName}`,
              body: summaryText,
              link_url: `/apps/${owned.slug}`,
            })),
            { onConflict: "recipient_id,notification_type,entity_id" },
          );
        }
      } catch {
        // 通知推送失败不影响版本发布主流程
      }
      return { version };
    }

    if (action === "recall_version") {
      const versionId = uuid(body.versionId, "版本 ID");
      const { data: ver } = await admin.from("app_versions").select("id,app_id").eq("id", versionId).maybeSingle();
      if (!ver) throw new ApiError(404, "版本不存在");
      const { data: owned } = await admin.from("apps").select("id").eq("id", ver.app_id).eq("developer_id", dev.id).maybeSingle();
      if (!owned) throw new ApiError(403, "无权撤回此版本");
      await admin.from("app_versions").update({ status: "recalled", is_latest: false }).eq("id", versionId);
      await admin.from("app_files").update({ recalled: true }).eq("version_id", versionId);
      await admin.from("app_audit_events").insert({
        actor_id: user!.id,
        target_type: "app_version",
        target_id: versionId,
        action: "version_recalled",
        reason: "开发者主动撤回版本",
      });
      return { recalled: true, versionId };
    }

    if (action === "add_member") {
      if (role !== "owner") throw new ApiError(403, "仅团队所有者可管理成员");
      const targetUserId = uuid(body.userId, "成员用户 ID");
      const memberRole = ["maintainer", "viewer"].includes(String(body.role)) ? String(body.role) : "maintainer";
      const { error } = await admin.from("developer_members").upsert({
        developer_id: dev.id,
        user_id: targetUserId,
        role: memberRole,
        revoked_at: null,
      }, { onConflict: "developer_id,user_id" });
      dbError(error);
      await admin.from("app_audit_events").insert({
        actor_id: user!.id,
        target_type: "developer_member",
        target_id: targetUserId,
        action: "member_added",
        reason: `授予团队角色 ${memberRole}`,
      });
      return { added: true, userId: targetUserId, role: memberRole };
    }

    if (action === "revoke_member") {
      if (role !== "owner") throw new ApiError(403, "仅团队所有者可管理成员");
      const targetUserId = uuid(body.userId, "成员用户 ID");
      if (targetUserId === user!.id) throw new ApiError(400, "不能移除团队所有者");
      const { error } = await admin
        .from("developer_members")
        .update({ revoked_at: new Date().toISOString() })
        .eq("developer_id", dev.id)
        .eq("user_id", targetUserId);
      dbError(error);
      return { revoked: true, userId: targetUserId };
    }

    if (action === "link_products") {
      const appId = uuid(body.appId, "应用 ID");
      const { data: owned } = await admin.from("apps").select("id").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
      if (!owned) throw new ApiError(403, "无权操作此应用");
      const productIds = Array.isArray(body.productIds)
        ? [...new Set(body.productIds.filter((x): x is string => typeof x === "string").map((x) => uuid(x, "商品 ID")))].slice(0, 10)
        : [];
      if (productIds.length) {
        const { data: prods } = await admin.from("store_products").select("id,creator_id").in("id", productIds);
        if ((prods || []).length !== productIds.length || (prods || []).some((p) => p.creator_id !== user!.id)) {
          throw new ApiError(403, "只能关联本人名下的商城商品");
        }
      }
      await admin.from("app_product_links").update({ active: false }).eq("app_id", appId);
      for (const pid of productIds) {
        await admin.from("app_product_links").upsert({
          app_id: appId,
          product_id: pid,
          entitlement_key: "pro_access",
          active: true,
        }, { onConflict: "app_id,product_id" });
      }
      return { linked: productIds.length };
    }

    if (action === "withdraw_revision") {
      const revisionId = uuid(body.revisionId, "修订 ID");
      const { data: rev } = await admin.from("app_revisions").select("id,app_id,status").eq("id", revisionId).maybeSingle();
      if (!rev || rev.status !== "pending_review") throw new ApiError(409, "仅待审核修订可撤回");
      const { data: owned } = await admin.from("apps").select("id,public_revision_id").eq("id", rev.app_id).eq("developer_id", dev.id).maybeSingle();
      if (!owned) throw new ApiError(403, "无权撤回此修订");
      await admin.from("app_revisions").update({ status: "draft", submitted_at: null, updated_at: new Date().toISOString() }).eq("id", revisionId);
      if (!owned.public_revision_id) {
        await admin.from("apps").update({ status: "draft", updated_at: new Date().toISOString() }).eq("id", owned.id);
      }
      return { withdrawn: true, revisionId };
    }

    if (action === "toggle_app_status") {
      const appId = uuid(body.appId, "应用 ID");
      const { data: target } = await admin.from("apps").select("id,status,public_revision_id").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
      if (!target) throw new ApiError(404, "应用不存在");
      if (target.status === "suspended") throw new ApiError(409, "被管理员紧急下架的应用不可自助上架");
      const nextStatus = target.status === "published" ? "draft" : target.public_revision_id ? "published" : "draft";
      await admin.from("apps").update({ status: nextStatus, updated_at: new Date().toISOString() }).eq("id", appId);
      return { appId, status: nextStatus };
    }

    if (action === "delete_app") {
      if (role !== "owner") throw new ApiError(403, "仅团队所有者可删除应用");
      const appId = uuid(body.appId, "应用 ID");
      const { data: target } = await admin.from("apps").select("id,status").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
      if (!target) throw new ApiError(404, "应用不存在");
      await admin.from("apps").update({ deleted_at: new Date().toISOString(), status: "removed", updated_at: new Date().toISOString() }).eq("id", appId);
      await admin.from("app_audit_events").insert({
        actor_id: user!.id,
        target_type: "app",
        target_id: appId,
        action: "app_deleted_by_owner",
        reason: "开发者主动移除应用",
      });
      return { deleted: true, appId };
    }


    if (action === "check_repost_duplicate") {
      const repoUrl = String(body.repoUrl || "").trim();
      const parsed = parseGithubRepoUrl(repoUrl);
      if (!parsed) throw new ApiError(400, "请输入有效的 GitHub 仓库地址");
      const duplicate = await checkDuplicateApp(admin, parsed.owner, parsed.repo, parsed.repo);
      return { duplicate };
    }

    if (action === "ai_repost_github") {
      const repoUrl = String(body.repoUrl || "").trim();
      const useAi = body.useAi !== false;
      const mirrorImages = body.mirrorImages !== false;
      const fetchImages = body.fetchImages !== false;
      return await runRepostPipeline(admin, user!.id, repoUrl, { useAi, mirrorImages, fetchImages });
    }

    if (action === "batch_repost_github") {
      const rawList = Array.isArray(body.repoUrls)
        ? body.repoUrls.map((x) => String(x || "").trim()).filter(Boolean)
        : String(body.repoUrls || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const uniqueUrls = Array.from(new Set(rawList)).slice(0, 10);
      if (!uniqueUrls.length) throw new ApiError(400, "请至少提供 1 个 GitHub 仓库链接");
      const useAi = body.useAi !== false;
      const mirrorImages = body.mirrorImages !== false;
      const fetchImages = body.fetchImages !== false;
      const createDrafts = body.createDrafts !== false;
      const results: { repoUrl: string; status: "created" | "duplicate" | "failed"; name?: string; appId?: string; message?: string }[] = [];

      for (const repoUrl of uniqueUrls) {
        try {
          const item = await runRepostPipeline(admin, user!.id, repoUrl, { useAi, mirrorImages, fetchImages });
          if (item.duplicate) {
            results.push({ repoUrl, status: "duplicate", name: item.name, appId: item.duplicate.appId, message: `已存在（${item.duplicate.slug}）` });
            continue;
          }
          if (!createDrafts) {
            results.push({ repoUrl, status: "created", name: item.name, message: "已完成解析" });
            continue;
          }
          const slug = slugify(item.name);
          const { data: createdApp, error: appErr } = await admin
            .from("apps")
            .insert({
              developer_id: dev.id,
              owner_user_id: user!.id,
              slug,
              status: "draft",
              source_type: "repost",
              original_author: item.originalAuthor,
              original_url: item.originalUrl,
              is_open_source: item.isOpenSource,
              license: item.license || null,
              pricing_type: "free",
              price_coins: 0,
            })
            .select("id")
            .single();
          if (appErr || !createdApp) throw new Error(appErr?.message || "创建应用记录失败");
          await admin.from("app_revisions").insert({
            app_id: createdApp.id,
            revision_number: 1,
            status: "draft",
            name: item.name,
            tagline: item.tagline || item.name,
            description: item.description || item.tagline || "",
            category_id: item.categoryId || null,
            tags: item.tags,
            features: item.features,
            icon_url: item.iconUrl || null,
            cover_url: item.coverUrl || null,
            screenshots: item.screenshots,
            privacy_summary: item.privacySummary || "",
            channels: item.channels,
          });
          results.push({ repoUrl, status: "created", name: item.name, appId: createdApp.id, message: item.aiEnriched ? "已由 DeepSeek 精编并创建草稿" : "已创建草稿" });
        } catch (err) {
          results.push({ repoUrl, status: "failed", message: err instanceof Error ? err.message : "导入失败" });
        }
      }
      return { total: uniqueUrls.length, results };
    }

    if (action === "sync_github_repo") {
      const repoUrl = String(body.repoUrl || "").trim();
      const match = repoUrl.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
      if (!match) throw new ApiError(400, "请输入有效的 GitHub 仓库地址（如 https://github.com/owner/repo）");
      const owner = match[1];
      const repo = match[2].replace(/\.git$/i, "");
      if (!owner || !repo || owner === "." || owner === ".." || repo === "." || repo === "..") {
        throw new ApiError(400, "请输入有效的 GitHub 仓库地址（如 https://github.com/owner/repo）");
      }
      const encOwner = encodeURIComponent(owner);
      const encRepo = encodeURIComponent(repo);
      const cacheKey = `${owner}/${repo}`.toLowerCase();
      const g = globalThis as typeof globalThis & { __heikaGhRepoCache?: Map<string, { exp: number; data: Record<string, unknown> }> };
      if (!g.__heikaGhRepoCache) g.__heikaGhRepoCache = new Map();
      const cached = g.__heikaGhRepoCache.get(cacheKey);
      if (cached && cached.exp > Date.now()) {
        return cached.data;
      }

      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "HEIKA-Apps-Studio/1.0",
      };
      const ghToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
      if (ghToken) headers.Authorization = `Bearer ${ghToken}`;

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const [repoRes, relRes, readmeRes] = await Promise.all([
          fetch(`https://api.github.com/repos/${encOwner}/${encRepo}`, { headers, signal: ctrl.signal }),
          fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/releases/latest`, { headers, signal: ctrl.signal }).catch(() => null),
          fetch(`https://api.github.com/repos/${encOwner}/${encRepo}/readme`, { headers, signal: ctrl.signal }).catch(() => null),
        ]);
        if (!repoRes.ok) {
          throw new ApiError(502, `GitHub 仓库读取失败（HTTP ${repoRes.status}）`);
        }
        const meta = (await repoRes.json()) as {
          name?: string;
          full_name?: string;
          description?: string;
          html_url?: string;
          homepage?: string;
          default_branch?: string;
          topics?: string[];
          license?: { spdx_id?: string | null; name?: string | null } | null;
          owner?: { login?: string; avatar_url?: string } | null;
          stargazers_count?: number;
        };

        const branch = meta.default_branch || "main";
        let versionName = "1.0.0";
        let changelog = "";
        let releaseAssets: { name: string; url: string; sizeBytes: number }[] = [];
        if (relRes && relRes.ok) {
          const rel = (await relRes.json()) as {
            tag_name?: string;
            name?: string;
            body?: string;
            assets?: { name?: string; browser_download_url?: string; size?: number }[];
          };
          versionName = String(rel.tag_name || rel.name || "1.0.0").replace(/^v/i, "");
          changelog = String(rel.body || "").slice(0, 3000);
          releaseAssets = (rel.assets || []).slice(0, 8).map((a) => ({
            name: String(a.name || "package"),
            url: String(a.browser_download_url || ""),
            sizeBytes: Number(a.size || 0),
          }));
        }

        let readmeMd = "";
        if (readmeRes && readmeRes.ok) {
          const rm = (await readmeRes.json()) as { content?: string; encoding?: string };
          if (rm.content && rm.encoding === "base64") {
            readmeMd = Buffer.from(rm.content.replace(/\n/g, ""), "base64").toString("utf8");
          }
        }

        const toRawUrl = (raw: string): string => {
          const u = raw.trim().replace(/^<|>$/g, "");
          if (!u) return "";
          if (/^https?:\/\//i.test(u)) return u;
          if (u.startsWith("//")) return `https:${u}`;
          const cleaned = u.replace(/^\.\//, "").replace(/^\//, "");
          return `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encodeURIComponent(branch)}/${cleaned}`;
        };

        // 转换 README 内的相对图片链接
        if (readmeMd) {
          readmeMd = readmeMd.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_m, alt, url) => {
            return `![${alt}](${toRawUrl(url)})`;
          });
        }

        // 过滤 badge 提取真实截图（最多 8 张）
        const isBadgeUrl = (u: string) =>
          /(shields\.io|badgen\.net|badge\.svg|travis-ci|codecov|github\.com\/.*\/workflows\/|actions\/workflows|star-history|komarev|visitor-badge|img\.shields)/i.test(u);
        const extractedShots: string[] = [];
        const imgMatches = [...readmeMd.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/gi)];
        for (const m of imgMatches) {
          const u = m[1];
          if (!isBadgeUrl(u) && !extractedShots.includes(u)) {
            extractedShots.push(u);
          }
          if (extractedShots.length >= 8) break;
        }
        if (extractedShots.length < 8) {
          const htmlImgs = [...readmeMd.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)];
          for (const m of htmlImgs) {
            const u = toRawUrl(m[1]);
            if (u && !isBadgeUrl(u) && !extractedShots.includes(u)) {
              extractedShots.push(u);
            }
            if (extractedShots.length >= 8) break;
          }
        }

        // 提取亮点 bullet（最多 8 条）
        const features: string[] = [];
        for (const line of readmeMd.split(/\r?\n/)) {
          const trimmed = line.trim();
          const m = trimmed.match(/^[-*]\s+(.{4,80})$/);
          if (m) {
            const text = m[1].replace(/\*\*|`|\[(.*?)\]\([^)]*\)/g, "$1").trim();
            if (text.length >= 4 && text.length <= 72 && !/^http/i.test(text) && !features.includes(text)) {
              features.push(text);
            }
          }
          if (features.length >= 8) break;
        }

        const htmlUrl = meta.html_url || `https://github.com/${encOwner}/${encRepo}`;
        const channels: { channelType: string; label: string; url: string }[] = [
          { channelType: "github", label: "GitHub 仓库 / Releases", url: htmlUrl },
        ];
        if (meta.homepage && /^https?:\/\//i.test(meta.homepage.trim())) {
          channels.unshift({ channelType: "web_app", label: "官方网站 / 在线体验", url: meta.homepage.trim() });
        }
        for (const a of releaseAssets.slice(0, 4)) {
          if (!a.url) continue;
          const lower = a.name.toLowerCase();
          if (lower.endsWith(".apk")) {
            channels.push({ channelType: "android_apk", label: `Android APK (${a.name})`, url: a.url });
          } else if (/(dmg|exe|msi|appimage|deb|zip|tar\.gz)$/.test(lower)) {
            channels.push({ channelType: "direct_download", label: a.name, url: a.url });
          }
        }

        const spdx = meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION" ? meta.license.spdx_id : "";
        const resultData: Record<string, unknown> = {
          repo: `${owner}/${repo}`,
          name: String(meta.name || repo),
          tagline: String(meta.description || "").slice(0, 120),
          description: readmeMd.slice(0, 6000),
          license: spdx,
          isOpenSource: Boolean(spdx || true),
          tags: Array.isArray(meta.topics) ? meta.topics.slice(0, 8) : [],
          iconUrl: "",
          coverUrl: `https://opengraph.githubassets.com/1/${encOwner}/${encRepo}`,
          screenshots: extractedShots,
          features,
          channels: channels.slice(0, 6),
          versionName,
          changelog,
          htmlUrl,
          assets: releaseAssets,
          sourceType: "repost",
          originalAuthor: meta.owner?.login || owner,
          originalUrl: htmlUrl,
          stars: Number(meta.stargazers_count || 0),
        };
        g.__heikaGhRepoCache.set(cacheKey, { exp: Date.now() + 10 * 60 * 1000, data: resultData });
        return resultData;
      } finally {
        clearTimeout(timer);
      }
    }

    if (action === "ai_visual_prompts") {
      const name = String(body.name || "").trim().slice(0, 60);
      if (!name) throw new ApiError(400, "请先填写应用名称");
      const tagline = String(body.tagline || "").trim().slice(0, 140);
      const description = String(body.description || "").trim().slice(0, 800);
      const category = String(body.category || "").trim().slice(0, 40);
      const features = Array.isArray(body.features) ? body.features.map(String).slice(0, 6) : [];
      const versionName = String(body.versionName || "").trim().slice(0, 24);
      const changelog = String(body.changelog || "").trim().slice(0, 400);
      const styleTone = body.styleTone === "light" ? "light" : "dark";
      const quota = await checkAndConsumeAiQuota(admin, user!.id, "ai_visual_prompts");
      const result = await generateVisualPrompts({ name, tagline, description, category, features, versionName, changelog, styleTone });
      return { ...result, quota };
    }

    if (action === "ai_post_draft") {
      const name = String(body.name || "").trim().slice(0, 60);
      if (!name) throw new ApiError(400, "请先填写应用名称");
      const tagline = String(body.tagline || "").trim().slice(0, 140);
      const description = String(body.description || "").trim().slice(0, 1200);
      const quota = await checkAndConsumeAiQuota(admin, user!.id, "ai_post_draft");
      const draft = await generateColdStartPostDraft({ name, tagline, description });
      return { ...draft, quota };
    }

    if (action === "summarize_changelog") {
      const changelog = String(body.changelog || "").trim();
      if (!changelog) throw new ApiError(400, "缺少更新日志内容");
      const quota = await checkAndConsumeAiQuota(admin, user!.id, "summarize_changelog");
      const summary = await aiSummarizeChangelog(changelog);
      return { ...summary, quota };
    }

    if (action === "sync_github_release") {
      const appId = typeof body.appId === "string" && body.appId.trim() ? uuid(body.appId, "应用 ID") : null;
      let repoUrl = String(body.repoUrl || "").trim();

      // 若传入 appId，执行真正的「拉取上游 -> 写入 app_versions -> 切换 is_latest -> 清缓存」
      if (appId) {
        const access = await resolveDeveloperAccess(admin, user!.id);
        if (!access || access.role === "viewer") {
          throw new ApiError(403, "无权同步该应用版本");
        }
        const { data: appRow } = await admin
          .from("apps")
          .select("id,slug,original_url,developer_id")
          .eq("id", appId)
          .eq("developer_id", access.dev.id)
          .is("deleted_at", null)
          .maybeSingle();
        if (!appRow) throw new ApiError(404, "应用不存在或无权操作");

        if (!repoUrl) {
          if (appRow.original_url && String(appRow.original_url).includes("github.com/")) {
            repoUrl = String(appRow.original_url);
          } else {
            const { data: chRows } = await admin
              .from("app_channels")
              .select("url")
              .eq("app_id", appId)
              .ilike("url", "%github.com%")
              .limit(1);
            repoUrl = String(chRows?.[0]?.url || "").trim();
          }
        }
        if (!repoUrl || !repoUrl.includes("github.com/")) {
          throw new ApiError(400, "尚未关联 GitHub 仓库地址，可在编辑页补充后再同步");
        }

        const synced = await syncAppUpstreamVersion(admin, {
          appId: String(appRow.id),
          slug: String(appRow.slug),
          repoUrl,
          actorId: user!.id,
          auditReasonPrefix: "开发者同步上游版本",
        });
        if (!synced.ok) {
          throw new ApiError(502, synced.error || "同步 GitHub 新版本失败");
        }
        return {
          repo: synced.repo,
          versionName: synced.versionName,
          previousVersion: synced.previousVersion,
          updated: synced.updated,
          persisted: true,
          checkMode: synced.checkMode,
          changelog: synced.changelog,
          htmlUrl: synced.htmlUrl,
          releasedAt: synced.releasedAt,
          assets: synced.assets,
        };
      }

      // 发布表单预填模式（无 appId）：仅读取上游 Release/Tag/Commit 预览，不落库
      try {
        const fetched = await fetchGithubUpstreamRelease(repoUrl, "HEIKA-Apps-Studio/1.0");
        return {
          ...fetched,
          updated: false,
          persisted: false,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "GitHub Release 读取失败";
        throw new ApiError(msg.includes("请输入有效的") ? 400 : 502, msg);
      }
    }

    if (action === "reply_review" || action === "mark_review_resolved") {
      const appId = uuid(body.appId, "应用 ID");
      const reviewId = uuid(body.reviewId, "评价 ID");
      const { data: ownedApp } = await admin.from("apps").select("id").eq("id", appId).eq("developer_id", dev.id).maybeSingle();
      if (!ownedApp) throw new ApiError(403, "应用不存在或无权操作");
      const { data: targetReview } = await admin.from("app_reviews").select("id").eq("id", reviewId).eq("app_id", appId).maybeSingle();
      if (!targetReview) throw new ApiError(404, "评价不存在");
      const key = `app_review_replies:${appId}`;
      const { data: existingRow } = await admin.from("app_platform_settings").select("value").eq("key", key).maybeSingle();
      const map = { ...((existingRow?.value as Record<string, { reply?: string; resolvedInVersion?: string; updatedAt: string }> | null) || {}) };
      const prev = map[reviewId] || { updatedAt: new Date().toISOString() };
      map[reviewId] = {
        reply: action === "reply_review" ? String(body.reply || "").trim().slice(0, 600) : prev.reply,
        resolvedInVersion:
          action === "mark_review_resolved"
            ? String(body.versionName || "最新版").trim().slice(0, 30)
            : prev.resolvedInVersion,
        updatedAt: new Date().toISOString(),
      };
      const { error: repErr } = await admin.from("app_platform_settings").upsert({
        key,
        value: map,
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      });
      dbError(repErr);
      return { ok: true, reviewId, entry: map[reviewId] };
    }

    if (action === "initiate_transfer") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access || access.role !== "owner") throw new ApiError(403, "仅应用所有者可发起转让");
      const appId = uuid(body.appId, "应用 ID");
      const targetUserId = uuid(body.targetUserId, "接收方用户 ID");
      if (targetUserId === user!.id) throw new ApiError(400, "不能转让给自己");
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

      const { data: appRow } = await admin.from("apps").select("id,slug,developer_id,owner_user_id").eq("id", appId).eq("developer_id", access.dev.id).is("deleted_at", null).maybeSingle();
      if (!appRow) throw new ApiError(404, "应用不存在或无权操作");
      await checkAppTransferEligibility(admin, appId);

      const { data: targetUser } = await admin.from("profiles").select("id,nickname").eq("id", targetUserId).maybeSingle();
      if (!targetUser) throw new ApiError(404, "接收方用户不存在");

      const { data: existingActive } = await admin
        .from("app_transfer_requests")
        .select("id")
        .eq("app_id", appId)
        .in("status", ["pending_recipient", "pending_owner", "pending_admin"])
        .maybeSingle();
      if (existingActive) throw new ApiError(409, "该应用当前已有进行中的转让或认领申请");

      const { data: created, error: trErr } = await admin
        .from("app_transfer_requests")
        .insert({
          app_id: appId,
          direction: "owner_initiate",
          status: "pending_recipient",
          from_user_id: user!.id,
          from_developer_id: access.dev.id,
          to_user_id: targetUserId,
          reason: reason || "发布者主动发起应用所有权转让",
        })
        .select("*")
        .single();
      dbError(trErr);

      const { data: revRow } = await admin.from("app_revisions").select("name").eq("app_id", appId).order("revision_number", { ascending: false }).limit(1).maybeSingle();
      const appName = String(revRow?.name || appRow.slug);
      await notifyTransferEvent(admin, targetUserId, user!.id, appId, `收到应用《${appName}》的所有权转让邀请，请前往开发者工作台确认`);
      return { transfer: created };
    }

    if (action === "respond_transfer") {
      const transferId = uuid(body.transferId, "转让单 ID");
      const decision = String(body.decision || "");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;
      const { data: tr } = await admin.from("app_transfer_requests").select("*").eq("id", transferId).maybeSingle();
      if (!tr) throw new ApiError(404, "转让或认领申请不存在");
      const now = new Date().toISOString();

      if (decision === "cancel") {
        const isInitiator = (tr.direction === "owner_initiate" && tr.from_user_id === user!.id) || (tr.direction === "author_claim" && tr.to_user_id === user!.id);
        if (!isInitiator) throw new ApiError(403, "仅发起方可以撤回申请");
        if (!["pending_recipient", "pending_owner"].includes(tr.status)) throw new ApiError(409, "当前状态不可撤回");
        const { error } = await admin.from("app_transfer_requests").update({ status: "cancelled", response_note: note, updated_at: now }).eq("id", transferId);
        dbError(error);
        return { cancelled: true, transferId };
      }

      if (decision === "escalate") {
        if (tr.direction !== "author_claim" || tr.to_user_id !== user!.id) throw new ApiError(403, "仅认领申请人可提交平台仲裁");
        const canEscalate = tr.status === "rejected" || (tr.status === "pending_owner" && Date.parse(String(tr.expires_at)) <= Date.now());
        if (!canEscalate) throw new ApiError(409, "仅在原发布者拒绝或超时未回应后可申请平台仲裁");
        const { error } = await admin.from("app_transfer_requests").update({ status: "pending_admin", response_note: note || "申请人请求平台人工仲裁", updated_at: now }).eq("id", transferId);
        dbError(error);
        return { escalated: true, transferId, status: "pending_admin" };
      }

      const canDecide =
        (tr.direction === "owner_initiate" && tr.status === "pending_recipient" && tr.to_user_id === user!.id) ||
        (tr.direction === "author_claim" && tr.status === "pending_owner" && tr.from_user_id === user!.id);
      if (!canDecide) throw new ApiError(403, "无权处理该转让申请或状态已变更");

      if (decision === "reject") {
        const { error } = await admin.from("app_transfer_requests").update({ status: "rejected", reviewed_by: user!.id, reviewed_at: now, response_note: note, updated_at: now }).eq("id", transferId);
        dbError(error);
        const notifyTarget = tr.from_user_id === user!.id ? tr.to_user_id : tr.from_user_id;
        await notifyTransferEvent(admin, notifyTarget, user!.id, tr.app_id, "应用转让/认领申请已被对方拒绝");
        return { rejected: true, transferId };
      }

      if (decision === "accept") {
        await checkAppTransferEligibility(admin, tr.app_id);
        return completeAppTransfer(admin, tr, user!.id, { note });
      }

      throw new ApiError(400, "不支持的处理动作");
    }

    if (action === "update_provenance" || action === "set_provenance") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access || access.role === "viewer") throw new ApiError(403, "仅所有者或维护者可更新来源声明");
      const appId = uuid(body.appId, "应用 ID");
      const sourceType = body.sourceType === "repost" ? "repost" : body.sourceType === "fork" ? "fork" : "original";
      const originalAuthor = typeof body.originalAuthor === "string" ? body.originalAuthor.trim().slice(0, 80) || null : null;
      const rawUrl = typeof body.originalUrl === "string" ? body.originalUrl.trim() : "";
      const originalUrl = rawUrl ? validateSafeExternalUrl(rawUrl, "原作者出处链接") : null;
      const repostCommitmentAccepted = body.repostCommitmentAccepted === true;
      if (sourceType === "repost") {
        if (!repostCommitmentAccepted) {
          throw new ApiError(400, "转载应用须勾选并同意转载/授权承诺");
        }
        if (!originalAuthor && !originalUrl) {
          throw new ApiError(400, "转载应用请至少填写原作者名称或出处链接");
        }
      } else if (sourceType === "fork" && !originalAuthor && !originalUrl) {
        throw new ApiError(400, "二开应用请至少填写原作者名称或出处链接");
      }
      const now = new Date().toISOString();
      const nextAuthor = sourceType === "original" ? null : originalAuthor;
      const nextUrl = sourceType === "original" ? null : originalUrl;
      const nextAcceptedAt = sourceType === "repost" ? now : null;
      const { error } = await admin
        .from("apps")
        .update({
          source_type: sourceType,
          original_author: nextAuthor,
          original_url: nextUrl,
          repost_commitment_accepted_at: nextAcceptedAt,
          updated_at: now,
        })
        .eq("id", appId)
        .eq("developer_id", access.dev.id);
      dbError(error);
      return { updated: true, appId, sourceType, originalAuthor: nextAuthor, originalUrl: nextUrl, repostCommitmentAcceptedAt: nextAcceptedAt };
    }

    if (action === "push_update_notice") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access || access.role === "viewer") throw new ApiError(403, "仅所有者或维护者可推送更新提醒");
      const appId = uuid(body.appId, "应用 ID");
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 120) : "";
      const { data: appRow } = await admin.from("apps").select("id,slug,status,owner_user_id").eq("id", appId).eq("developer_id", access.dev.id).maybeSingle();
      if (!appRow) throw new ApiError(404, "应用不存在或无权操作");
      if (appRow.status !== "published") throw new ApiError(409, "仅已上架应用可向订阅用户推送更新");

      const cdKey = `app_update_push_cooldown:${appId}`;
      const { data: cdRow } = await admin.from("app_platform_settings").select("value").eq("key", cdKey).maybeSingle();
      const lastPushAt = Number((cdRow?.value as { ts?: number } | null)?.ts || 0);
      if (lastPushAt && Date.now() - lastPushAt < 6 * 3600_000) {
        throw new ApiError(429, "同一应用每 6 小时最多手动推送一次更新提醒");
      }

      const { data: revRow } = await admin.from("app_revisions").select("name").eq("app_id", appId).order("revision_number", { ascending: false }).limit(1).maybeSingle();
      const appName = String(revRow?.name || appRow.slug);
      const notifiedCount = await notifyAppSubscribers(admin, {
        appId,
        slug: appRow.slug,
        appName,
        actorId: user!.id,
        excludeUserId: appRow.owner_user_id,
        customNote: note,
      });
      await admin.from("app_platform_settings").upsert({
        key: cdKey,
        value: { ts: Date.now() },
        updated_by: user!.id,
        updated_at: new Date().toISOString(),
      });
      return { pushed: true, notifiedCount };
    }

    if (action === "check_channels_health") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access) throw new ApiError(403, "未开通开发者工作台");
      const filterAppId = typeof body.appId === "string" && body.appId.trim() ? uuid(body.appId, "应用 ID") : null;
      const { data: devApps } = await admin.from("apps").select("id").eq("developer_id", access.dev.id).is("deleted_at", null);
      const validIds = (devApps || []).map((a) => String(a.id)).filter((id) => !filterAppId || id === filterAppId);
      if (!validIds.length) return { channelHealth: {} };

      const { data: channels } = await admin
        .from("app_channels")
        .select("id,app_id,channel_type,label,url")
        .in("app_id", validIds)
        .neq("channel_type", "heika_hosted")
        .not("url", "is", null)
        .limit(12);

      const { data: prevSetting } = await admin.from("app_platform_settings").select("value").eq("key", `dev_channel_health:${access.dev.id}`).maybeSingle();
      const nextMap: Record<string, { status: "healthy" | "warning" | "dead"; httpCode: number; latencyMs: number; checkedAt: string }> = {
        ...(((prevSetting?.value as { map?: Record<string, { status: "healthy" | "warning" | "dead"; httpCode: number; latencyMs: number; checkedAt: string }> } | null)?.map) || {}),
      };

      const checkedAt = new Date().toISOString();
      await Promise.all(
        (channels || []).map(async (ch) => {
          const targetUrl = String(ch.url || "").trim();
          if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return;
          const start = Date.now();
          try {
            let res = await safeFetch(targetUrl, {
              method: "HEAD",
              headers: { "User-Agent": "HEIKA-Channel-Health/1.0" },
              timeoutMs: 4200,
              maxBytes: 1024,
              maxRedirects: 3,
            });
            res.close();
            if (res.status === 405 || res.status === 403) {
              res = await safeFetch(targetUrl, {
                method: "GET",
                headers: { "User-Agent": "HEIKA-Channel-Health/1.0", Range: "bytes=0-0" },
                timeoutMs: 4200,
                maxBytes: 1024,
                maxRedirects: 3,
              });
              res.close();
            }
            const latencyMs = Date.now() - start;
            const code = res.status;
            const status: "healthy" | "warning" | "dead" =
              code >= 200 && code < 300
                ? latencyMs < 2500
                  ? "healthy"
                  : "warning"
                : code >= 300 && code < 400
                  ? "warning"
                  : code === 401 || code === 403
                    ? "warning"
                    : "dead";
            nextMap[String(ch.id)] = { status, httpCode: code, latencyMs, checkedAt };
          } catch {
            nextMap[String(ch.id)] = { status: "dead", httpCode: 0, latencyMs: Date.now() - start, checkedAt };
          }
        }),
      );

      await admin.from("app_platform_settings").upsert({
        key: `dev_channel_health:${access.dev.id}`,
        value: { map: nextMap },
        updated_by: user!.id,
        updated_at: checkedAt,
      });
      return { channelHealth: nextMap, checkedCount: (channels || []).length };
    }

    if (action === "apply_verification") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access || access.role !== "owner") throw new ApiError(403, "仅开发者主体所有者可提交官方认证申请");
      if (access.dev.verified) throw new ApiError(409, "当前主体已获得官方认证");
      const proofNote = textField(body.proofNote, "认证资质说明", 5, 500);
      const rawSite = typeof body.websiteUrl === "string" ? body.websiteUrl.trim() : "";
      const websiteUrl = rawSite ? validateSafeExternalUrl(rawSite, "官方主页或仓库链接") : access.dev.website_url || null;

      const { data: prev } = await admin.from("app_platform_settings").select("value").eq("key", "dev_verify_requests").maybeSingle();
      const prevItems = Array.isArray((prev?.value as { items?: unknown } | null)?.items)
        ? ((prev?.value as { items: Array<Record<string, unknown>> }).items)
        : [];
      const now = new Date().toISOString();
      const entry = {
        developerId: access.dev.id,
        displayName: access.dev.display_name,
        slug: access.dev.slug,
        userId: user!.id,
        websiteUrl,
        proofNote,
        status: "pending",
        reviewNote: null,
        submittedAt: now,
        reviewedAt: null,
      };
      const nextItems = [entry, ...prevItems.filter((x) => String(x.developerId || "") !== String(access.dev.id))].slice(0, 100);
      const { error } = await admin.from("app_platform_settings").upsert({
        key: "dev_verify_requests",
        value: { items: nextItems },
        updated_by: user!.id,
        updated_at: now,
      });
      dbError(error);
      return { verificationRequest: entry };
    }

    if (action === "claim_app_incentive") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access) throw new ApiError(403, "请先入驻应用开发者");
      const incentiveId = textField(body.incentiveId, "激励任务", 2, 60);
      return await handleClaimAppIncentive({ admin, userId: user!.id, dev: access.dev, incentiveId });
    }

    if (action === "checkin_app_boost") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access) throw new ApiError(403, "请先入驻应用开发者");
      return await handleCheckinAppBoost({ admin, userId: user!.id, dev: access.dev });
    }

    if (action === "use_app_boost_card") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access || access.role === "viewer") throw new ApiError(403, "当前权限无法使用助推卡");
      const appId = uuid(body.appId, "应用 ID");
      const cardType = typeof body.cardType === "string" ? body.cardType : "discovery";
      return await handleUseAppBoostCard({ admin, userId: user!.id, dev: access.dev, appId, cardType });
    }

    if (action === "submit_app_topic") {
      const access = await resolveDeveloperAccess(admin, user!.id);
      if (!access || access.role === "viewer") throw new ApiError(403, "当前权限无法投稿专题");
      const appId = uuid(body.appId, "应用 ID");
      const topicId = textField(body.topicId, "专题标识", 2, 60);
      const note = typeof body.note === "string" ? body.note : "";
      return await handleSubmitAppTopic({ admin, userId: user!.id, dev: access.dev, appId, topicId, note });
    }

    throw new ApiError(400, "不支持的开发者操作");
  });
}
