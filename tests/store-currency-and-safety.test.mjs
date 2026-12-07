import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseYuanToCents, pointsToYuanCents, StoreCurrencyError, yuanCentsToPoints } from "../lib/store-currency.ts";

test("new store currency maps exact yuan amounts to whole Blackcard coins", () => {
  for (const yuan of [1, 10, 100]) {
    const cents = parseYuanToCents(yuan);
    assert.equal(yuanCentsToPoints(cents, 1), yuan);
    assert.equal(pointsToYuanCents(yuan, 1), cents);
  }
});

test("currency conversion preserves the legacy rate and refuses silent under-credit", () => {
  assert.equal(yuanCentsToPoints(100, 100), 100);
  assert.equal(pointsToYuanCents(100, 100), 100);
  assert.throws(() => yuanCentsToPoints(199, 1), StoreCurrencyError);
  assert.throws(() => parseYuanToCents("1.001"), StoreCurrencyError);
  assert.throws(() => parseYuanToCents("NaN"), StoreCurrencyError);
});

test("store currency migration blocks changes when legacy commerce assets exist", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261207030000_store_currency_v2.sql", import.meta.url), "utf8");
  assert.match(migration, /exists \(select 1 from public\.store_products\)/);
  assert.match(migration, /exists \(select 1 from public\.store_ledger\)/);
  assert.match(migration, /检测到商品或交易资产，未修改任何余额/);
  assert.match(migration, /currency_v2_rollback_backup/);
  assert.match(migration, /points_per_yuan', '1'::jsonb/);
  assert.match(migration, /exchange_version', '2'::jsonb/);
});

test("manual recharge creation and credit are one idempotent server transaction", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261207020000_store_transaction_safety.sql", import.meta.url), "utf8");
  const api = await readFile(new URL("../app/api/v1/admin/store/route.ts", import.meta.url), "utf8");
  assert.match(migration, /create or replace function public\.store_manual_recharge_approve/);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\('manual-recharge:'/);
  assert.match(migration, /perform public\.store_recharge_approve\(v_row\.id, p_admin, p_reason\)/);
  assert.match(migration, /honor the original\s+-- immutable recharge snapshot/);
  assert.doesNotMatch(migration, /v_row\.points\s*<>/);
  assert.match(migration, /grant execute on function public\.store_manual_recharge_approve[\s\S]*to service_role/);
  assert.match(api, /rpc\("store_manual_recharge_approve"/);
  assert.doesNotMatch(api, /from\("store_recharge_orders"\)\.insert\([\s\S]{0,500}store_recharge_approve/);
});

test("recharge and refund review cannot report success after a concurrent state change", async () => {
  const api = await readFile(new URL("../app/api/v1/admin/store/route.ts", import.meta.url), "utf8");
  assert.match(api, /\.in\("status", \["submitted", "need_more"\]\)\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(api, /充值单状态已变化/);
  assert.match(api, /\.eq\("status", "pending"\)\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(api, /退款单状态已变化/);
});

test("exchange rate and version are immutable in administrator settings", async () => {
  const api = await readFile(new URL("../app/api/v1/admin/store/route.ts", import.meta.url), "utf8");
  const helper = await readFile(new URL("../lib/server/store.ts", import.meta.url), "utf8");
  const ui = await readFile(new URL("../components/admin/AdminStore.tsx", import.meta.url), "utf8");
  assert.match(api, /points_per_yuan.*pointsPerYuan.*exchange_version.*exchangeVersion/);
  assert.doesNotMatch(helper, /"points_per_yuan", "exchange_version"/);
  assert.match(ui, /pointsPerYuan.*固定/);
  assert.match(ui, /SETTING_API_KEYS/);
});

test("store UI reflects the active server currency version and formats yuan through integer fen", async () => {
  const ui = await readFile(new URL("../components/store/StorePage.tsx", import.meta.url), "utf8");
  const admin = await readFile(new URL("../components/admin/AdminStore.tsx", import.meta.url), "utf8");
  assert.match(ui, /function exchangeRuleText\(settings/);
  assert.match(ui, /当前历史规则 v\$\{settings\.exchangeVersion/);
  assert.match(ui, /pointsToYuanCents\(detailPricePoints, pointsPerYuan\)/);
  assert.match(ui, /pointsToYuanCents\(wallet\?\.total \|\| 0, pointsPerYuan\)/);
  assert.doesNotMatch(ui, /¥1 = 1 黑卡币/);
  assert.match(admin, /当前规则 v\$\{num\(configuredSettings\.exchangeVersion\) \|\| 1\}/);
});

test("financial SECURITY DEFINER RPCs are server-role only before data guards run", async () => {
  const security = await readFile(new URL("../supabase/migrations/20261207010000_store_rpc_security.sql", import.meta.url), "utf8");
  for (const fn of ["store_wallet_apply", "store_purchase", "store_recharge_approve", "store_release_earnings", "store_refund_complete", "store_withdraw_request", "store_withdraw_settle"]) {
    assert.match(security, new RegExp(`revoke all on function public\\.${fn}\\(`));
  }
  assert.match(security, /to service_role/);
});
