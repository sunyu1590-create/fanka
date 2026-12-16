import { NextRequest } from "next/server";
import { ApiError, context, dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { shanghaiDayStartIso } from "@/lib/server/email-stats";

function maskEmail(email: string) {
  if (!email) return "";
  const [local, domain] = email.split("@");
  if (!domain) return email.slice(0, 2) + "***";
  const visible = local.length <= 2 ? local[0] || "*" : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const { data: actor, error: actorError } = await db.from("profiles").select("role").eq("id", user!.id).single();
    dbError(actorError);
    if (actor?.role !== "admin") throw new ApiError(403, "需要管理员权限");

    const params = req.nextUrl.searchParams;
    const query = (params.get("query") || "").trim().replace(/[%,_]/g, "").slice(0, 64);
    const roleFilter = params.get("role") || "all";
    const tierFilter = params.get("tier") || "all";
    const statusFilter = params.get("status") || "all";
    const page = Math.max(1, Math.min(200, Number(params.get("page")) || 1));
    const limit = Math.max(1, Math.min(50, Number(params.get("limit")) || 20));
    const offset = (page - 1) * limit;

    const admin = adminClient();

    let restrictedUserIds: string[] | null = null;
    if (statusFilter === "restricted") {
      const { data: activeRestr, error: restrErr } = await admin
        .from("community_restrictions")
        .select("user_id,restricted_until")
        .eq("active", true);
      dbError(restrErr);
      const now = Date.now();
      restrictedUserIds = (activeRestr || [])
        .filter((r) => !r.restricted_until || Date.parse(r.restricted_until) > now)
        .map((r) => r.user_id);
      if (!restrictedUserIds.length) {
        return {
          items: [],
          total: 0,
          page,
          limit,
          stats: { total: 0, admins: 0, plus: 0, pro: 0, restricted: 0 },
        };
      }
    }

    let request = admin
      .from("profiles")
      .select("id,nickname,bio,avatar_url,role,membership_tier,created_at,role_updated_at", { count: "exact" })
      .order("created_at", { ascending: false });

    if (roleFilter !== "all" && ["member", "reviewer", "content_manager", "admin"].includes(roleFilter)) {
      request = request.eq("role", roleFilter);
    }
    if (tierFilter !== "all" && ["free", "plus", "pro"].includes(tierFilter)) {
      request = request.eq("membership_tier", tierFilter);
    }
    if (restrictedUserIds) {
      request = request.in("id", restrictedUserIds);
    }
    if (query) {
      if (/^[0-9a-f-]{36}$/i.test(query)) {
        request = request.eq("id", query);
      } else {
        request = request.ilike("nickname", `%${query}%`);
      }
    }

    const [{ data, error, count }, statsTotal, statsAdmins, statsPlus, statsPro, statsRestricted] = await Promise.all([
      request.range(offset, offset + limit - 1),
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin.from("profiles").select("id", { count: "exact", head: true }).in("role", ["admin", "content_manager", "reviewer"]),
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("membership_tier", "plus"),
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("membership_tier", "pro"),
      admin.from("community_restrictions").select("user_id", { count: "exact", head: true }).eq("active", true),
    ]);
    dbError(error);

    const rows = data || [];
    const ids = rows.map((row) => row.id);
    const authAdmin = admin.auth.admin;

    const [emails, restrictions, memberships, phones] = await Promise.all([
      Promise.all(rows.map(async (row) => {
        const result = await authAdmin.getUserById(row.id);
        if (result.error) return [row.id, ""] as const;
        return [row.id, result.data.user?.email || ""] as const;
      })),
      ids.length
        ? admin.from("community_restrictions").select("user_id,active,restricted_until,reason,updated_at").in("user_id", ids)
        : Promise.resolve({ data: [], error: null }),
      ids.length
        ? admin.from("user_memberships").select("user_id,tier,starts_at,expires_at,is_permanent,pending_tier,pending_days,source").in("user_id", ids)
        : Promise.resolve({ data: [], error: null }),
      ids.length
        ? admin.from("account_phones").select("user_id,phone").in("user_id", ids)
        : Promise.resolve({ data: [], error: null }),
    ]);
    dbError(restrictions.error);
    dbError(memberships.error);
    dbError(phones.error);

    const emailById = new Map(emails);
    const phoneByUser = new Map((phones.data || []).map((item) => [item.user_id, item.phone]));
    const realEmails = [...new Set(emails.map(([, value]) => value.toLowerCase()).filter(Boolean))];
    const todayEmailRes = realEmails.length
      ? await admin
          .from("email_verification_codes")
          .select("email")
          .in("email", realEmails)
          .gte("created_at", shanghaiDayStartIso())
      : { data: [], error: null };
    dbError(todayEmailRes.error);
    const todayEmailCount = new Map<string, number>();
    for (const item of todayEmailRes.data || []) {
      const key = String((item as { email?: string }).email || "").toLowerCase();
      if (key) todayEmailCount.set(key, (todayEmailCount.get(key) || 0) + 1);
    }
    const byUser = new Map((restrictions.data || []).map((item) => [item.user_id, item]));
    const membershipByUser = new Map((memberships.data || []).map((item) => [item.user_id, item]));

    return {
      items: rows.map((row) => {
        const rawEmail = emailById.get(row.id) || "";
        const m = membershipByUser.get(row.id) || null;
        return {
          ...row,
          email: maskEmail(rawEmail),
          email_masked: maskEmail(rawEmail),
          phone: phoneByUser.get(row.id) || null,
          today_emails: rawEmail ? todayEmailCount.get(rawEmail.toLowerCase()) || 0 : 0,
          community_restriction: byUser.get(row.id) || null,
          membership: m,
        };
      }),
      total: count || 0,
      page,
      limit,
      stats: {
        total: statsTotal.count || 0,
        admins: statsAdmins.count || 0,
        plus: statsPlus.count || 0,
        pro: statsPro.count || 0,
        restricted: statsRestricted.count || 0,
      },
    };
  });
}
