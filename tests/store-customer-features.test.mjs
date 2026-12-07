import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { rankStoreRecommendations } from "../lib/store-recommendations.ts";
import { parseStoreRoute, storeParent, storeRoutePath } from "../lib/store-route.ts";

test("store recommendations honor explicit interests, exclusions, freshness and diversity", () => {
  const now = Date.parse("2026-12-07T00:00:00.000Z");
  const candidates = [
    { id: "hidden", categoryId: "design", creatorId: "creator-a", publishedAt: "2026-12-06T00:00:00Z", featured: true },
    { id: "relevant", categoryId: "design", creatorId: "creator-a", publishedAt: "2026-12-06T00:00:00Z", featured: false },
    { id: "same-maker-2", categoryId: "tools", creatorId: "creator-a", publishedAt: "2026-12-06T00:00:00Z", featured: true },
    { id: "same-maker-3", categoryId: "tools", creatorId: "creator-a", publishedAt: "2026-12-06T00:00:00Z", featured: true },
    { id: "different", categoryId: "tools", creatorId: "creator-b", publishedAt: "2026-12-06T00:00:00Z", featured: false },
  ];
  const result = rankStoreRecommendations(candidates, {
    categoryIds: ["design"], creatorIds: ["creator-a"], excludeIds: ["hidden"],
  }, now, 4);
  assert.equal(result[0].id, "relevant");
  assert.ok(!result.some((item) => item.id === "hidden"));
  assert.ok(result.filter((item) => item.creatorId === "creator-a").length <= 2);
  assert.ok(result.some((item) => item.creatorId === "creator-b"));
});

test("customer-features migration keeps review/report writes server-only and adds refund and variant safeguards", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261207040000_store_customer_features.sql", import.meta.url), "utf8");
  assert.match(migration, /create table if not exists public\.store_product_reviews/);
  assert.match(migration, /create table if not exists public\.store_product_reports/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on public\.store_product_reviews from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.store_product_review_summary\(uuid\) to service_role/);
  assert.match(migration, /create unique index if not exists store_product_reports_one_open_per_user_product/);
  assert.match(migration, /store_product_report_submit/);
  assert.match(migration, /v_count >= 10/);
  assert.match(migration, /evidence_paths/);
  assert.match(migration, /store_purchase_variant\(\s*p_user uuid,\s*p_product uuid,\s*p_idem text,\s*p_variant_id text/s);
  assert.match(migration, /for update/);
  assert.match(migration, /stock = case when stock is null then null else stock - 1 end/);
  assert.match(migration, /partially_refunded/);
  assert.match(migration, /store_creator_earning_adjustments/);
  assert.match(migration, /v_refund\.amount_points > v_order_remaining/);
  assert.match(migration, /v_order_remaining := v_order\.total_points - v_already_refunded/);
  assert.match(migration, /if v_refund\.amount_points = v_order_remaining then\s+update public\.store_entitlements set status = 'revoked'/s);
});

test("store API wires real filters, SKU pricing, verified reviews, reports and partial refunds", async () => {
  const api = await readFile(new URL("../app/api/v1/store/route.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../components/store/StorePage.tsx", import.meta.url), "utf8");
  assert.match(api, /\.gte\("price_points", minPrice\)/);
  assert.match(api, /\.lte\("price_points", maxPrice\)/);
  assert.match(api, /orderStatuses/);
  assert.match(api, /\.range\(from, from \+ limit - 1\)/);
  assert.match(api, /store_purchase_variant/);
  assert.match(api, /action === "review_submit"/);
  assert.match(api, /action === "product_report"/);
  assert.match(api, /p_evidence: verifiedEvidence/);
  assert.match(api, /amount_points: amountPoints, reason, request_type: requestType/);
  assert.match(ui, /action: "purchase", productId: detail\.product\.id, variantId: selectedVariant\?\.id/);
  assert.match(ui, /store-purchase-confirm-title/);
  assert.match(ui, /action: "refund_request".*amountPoints/s);
  assert.match(ui, /全部订单/);
  assert.match(ui, /订单详情/);
});

test("product media uploads validate formats and file signatures", async () => {
  const upload = await readFile(new URL("../app/api/v1/store/upload/route.ts", import.meta.url), "utf8");
  assert.match(upload, /MAX_MEDIA_VIDEO = 100 \* 1024 \* 1024/);
  assert.match(upload, /商品展示媒体只支持 JPG、PNG、WebP、MP4 或 WebM/);
  assert.match(upload, /looksLikeImage\(buffer\)/);
  assert.match(upload, /looksLikeVideo\(buffer, mime\)/);
  assert.match(upload, /createSignedUrl\(path, 604800\)/);
});

test("creator uploads use stable private object paths and existing products keep their cover and delivery files", async () => {
  const api = await readFile(new URL("../app/api/v1/store/route.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../components/store/StorePage.tsx", import.meta.url), "utf8");
  assert.match(api, /function storageObjectPath\(value: unknown, bucket: string, ownerId: string\)/);
  assert.match(api, /createSignedUrl\(path, 3600\)/);
  assert.match(api, /cover_url: isStoreCover \? signed\?\.signedUrl \?\? null : rawCover/);
  assert.match(api, /coverUrl = `store-products\/\$\{coverPath\}`/);
  assert.match(api, /const fileInput = Array\.isArray\(body\.files\) \? body\.files : Array\.isArray\(existing\?\.files\) \? existing\.files : \[\]/);
  assert.match(api, /storageObjectPath\(item\.path, "store-products", me\)/);
  assert.match(ui, /coverUrl: product\.coverPath \|\| product\.coverUrl \|\| ""/);
  assert.match(ui, /setFormFiles\(\(product\?\.files \|\| \[\]\)\.map/);
  assert.match(ui, /coverUrl: `store-products\/\$\{data\.path\.replace/);
});

test("moderation controls exist for product reviews and reports", async () => {
  const api = await readFile(new URL("../app/api/v1/admin/store/route.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../components/admin/AdminStore.tsx", import.meta.url), "utf8");
  assert.match(api, /view === "reviews"/);
  assert.match(api, /view === "reports"/);
  assert.match(api, /action === "product_review_moderate"/);
  assert.match(api, /action === "product_report_resolve"/);
  assert.match(ui, /商品评价/);
  assert.match(ui, /商品举报/);
  assert.match(ui, /查看凭证/);
  assert.match(ui, /处理完成/);
});

test("order detail route is stable and returns to the order list", () => {
  const id = "8a7d3a91-0c21-4c14-9d2e-a104bbb9e489";
  const route = parseStoreRoute(`/store/order/${id}`);
  assert.deepEqual(route, { view: "order", id });
  assert.equal(storeRoutePath(route), `/store/order/${id}`);
  assert.deepEqual(storeParent(route), { view: "orders" });
});

test("customer-features rollback refuses to discard used SKU, refund, review, report or earning data", async () => {
  const rollback = await readFile(new URL("../supabase/rollback/20261207040000_store_customer_features.sql", import.meta.url), "utf8");
  assert.match(rollback, /status = 'partially_refunded'/);
  assert.match(rollback, /snapshot \? 'variant_id'/);
  assert.match(rollback, /store_product_reviews/);
  assert.match(rollback, /store_product_reports/);
  assert.match(rollback, /store_creator_earning_adjustments/);
  assert.match(rollback, /未删除任何数据/);
  assert.match(rollback, /grant execute on function public\.store_purchase\(uuid, uuid, text\) to service_role/);
});
