import { NextRequest, NextResponse } from "next/server";
import { dbError, respond } from "@/lib/server/api";
import { adminClient } from "@/lib/server/admin-client";
import { requireAdmin } from "@/lib/server/require-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type OrderRow = {
  out_trade_no: string;
  trade_no: string | null;
  user_id: string;
  tier: "plus" | "pro";
  duration_days: number;
  amount_cents: number;
  refunded_cents: number;
  currency: string;
  subject: string;
  app_id: string;
  environment: "sandbox" | "production";
  status: "pending" | "paid" | "closed" | "refunded";
  trade_status: string | null;
  paid_at: string | null;
  closed_at: string | null;
  last_queried_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

type ProfileBrief = { id: string; nickname: string | null; membership_tier: string | null };

const ALLOWED_STATUSES = new Set(["pending", "paid", "closed", "refunded"]);
const ALLOWED_TIERS = new Set(["plus", "pro"]);

function beijingDateParts(ms = Date.now()) {
  const shifted = new Date(ms + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const todayStartUtcMs = Date.UTC(year, month, day) - 8 * 60 * 60 * 1000;
  const monthStartUtcMs = Date.UTC(year, month, 1) - 8 * 60 * 60 * 1000;
  return { todayStartUtcMs, monthStartUtcMs };
}

function parseDateBound(raw: string | null, endOfDay: boolean): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [y, m, d] = trimmed.split("-").map(Number);
  const utcMs = Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0) - 8 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function beijingTimeText(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms + 8 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const wantCsv = searchParams.get("export") === "csv";

  const handler = async () => {
    await requireAdmin(req);
    const admin = adminClient();

    const status = (searchParams.get("status") || "all").trim();
    const tier = (searchParams.get("tier") || "all").trim();
    const q = (searchParams.get("q") || "").trim().slice(0, 80);
    const issueOnly = searchParams.get("issueOnly") === "1";
    const fromIso = parseDateBound(searchParams.get("from"), false);
    const toIso = parseDateBound(searchParams.get("to"), true);
    const rawLimit = Number(searchParams.get("limit") || (wantCsv ? 1000 : 60));
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), wantCsv ? 2000 : 200) : 60;

    // 统计面板（全量轻量聚合，不依赖当前列表分页）
    const statsRes = await admin
      .from("alipay_orders")
      .select("status,amount_cents,refunded_cents,paid_at,created_at,last_error")
      .order("created_at", { ascending: false })
      .limit(5000);
    dbError(statsRes.error);

    const { todayStartUtcMs, monthStartUtcMs } = beijingDateParts();
    let todayRevenueCents = 0;
    let monthRevenueCents = 0;
    let totalRevenueCents = 0;
    let refundedCents = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let closedCount = 0;
    let issueCount = 0;

    for (const row of (statsRes.data || []) as Array<{
      status: string;
      amount_cents: number;
      refunded_cents: number;
      paid_at: string | null;
      created_at: string;
      last_error: string | null;
    }>) {
      const amt = Number(row.amount_cents || 0);
      const ref = Number(row.refunded_cents || 0);
      refundedCents += ref;
      if (row.last_error) issueCount += 1;

      if (row.status === "paid" || row.status === "refunded") {
        const net = Math.max(0, amt - ref);
        totalRevenueCents += net;
        if (row.status === "paid") paidCount += 1;
        const ts = Date.parse(row.paid_at || row.created_at);
        if (!Number.isNaN(ts)) {
          if (ts >= monthStartUtcMs) monthRevenueCents += net;
          if (ts >= todayStartUtcMs) todayRevenueCents += net;
        }
      } else if (row.status === "pending") {
        pendingCount += 1;
      } else if (row.status === "closed") {
        closedCount += 1;
      }
    }

    // 昵称搜索先查 profiles ID
    let matchedUserIds: string[] | null = null;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
    if (q && !isUuid) {
      const profSearch = await admin
        .from("profiles")
        .select("id")
        .ilike("nickname", `%${q}%`)
        .limit(50);
      dbError(profSearch.error);
      matchedUserIds = ((profSearch.data || []) as Array<{ id: string }>).map((p) => p.id);
    }

    let query = admin
      .from("alipay_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (ALLOWED_STATUSES.has(status)) query = query.eq("status", status);
    if (ALLOWED_TIERS.has(tier)) query = query.eq("tier", tier);
    if (issueOnly) query = query.not("last_error", "is", null);
    if (fromIso) query = query.gte("created_at", fromIso);
    if (toIso) query = query.lte("created_at", toIso);

    if (q) {
      const safe = q.replace(/[,()*]/g, "").trim();
      if (isUuid) {
        query = query.eq("user_id", safe);
      } else if (safe) {
        const filters = [`out_trade_no.ilike.%${safe}%`, `trade_no.ilike.%${safe}%`];
        if (matchedUserIds && matchedUserIds.length) {
          filters.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(filters.join(","));
      }
    }

    const listRes = await query;
    dbError(listRes.error);
    const rows = (listRes.data || []) as OrderRow[];

    const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
    const profileMap = new Map<string, ProfileBrief>();
    if (userIds.length) {
      const profRes = await admin
        .from("profiles")
        .select("id,nickname,membership_tier")
        .in("id", userIds);
      dbError(profRes.error);
      for (const p of (profRes.data || []) as ProfileBrief[]) {
        profileMap.set(p.id, p);
      }
    }

    const items = rows.map((row) => {
      const profile = profileMap.get(row.user_id);
      return {
        ...row,
        user_nickname: profile?.nickname || "探索者",
        user_current_tier: profile?.membership_tier || "free",
      };
    });

    if (wantCsv) {
      const header = ["商户订单号", "支付宝交易号", "用户昵称", "用户ID", "套餐", "天数", "金额(元)", "已退款(元)", "净收入(元)", "状态", "交易状态", "环境", "创建时间(北京时间)", "支付时间(北京时间)", "最后错误"];
      const lines = [header.map(csvCell).join(",")];
      for (const item of items) {
        const netCents = item.status === "paid" || item.status === "refunded" ? Math.max(0, item.amount_cents - item.refunded_cents) : 0;
        lines.push([
          item.out_trade_no,
          item.trade_no || "",
          item.user_nickname,
          item.user_id,
          item.tier.toUpperCase(),
          item.duration_days,
          (item.amount_cents / 100).toFixed(2),
          (item.refunded_cents / 100).toFixed(2),
          (netCents / 100).toFixed(2),
          item.status,
          item.trade_status || "",
          item.environment,
          beijingTimeText(item.created_at),
          beijingTimeText(item.paid_at),
          item.last_error || "",
        ].map(csvCell).join(","));
      }
      return { csv: `\uFEFF${lines.join("\r\n")}` };
    }

    return {
      stats: {
        todayRevenueCents,
        monthRevenueCents,
        totalRevenueCents,
        refundedCents,
        paidCount,
        pendingCount,
        closedCount,
        issueCount,
      },
      items,
    };
  };

  if (wantCsv) {
    try {
      const data = await handler();
      const stamp = beijingTimeText(new Date().toISOString()).slice(0, 10);
      return new NextResponse(data.csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="heika-alipay-orders-${stamp}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      const status = typeof (err as { status?: number })?.status === "number" ? (err as { status: number }).status : 500;
      const message = err instanceof Error ? err.message : "导出失败";
      return NextResponse.json({ error: message }, { status });
    }
  }

  return respond(handler);
}
