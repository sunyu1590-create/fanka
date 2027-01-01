import { NextRequest } from "next/server";
import { context, dbError, respond } from "@/lib/server/api";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type AfdianRow = {
  id: string; provider_order_id: string; tier: string; duration_days: number;
  amount_cents: number; currency: string; status: string; failure_reason: string | null; created_at: string;
};
type RedemptionRow = {
  tier: string; duration_days: number; activation_state: string;
  starts_at: string | null; expires_at: string | null; created_at: string;
};
type AlipayRow = {
  out_trade_no: string; trade_no: string | null; tier: string; duration_days: number;
  amount_cents: number; currency: string; status: string; paid_at: string | null; created_at: string;
};

const afdianStatusLabel: Record<string, string> = {
  pending: "待核验", verified: "已核验", invalid: "无效", refunded: "已退款",
};
const alipayStatusLabel: Record<string, string> = {
  pending: "待支付", paid: "已支付", closed: "已关闭", refunded: "已退款",
};

export async function GET(req: NextRequest) {
  return respond(async () => {
    const { db, user } = await context(req);
    const [orders, redemptions, alipayRes] = await Promise.all([
      db.from("afdian_orders")
        .select("id,provider_order_id,tier,duration_days,amount_cents,currency,status,failure_reason,created_at")
        .eq("user_id", user!.id).order("created_at", { ascending: false }).limit(50),
      db.from("membership_redemptions")
        .select("tier,duration_days,activation_state,starts_at,expires_at,created_at")
        .eq("user_id", user!.id).order("created_at", { ascending: false }).limit(50),
      db.from("alipay_orders")
        .select("out_trade_no,trade_no,tier,duration_days,amount_cents,currency,status,paid_at,created_at")
        .eq("user_id", user!.id).order("created_at", { ascending: false }).limit(50),
    ]);
    dbError(orders.error);
    dbError(redemptions.error);
    // 兼容尚未执行支付宝建表迁移的环境
    const alipayRows = alipayRes.error?.code === "42P01" ? [] : (alipayRes.data || []);
    if (alipayRes.error && alipayRes.error.code !== "42P01") dbError(alipayRes.error);

    const fromOrders = ((orders.data || []) as AfdianRow[]).map((row) => ({
      source: "afdian" as const,
      id: row.id,
      reference: row.provider_order_id,
      tier: row.tier,
      durationDays: row.duration_days,
      amountCents: row.amount_cents,
      currency: row.currency,
      status: row.status,
      statusLabel: afdianStatusLabel[row.status] || row.status,
      detail: row.failure_reason,
      startsAt: null as string | null,
      expiresAt: null as string | null,
      createdAt: row.created_at,
    }));
    const fromRedemptions = ((redemptions.data || []) as RedemptionRow[]).map((row, index) => ({
      source: "code" as const,
      id: `redemption-${row.created_at}-${index}`,
      reference: null,
      tier: row.tier,
      durationDays: row.duration_days,
      amountCents: null,
      currency: null,
      status: row.activation_state,
      statusLabel: row.activation_state === "queued" ? "到期后生效" : "已生效",
      detail: null,
      startsAt: row.starts_at,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));
    const fromAlipay = (alipayRows as AlipayRow[]).map((row) => ({
      source: "alipay" as const,
      id: row.out_trade_no,
      reference: row.trade_no || row.out_trade_no,
      tier: row.tier,
      durationDays: row.duration_days,
      amountCents: row.amount_cents,
      currency: row.currency,
      status: row.status,
      statusLabel: alipayStatusLabel[row.status] || row.status,
      detail: null,
      startsAt: row.paid_at,
      expiresAt: null as string | null,
      createdAt: row.created_at,
    }));
    const items = [...fromAlipay, ...fromOrders, ...fromRedemptions]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { items };
  });
}
