import { ApiError } from "./api";
import { adminClient } from "./admin-client";

/**
 * 商城服务端公共能力。
 *
 * 资金与订单只能通过数据库函数变更，本文件只做读取、配置与展示层转换；
 * 客户端永远不能传入价格、积分或余额。
 */

export type StoreSettings = {
  mode: "test" | "self" | "creator";
  realFundsEnabled: boolean;
  pointsPerYuan: number;
  exchangeVersion: number;
  platformFeeBps: number;
  settlementDays: number;
  minWithdrawPoints: number;
  minRechargeCents: number;
  maxRechargeCents: number;
};

const DEFAULTS: StoreSettings = {
  mode: "test",
  realFundsEnabled: false,
  pointsPerYuan: 100,
  exchangeVersion: 1,
  platformFeeBps: 1000,
  settlementDays: 7,
  minWithdrawPoints: 1000,
  minRechargeCents: 500,
  maxRechargeCents: 100000,
};

function jsonNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export async function storeSettings(): Promise<StoreSettings> {
  const db = adminClient();
  const { data } = await db.from("store_settings").select("key,value");
  const map = new Map((data ?? []).map((row: { key: string; value: unknown }) => [row.key, row.value]));
  const mode = map.get("mode");
  const real = map.get("real_funds_enabled");
  return {
    mode: mode === "self" || mode === "creator" ? mode : "test",
    realFundsEnabled: real === true || real === "true",
    pointsPerYuan: jsonNumber(map.get("points_per_yuan")) || DEFAULTS.pointsPerYuan,
    exchangeVersion: jsonNumber(map.get("exchange_version")) || DEFAULTS.exchangeVersion,
    platformFeeBps: jsonNumber(map.get("platform_fee_bps")) ?? DEFAULTS.platformFeeBps,
    settlementDays: jsonNumber(map.get("settlement_days")) ?? DEFAULTS.settlementDays,
    minWithdrawPoints: jsonNumber(map.get("min_withdraw_points")) || DEFAULTS.minWithdrawPoints,
    minRechargeCents: jsonNumber(map.get("min_recharge_cents")) || DEFAULTS.minRechargeCents,
    maxRechargeCents: jsonNumber(map.get("max_recharge_cents")) || DEFAULTS.maxRechargeCents,
  };
}

export async function setStoreSetting(key: string, value: unknown, actor: string) {
  const allowed = new Set([
    "mode", "real_funds_enabled", "points_per_yuan", "exchange_version", "platform_fee_bps",
    "settlement_days", "min_withdraw_points", "min_recharge_cents", "max_recharge_cents",
  ]);
  if (!allowed.has(key)) throw new ApiError(400, "不支持该配置项");
  const db = adminClient();
  const { error } = await db.from("store_settings").upsert({ key, value, updated_at: new Date().toISOString(), updated_by: actor });
  if (error) throw new ApiError(400, error.message);
}

export function pointsToYuanCents(points: number, perYuan: number) {
  if (!Number.isFinite(points) || !Number.isFinite(perYuan) || perYuan <= 0) return 0;
  return Math.round((points * 100) / perYuan);
}

export function yuanCentsToPoints(cents: number, perYuan: number) {
  if (!Number.isFinite(cents) || cents <= 0 || perYuan <= 0) return 0;
  return Math.floor((cents * perYuan) / 100);
}

/** 商品文件只在有权益时签发；返回的对象不包含 bucket 之外的私有路径。 */
export async function signedProductFiles(files: unknown, expires = 300): Promise<Array<{ name: string; size: number; mime: string; url: string | null }>> {
  const db = adminClient();
  const list = Array.isArray(files) ? files : [];
  return Promise.all(list.slice(0, 30).map(async (raw) => {
    const file = raw as { name?: string; size?: number; mime?: string; path?: string };
    const path = typeof file.path === "string" ? file.path.replace(/^\/+/, "") : "";
    let url: string | null = null;
    if (path) {
      const { data } = await db.storage.from("store-products").createSignedUrl(path, expires);
      url = data?.signedUrl ?? null;
    }
    return {
      name: typeof file.name === "string" ? file.name.slice(0, 120) : "资源文件",
      size: typeof file.size === "number" && file.size >= 0 ? file.size : 0,
      mime: typeof file.mime === "string" ? file.mime.slice(0, 80) : "application/octet-stream",
      url,
    };
  }));
}

/** 商品对外的公开字段：不返回审核备注、成本、分成等内部信息。 */
export function publicProduct(row: Record<string, unknown>) {
  const description = typeof row.description === "string" ? row.description : "";
  const preview = row.preview && typeof row.preview === "object" ? row.preview as Record<string, unknown> : {};
  return {
    id: row.id,
    creatorId: row.creator_id,
    categoryId: row.category_id,
    title: row.title,
    summary: row.summary ?? null,
    description: row.status === "on_sale" || row.preview_public === true ? description : description,
    coverUrl: row.cover_url ?? null,
    kind: row.kind,
    pricePoints: Number(row.price_points || 0),
    comparePoints: row.compare_points ?? null,
    deliveryType: row.delivery_type,
    status: row.status,
    featured: Boolean(row.featured),
    stock: row.stock ?? null,
    purchaseLimit: Number(row.purchase_limit || 1),
    version: Number(row.version || 1),
    license: row.license ?? null,
    afterSales: row.after_sales ?? null,
    updateNotes: row.update_notes ?? null,
    externalUrl: row.external_url ?? null,
    preview: {
      text: typeof preview.text === "string" ? preview.text.slice(0, 4000) : null,
      images: Array.isArray(preview.images) ? preview.images.slice(0, 6) : [],
    },
    fileCount: Array.isArray(row.files) ? row.files.length : 0,
    createdAt: row.created_at,
    publishedAt: row.published_at,
  };
}

export function orderView(row: Record<string, unknown>) {
  const items = Array.isArray(row.store_order_items) ? row.store_order_items : [];
  return {
    id: row.id,
    orderNo: row.order_no,
    status: row.status,
    subtotalPoints: Number(row.subtotal_points || 0),
    discountPoints: Number(row.discount_points || 0),
    totalPoints: Number(row.total_points || 0),
    pointsPerYuan: Number(row.points_per_yuan || 100),
    createdAt: row.created_at,
    paidAt: row.paid_at,
    deliveredAt: row.delivered_at,
    refundedAt: row.refunded_at,
    items: (items as Array<Record<string, unknown>>).map((item) => ({
      id: item.id,
      productId: item.product_id,
      title: item.title,
      pricePoints: Number(item.price_points || 0),
      quantity: Number(item.quantity || 1),
      snapshot: item.snapshot ?? {},
      deliveryStatus: (item.store_delivery_tasks as Array<{ status?: string }> | undefined)?.[0]?.status ?? null,
    })),
  };
}

export function ledgerView(row: Record<string, unknown>) {
  return {
    id: row.id,
    bucket: row.bucket,
    delta: Number(row.delta || 0),
    balanceAfter: Number(row.balance_after || 0),
    kind: row.kind,
    refType: row.ref_type,
    refId: row.ref_id,
    note: row.note,
    createdAt: row.created_at,
  };
}
