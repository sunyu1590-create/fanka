-- HEIKA APPS Phase 1: 底层架构、数据模型、分发渠道、文件托管安全与权限基础
-- 兼容性原则：纯增量建表与 RLS 策略，不修改或删除任何现有主平台/商城表结构；可重复执行。

create extension if not exists pgcrypto;

-- ---------- 1. 应用中心动态配置与功能开关 ----------
create table if not exists app_center_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null
);

insert into app_center_settings(key, value) values
  ('apps_enabled', 'false'::jsonb),
  ('apps_paid_enabled', 'false'::jsonb),
  ('apps_developer_enabled', 'false'::jsonb),
  ('apps_subdomain_enabled', 'false'::jsonb),
  ('apps_scanner_required', 'true'::jsonb),
  ('max_file_bytes', '104857600'::jsonb),
  ('allowed_file_extensions', '[".apk",".zip",".tar.gz",".tgz",".dmg",".exe",".msi",".appimage",".deb",".rpm",".crx",".xpi",".json",".wasm"]'::jsonb),
  ('allowed_file_mimes', '["application/vnd.android.package-archive","application/zip","application/x-zip-compressed","application/gzip","application/x-gzip","application/x-tar","application/octet-stream","application/x-msdownload","application/x-apple-diskimage","application/x-debian-package","application/json","application/wasm"]'::jsonb),
  ('per_developer_storage_bytes', '2147483648'::jsonb),
  ('daily_upload_bytes', '1073741824'::jsonb),
  ('daily_download_bytes', '10737418240'::jsonb),
  ('upload_concurrency', '3'::jsonb),
  ('download_url_ttl_seconds', '300'::jsonb)
on conflict (key) do nothing;

-- ---------- 2. 分类 ----------
create table if not exists app_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  icon text,
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into app_categories(slug, name, description, sort) values
  ('ai-agents', 'AI Agent', '自主智能体、多步骤工作流与助手工具', 10),
  ('local-ai', '本地 AI', '本地模型运行、推理前端与隐私计算工具', 20),
  ('dev-tools', '开发工具', '独立开发者效率工具、CLI、SDK 与调试器', 30),
  ('open-source', '开源精品', '高质量开源软件与可自托管项目', 40),
  ('workflows', '自动化与工作流', '连接器、脚本、自动化模板与效率流', 50),
  ('browser-ext', '浏览器扩展', '轻量浏览器插件与网页增强工具', 60),
  ('mini-apps', '轻应用与小程序', '即开即用的 Web 应用与微信小程序', 70),
  ('productivity', '效率与创意', '笔记、知识管理、设计与创作工具', 80)
on conflict (slug) do nothing;

-- ---------- 3. 开发者档案与团队成员 ----------
create table if not exists app_developers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles(id) on delete restrict,
  kind text not null default 'individual' check (kind in ('individual','team')),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  slug text not null unique,
  bio text,
  avatar_url text,
  website_url text,
  contact_email text,
  verification_status text not null default 'unverified' check (verification_status in ('unverified','pending','verified','rejected','suspended')),
  auth_statement text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists app_developer_members (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null references app_developers(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner','admin','editor','viewer')),
  status text not null default 'active' check (status in ('active','invited','removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (developer_id, user_id)
);
create index if not exists app_developer_members_user_idx on app_developer_members(user_id, status);

-- ---------- 4. 应用主体与 Slug 重定向 ----------
create table if not exists apps (
  id uuid primary key default gen_random_uuid(),
  developer_id uuid not null references app_developers(id) on delete restrict,
  owner_user_id uuid not null references profiles(id) on delete restrict,
  slug text not null unique,
  name text not null check (length(trim(name)) between 1 and 80),
  subtitle text check (subtitle is null or length(trim(subtitle)) <= 160),
  description text,
  icon_url text,
  cover_url text,
  status text not null default 'draft' check (status in ('draft','pending_review','approved','rejected','published','unlisted','suspended','archived')),
  review_status text not null default 'none' check (review_status in ('none','pending','approved','rejected')),
  is_open_source boolean not null default false,
  repo_url text,
  license text,
  pricing_mode text not null default 'free' check (pricing_mode in ('free','paid_once','freemium','external','donation')),
  current_version_id uuid,
  pending_revision_id uuid,
  published_at timestamptz,
  suspended_reason text,
  deleted_at timestamptz,
  retention_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists apps_status_published_idx on apps(status, published_at desc) where deleted_at is null;
create index if not exists apps_developer_idx on apps(developer_id, status) where deleted_at is null;
create index if not exists apps_owner_idx on apps(owner_user_id, status) where deleted_at is null;

create table if not exists app_slug_redirects (
  old_slug text primary key,
  app_id uuid not null references apps(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists app_slug_redirects_app_idx on app_slug_redirects(app_id);

-- ---------- 5. 分类映射、标签与平台适配 ----------
create table if not exists app_category_map (
  app_id uuid not null references apps(id) on delete cascade,
  category_id uuid not null references app_categories(id) on delete cascade,
  primary key (app_id, category_id)
);

create table if not exists app_tags (
  app_id uuid not null references apps(id) on delete cascade,
  tag text not null check (length(trim(tag)) between 1 and 40),
  primary key (app_id, tag)
);
create index if not exists app_tags_tag_idx on app_tags(tag);

create table if not exists app_platform_compat (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  os text not null check (os in ('android','ios','windows','macos','linux','web','wechat_mini','browser_ext')),
  min_version text,
  arch text not null default 'universal' check (arch in ('universal','arm64','x86_64')),
  notes text,
  unique (app_id, os, arch)
);

-- ---------- 6. 待审修订快照与媒体资源 ----------
create table if not exists app_revisions (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete restrict,
  snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','pending_review','approved','rejected','withdrawn')),
  review_note text,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_revisions_app_status_idx on app_revisions(app_id, status, created_at desc);

create table if not exists app_media (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  revision_id uuid references app_revisions(id) on delete set null,
  kind text not null check (kind in ('icon','cover','screenshot','video')),
  storage_path text,
  external_url text,
  mime text,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  width integer,
  height integer,
  sort_order integer not null default 0,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists app_media_app_idx on app_media(app_id, sort_order);

-- ---------- 7. 版本、托管文件（隔离/扫描/短时签发）与分发渠道 ----------
create table if not exists app_versions (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  version_code integer not null check (version_code >= 1),
  version_name text not null check (length(trim(version_name)) between 1 and 60),
  changelog text,
  status text not null default 'draft' check (status in ('draft','pending_review','approved','rejected','published','recalled')),
  review_status text not null default 'none' check (review_status in ('none','pending','approved','rejected')),
  recalled_reason text,
  recalled_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (app_id, version_name)
);
create index if not exists app_versions_app_status_idx on app_versions(app_id, status, version_code desc);

create table if not exists app_hosted_files (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  version_id uuid references app_versions(id) on delete set null,
  uploader_id uuid not null references profiles(id) on delete restrict,
  bucket text not null default 'app-packages',
  object_path text not null unique,
  original_filename text not null,
  declared_mime text not null,
  detected_mime text,
  declared_size_bytes bigint not null check (declared_size_bytes > 0),
  actual_size_bytes bigint check (actual_size_bytes is null or actual_size_bytes >= 0),
  sha256 text,
  upload_status text not null default 'initiated' check (upload_status in ('initiated','uploading','uploaded','failed','expired')),
  scan_status text not null default 'pending' check (scan_status in ('pending','scanning','clean','infected','error','unavailable')),
  scan_report jsonb not null default '{}'::jsonb,
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected','recalled')),
  quarantine_until timestamptz,
  is_public_ready boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_hosted_files_app_idx on app_hosted_files(app_id, version_id);
create index if not exists app_hosted_files_uploader_idx on app_hosted_files(uploader_id, created_at desc);

create table if not exists app_channels (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  version_id uuid references app_versions(id) on delete set null,
  channel_type text not null check (channel_type in ('hosted_file','web_app','wechat_mini','github_repo','github_release','third_party_store','agent_platform','external_download')),
  os text not null default 'web' check (os in ('android','ios','windows','macos','linux','web','wechat_mini','browser_ext','universal')),
  arch text not null default 'universal' check (arch in ('universal','arm64','x86_64')),
  label text not null check (length(trim(label)) between 1 and 80),
  url text,
  hosted_file_id uuid references app_hosted_files(id) on delete set null,
  wechat_appid text,
  wechat_path text,
  priority integer not null default 100,
  availability text not null default 'active' check (availability in ('active','degraded','unavailable')),
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
  fallback_channel_id uuid references app_channels(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_channels_app_idx on app_channels(app_id, review_status, availability, priority desc);

-- ---------- 8. 帖子关联与商城商品/权益映射 ----------
create table if not exists app_post_links (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  link_kind text not null default 'mention' check (link_kind in ('official','review','tutorial','showcase','mention')),
  sort_order integer not null default 0,
  created_by uuid not null references profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (app_id, post_id)
);
create index if not exists app_post_links_post_idx on app_post_links(post_id, sort_order);

create table if not exists app_product_links (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  product_id uuid not null references store_products(id) on delete cascade,
  entitlement_scope text not null default 'full' check (entitlement_scope in ('full','pro','addon','donation')),
  valid_days integer check (valid_days is null or valid_days > 0),
  is_primary boolean not null default false,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  unique (app_id, product_id)
);
create index if not exists app_product_links_product_idx on app_product_links(product_id, status);

create table if not exists app_user_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  app_id uuid not null references apps(id) on delete cascade,
  product_id uuid references store_products(id) on delete set null,
  order_id uuid references store_orders(id) on delete set null,
  source text not null check (source in ('store_order','free_claim','admin_grant','promo')),
  status text not null default 'active' check (status in ('active','revoked','expired','refunded')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists app_user_entitlements_lookup_idx on app_user_entitlements(user_id, app_id, status);

-- ---------- 9. 获取事件、收藏与评价 ----------
create table if not exists app_acquisition_events (
  id bigserial primary key,
  app_id uuid not null references apps(id) on delete cascade,
  version_id uuid references app_versions(id) on delete set null,
  channel_id uuid references app_channels(id) on delete set null,
  user_id uuid references profiles(id) on delete set null,
  event_kind text not null check (event_kind in ('download_authorized','transfer_completed','external_click','wechat_qr_fallback','install_claimed')),
  client_ip_hash text,
  user_agent text,
  idempotency_key text,
  created_at timestamptz not null default now()
);
create index if not exists app_acq_app_idx on app_acquisition_events(app_id, event_kind, created_at desc);

create table if not exists app_favorites (
  user_id uuid not null references profiles(id) on delete cascade,
  app_id uuid not null references apps(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, app_id)
);

create table if not exists app_reviews (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title text,
  body text not null check (length(trim(body)) between 1 and 4000),
  status text not null default 'published' check (status in ('published','hidden','deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (app_id, user_id)
);
create index if not exists app_reviews_app_idx on app_reviews(app_id, status, created_at desc);

-- ---------- 10. 审核、举报与操作审计 ----------
create table if not exists app_moderation_logs (
  id bigserial primary key,
  app_id uuid not null references apps(id) on delete cascade,
  version_id uuid references app_versions(id) on delete set null,
  target_type text not null check (target_type in ('identity','text','media','link','file','product','app','version','revision')),
  target_id text,
  decision text not null check (decision in ('pending','approved','rejected','suspended','recalled')),
  actor_id uuid references profiles(id) on delete set null,
  actor_kind text not null default 'human' check (actor_kind in ('ai','human','system')),
  reason text,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists app_mod_logs_app_idx on app_moderation_logs(app_id, created_at desc);

create table if not exists app_reports (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references apps(id) on delete cascade,
  version_id uuid references app_versions(id) on delete set null,
  channel_id uuid references app_channels(id) on delete set null,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reason_code text not null check (reason_code in ('broken_link','malware','copyright','misleading','privacy','illegal','other')),
  details text,
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists app_reports_status_idx on app_reports(status, created_at desc);

create table if not exists app_audit_logs (
  id bigserial primary key,
  actor_id uuid references profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  reason text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);
create index if not exists app_audit_logs_actor_idx on app_audit_logs(actor_id, created_at desc);

-- ---------- 11. 启用 RLS 并配置默认拒绝策略 ----------
alter table app_center_settings enable row level security;
alter table app_categories enable row level security;
alter table app_developers enable row level security;
alter table app_developer_members enable row level security;
alter table apps enable row level security;
alter table app_slug_redirects enable row level security;
alter table app_category_map enable row level security;
alter table app_tags enable row level security;
alter table app_platform_compat enable row level security;
alter table app_revisions enable row level security;
alter table app_media enable row level security;
alter table app_versions enable row level security;
alter table app_hosted_files enable row level security;
alter table app_channels enable row level security;
alter table app_post_links enable row level security;
alter table app_product_links enable row level security;
alter table app_user_entitlements enable row level security;
alter table app_acquisition_events enable row level security;
alter table app_favorites enable row level security;
alter table app_reviews enable row level security;
alter table app_moderation_logs enable row level security;
alter table app_reports enable row level security;
alter table app_audit_logs enable row level security;

-- 公开可读策略（仅限已启用分类与已上架未删除应用）
drop policy if exists app_categories_public_read on app_categories;
create policy app_categories_public_read on app_categories
  for select using (active = true);

drop policy if exists apps_public_read on apps;
create policy apps_public_read on apps
  for select using (
    (status = 'published' and deleted_at is null)
    or auth.uid() = owner_user_id
    or exists (
      select 1 from app_developer_members m
      where m.developer_id = apps.developer_id
        and m.user_id = auth.uid()
        and m.status = 'active'
    )
  );

drop policy if exists app_slug_redirects_public_read on app_slug_redirects;
create policy app_slug_redirects_public_read on app_slug_redirects
  for select using (
    exists (select 1 from apps a where a.id = app_slug_redirects.app_id and a.status = 'published' and a.deleted_at is null)
  );

drop policy if exists app_versions_public_read on app_versions;
create policy app_versions_public_read on app_versions
  for select using (
    status = 'published'
    and exists (select 1 from apps a where a.id = app_versions.app_id and a.status = 'published' and a.deleted_at is null)
  );

drop policy if exists app_channels_public_read on app_channels;
create policy app_channels_public_read on app_channels
  for select using (
    review_status = 'approved'
    and availability = 'active'
    and exists (select 1 from apps a where a.id = app_channels.app_id and a.status = 'published' and a.deleted_at is null)
  );

drop policy if exists app_media_public_read on app_media;
create policy app_media_public_read on app_media
  for select using (
    status = 'approved'
    and exists (select 1 from apps a where a.id = app_media.app_id and a.status = 'published' and a.deleted_at is null)
  );

drop policy if exists app_reviews_public_read on app_reviews;
create policy app_reviews_public_read on app_reviews
  for select using (status = 'published');

drop policy if exists app_favorites_own_all on app_favorites;
create policy app_favorites_own_all on app_favorites
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists app_user_entitlements_own_read on app_user_entitlements;
create policy app_user_entitlements_own_read on app_user_entitlements
  for select using (auth.uid() = user_id);

drop policy if exists app_reports_own_insert on app_reports;
create policy app_reports_own_insert on app_reports
  for insert with check (auth.uid() = reporter_id);
