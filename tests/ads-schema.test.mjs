import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const migration = readFileSync(join(root, 'supabase', 'migrations', '20261129220000_ads_l1.sql'), 'utf8');
const rollback = readFileSync(join(root, 'supabase', 'rollback', '20261129220000_ads_l1_down.sql'), 'utf8');

const TABLES = [
  'ad_advertisers',
  'ad_slots',
  'ad_campaigns',
  'ad_creatives',
  'ad_placements',
  'ad_events',
  'ad_daily_stats',
  'ad_reviews',
  'ad_invoices',
];

test('9 张广告表全部存在且全部启用 RLS', () => {
  for (const t of TABLES) {
    assert.ok(
      migration.includes(`create table if not exists public.${t}`),
      `迁移缺少 create table if not exists public.${t}`
    );
    assert.ok(
      migration.includes(`alter table public.${t} enable row level security`),
      `迁移缺少 ${t} 的 enable row level security`
    );
  }
});

test('ad_events 有 day 列与三个必需索引', () => {
  const eventsBlock = migration.split('create table if not exists public.ad_events')[1].split(');')[0];
  assert.ok(/\bday date\b/.test(eventsBlock), 'ad_events 缺少 day date 列');
  assert.ok(migration.includes('create index if not exists ad_events_day_slot_idx on public.ad_events(day, slot_code)'));
  assert.ok(migration.includes('create index if not exists ad_events_placement_occurred_idx on public.ad_events(placement_id, occurred_at)'));
  assert.ok(migration.includes('create index if not exists ad_events_user_occurred_idx on public.ad_events(user_id, occurred_at)'));
});

test('ad_invoices 有 (advertiser_id, period_start, period_end) 唯一约束', () => {
  const invoiceBlock = migration.split('create table if not exists public.ad_invoices')[1].split(');')[0];
  assert.ok(
    /unique\s*\(\s*advertiser_id\s*,\s*period_start\s*,\s*period_end\s*\)/.test(invoiceBlock),
    'ad_invoices 缺少广告主+周期唯一约束'
  );
});

test('回滚脚本 drop 集合等于迁移创建集合，且不含任何现有表', () => {
  const created = new Set(TABLES);
  const dropped = [...rollback.matchAll(/drop table if exists public\.([a-z_]+)/g)].map((m) => m[1]);
  assert.equal(dropped.length, TABLES.length, `回滚应 drop ${TABLES.length} 张表，实际 ${dropped.length}`);
  for (const t of dropped) assert.ok(created.has(t), `回滚 drop 了非本次迁移的表: ${t}`);
  const forbidden = ['profiles', 'posts', 'membership_plans', 'membership_redemptions', 'redeem_codes', 'redeem_code_batches', 'afdian_orders', 'exploration_ad_settings', 'daily_cards', 'content_events'];
  for (const t of forbidden) {
    assert.ok(!dropped.includes(t), `回滚不得 drop 现有表 ${t}`);
  }
});

test('种子包含 AD-01..AD-08，且 AD-02/AD-08 默认关闭', () => {
  for (let i = 1; i <= 8; i++) {
    const code = `AD-0${i}`;
    assert.ok(migration.includes(`'${code}'`), `种子缺少 ${code}`);
  }
  const seedRows = migration.match(/\('AD-0[268]'[^)]*\)/g) || [];
  for (const row of seedRows) {
    const code = row.match(/'(AD-0[268])'/)[1];
    if (code === 'AD-02' || code === 'AD-08') {
      assert.ok(/,false,\d+\)$/.test(row), `${code} 必须默认 enabled=false`);
    }
  }
  const ad02 = migration.match(/\('AD-02'[^)]*\)/);
  const ad08 = migration.match(/\('AD-08'[^)]*\)/);
  assert.ok(ad02 && /false/.test(ad02[0]), 'AD-02 默认关闭');
  assert.ok(ad08 && /false/.test(ad08[0]), 'AD-08 默认关闭');
});

test('迁移可重复执行：全部 if not exists / on conflict', () => {
  const createTables = migration.match(/create table public\./g) || [];
  assert.equal(createTables.length, 0, '存在不带 if not exists 的 create table');
  const createIndexes = migration.match(/create index (?!if not exists)/g) || [];
  assert.equal(createIndexes.length, 0, '存在不带 if not exists 的 create index');
  assert.ok(migration.includes('on conflict (code) do update'), '种子缺少 on conflict 幂等保护');
});

test('兼容性与安全：不删除 exploration_ad_settings；敏感表不对 authenticated 开放；anon 无策略', () => {
  assert.ok(!/drop table[^;]*exploration_ad_settings/i.test(migration), '迁移不得删除 exploration_ad_settings');
  for (const sensitive of ['ad_events', 'ad_invoices', 'ad_advertisers']) {
    const authPolicy = new RegExp(`create policy ${sensitive}_[a-z_]*\\s+on public\\.${sensitive} for select to authenticated`);
    assert.ok(!authPolicy.test(migration), `${sensitive} 不得对 authenticated 开放只读`);
  }
  assert.ok(!/to anon\b/.test(migration), '不得给 anon 建任何策略');
  for (const t of TABLES) {
    assert.ok(migration.includes(`create policy ${t}_service_role on public.${t} to service_role`), `${t} 缺少 service_role 全权策略`);
  }
});
