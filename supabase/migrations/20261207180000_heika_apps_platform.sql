-- HEIKA APPS Platform Schema, RLS, Storage & Atomic Revision Approval
-- Additive & non-destructive. Does NOT modify existing Store tables, settings, balances, or orders.

-- ============================================================================
-- 1. Developers & Team Members
-- ============================================================================
create table if not exists public.developers (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 60),
  slug text not null unique,
  bio text not null default '',
  avatar_url text,
  website_url text,
  contact_email text,
  verified boolean not null default false,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id)
);

create table if not exists public.developer_members (
  developer_id uuid not null references public.developers(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'maintainer' check (role in ('owner', 'maintainer', 'viewer')),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (developer_id, user_id)
);

-- ============================================================================
-- 2. Categories & Tags
-- ============================================================================
create table if not exists public.app_categories (
  id serial primary key,
  slug text not null unique,
  name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.app_categories (slug, name, description, sort_order)
values
  ('ai-agent', 'AI Agent 与工作流', '智能体、Skill、自动化工作流与提示词工程工具', 10),
  ('developer-tools', '开发者工具', 'CLI、SDK、调试器、API 客户端与效率工具', 20),
  ('web-apps', '即开即用 Web', '无需安装即可在浏览器内运行的轻量 Web 应用', 30),
  ('open-source', '开源项目', '公开源码、可自部署或二次开发的独立项目', 40),
  ('browser-extensions', '浏览器插件', 'Chrome / Edge / Firefox / Safari 扩展工具', 50),
  ('mini-programs', '小程序与轻应用', '微信/跨端小程序与轻量移动服务', 60),
  ('indie-software', '独立软件', '桌面端与移动端独立创作软件', 70)
on conflict (slug) do nothing;

create table if not exists public.app_tags (
  id serial primary key,
  name text not null unique,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. Apps, Slug Redirects & Revisions (Published vs Pending Isolation)
-- ============================================================================
create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  developer_id uuid not null references public.developers(id) on delete restrict,
  category_id integer references public.app_categories(id) on delete set null,
  public_revision_id uuid,
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'published', 'suspended', 'removed')),
  is_open_source boolean not null default false,
  license text,
  pricing_type text not null default 'free' check (pricing_type in ('free', 'paid', 'freemium')),
  featured boolean not null default false,
  sort_order integer not null default 0,
  view_count integer not null default 0,
  acquisition_count integer not null default 0,
  favorite_count integer not null default 0,
  rating_sum integer not null default 0,
  rating_count integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists apps_status_featured_idx on public.apps(status, featured, sort_order, created_at desc);
create index if not exists apps_developer_idx on public.apps(developer_id, status);
create index if not exists apps_category_idx on public.apps(category_id, status);

create table if not exists public.app_slug_redirects (
  old_slug text primary key,
  app_id uuid not null references public.apps(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.app_revisions (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  revision_number integer not null default 1,
  version_lock integer not null default 1,
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'approved', 'rejected', 'changes_requested')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  tagline text not null default '' check (char_length(tagline) <= 140),
  description text not null default '' check (char_length(description) <= 20000),
  icon_url text,
  cover_url text,
  screenshots jsonb not null default '[]'::jsonb,
  video_url text,
  features jsonb not null default '[]'::jsonb,
  privacy_summary text not null default '',
  permissions_summary jsonb not null default '[]'::jsonb,
  ai_review_result jsonb,
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'flagged', 'failed')),
  review_note text,
  submitted_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (app_id, revision_number)
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'apps_public_revision_fk'
  ) then
    alter table public.apps
      add constraint apps_public_revision_fk
      foreign key (public_revision_id) references public.app_revisions(id) on delete set null;
  end if;
end $$;

-- ============================================================================
-- 4. Versions, Isolated Files (100 MB) & Distribution Channels
-- ============================================================================
create table if not exists public.app_versions (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  version_name text not null check (char_length(btrim(version_name)) between 1 and 40),
  version_code integer not null default 1 check (version_code >= 1),
  changelog text not null default '',
  min_os text,
  architectures text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'recalled')),
  is_latest boolean not null default false,
  created_at timestamptz not null default now(),
  unique (app_id, version_name)
);

create table if not exists public.app_files (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  version_id uuid references public.app_versions(id) on delete set null,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  storage_bucket text not null default 'app-packages',
  storage_path text not null unique,
  file_name text not null,
  size_bytes bigint not null check (size_bytes > 0),
  mime_type text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'infected', 'failed', 'quarantined')),
  scan_summary text,
  recalled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.app_channels (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  version_id uuid references public.app_versions(id) on delete set null,
  file_id uuid references public.app_files(id) on delete set null,
  channel_type text not null check (channel_type in ('heika_hosted', 'web_app', 'wechat_miniprogram', 'github', 'third_party_store', 'agent_platform', 'external_download')),
  label text not null,
  url text,
  target_platforms text[] not null default '{}',
  priority integer not null default 100,
  requires_entitlement_key text,
  is_available boolean not null default true,
  safety_status text not null default 'pending' check (safety_status in ('pending', 'verified', 'blocked')),
  created_at timestamptz not null default now()
);

create table if not exists public.app_tag_links (
  app_id uuid not null references public.apps(id) on delete cascade,
  tag_id integer not null references public.app_tags(id) on delete cascade,
  primary key (app_id, tag_id)
);

-- ============================================================================
-- 5. Content Linkage, Non-Intrusive Store Product Mapping & User Interactions
-- ============================================================================
create table if not exists public.post_app_links (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  app_id uuid not null references public.apps(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (post_id, app_id)
);

-- Maps HEIKA APPS to existing protected store_products without duplicating price or wallet
create table if not exists public.app_product_links (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  product_id uuid not null references public.store_products(id) on delete cascade,
  entitlement_key text not null default 'pro_access',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (app_id, product_id)
);

create table if not exists public.app_acquisitions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  app_id uuid not null references public.apps(id) on delete cascade,
  version_id uuid references public.app_versions(id) on delete set null,
  channel_id uuid references public.app_channels(id) on delete set null,
  event_type text not null check (event_type in ('download_authorized', 'download_completed', 'external_visit', 'favorite', 'purchase_entitlement', 'version_update')),
  client_platform text,
  idempotency_key text,
  created_at timestamptz not null default now()
);

create index if not exists app_acquisitions_user_idx on public.app_acquisitions(user_id, created_at desc);

create table if not exists public.app_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  app_id uuid not null references public.apps(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, app_id)
);

create table if not exists public.app_reviews (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text not null check (char_length(btrim(body)) between 2 and 1000),
  version_name text,
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (app_id, user_id)
);

create table if not exists public.app_reports (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  review_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 6. Home Editorial Sections, Settings & Audit Events
-- ============================================================================
create table if not exists public.app_home_sections (
  section_key text primary key,
  title text not null,
  subtitle text not null default '',
  enabled boolean not null default true,
  sort_order integer not null default 0,
  max_items integer not null default 8 check (max_items between 1 and 30),
  starts_at timestamptz,
  ends_at timestamptz,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.app_home_sections (section_key, title, subtitle, sort_order, max_items)
values
  ('hero', '编辑精选专题', '独立开发与 AI Agent 代表作', 10, 4),
  ('weekly_picks', '本周推荐', '经过实测与安全校验的近期佳作', 20, 6),
  ('latest', '最新发布', '刚刚上架 HEIKA APPS 的新工具', 30, 8),
  ('indie_spotlight', '独立开发者专题', '小团队与个人创作者的作品集', 40, 6),
  ('trending', '热门排行', '按真实获取量与评价排序', 50, 8),
  ('open_source', '开源专题', '源码公开、可验证、可自托管', 60, 6),
  ('instant_web', '即开即用', '浏览器内直接运行的 Web 应用与 Agent', 70, 6)
on conflict (section_key) do nothing;

create table if not exists public.app_platform_settings (
  key text primary key,
  value jsonb not null,
  version integer not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.app_platform_settings (key, value)
values
  ('apps_enabled', to_jsonb(true)),
  ('max_file_bytes', to_jsonb(104857600)), -- 100 * 1024 * 1024
  ('allowed_extensions', '["apk","zip","gz","dmg","exe","msi","appimage","deb","crx","xpi","pdf","json"]'::jsonb),
  ('max_developer_storage_bytes', to_jsonb(2147483648)) -- 2 GB
on conflict (key) do nothing;

create table if not exists public.app_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  target_type text not null,
  target_id text not null,
  action text not null,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 7. Isolated Private Storage Bucket (100 MB)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('app-packages', 'app-packages', false, 104857600)
on conflict (id) do update set file_size_limit = 104857600;

-- ============================================================================
-- 8. Atomic Revision Approval RPC (with Concurrency Guard)
-- ============================================================================
create or replace function public.approve_app_revision(
  p_revision_id uuid,
  p_reviewer_id uuid,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rev public.app_revisions%rowtype;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_reviewer_id and p.role in ('super_admin', 'admin', 'content_manager', 'reviewer')
  ) then
    raise exception 'reviewer permission required';
  end if;

  select * into v_rev from public.app_revisions r where r.id = p_revision_id for update;
  if not found then
    raise exception 'revision not found';
  end if;
  if v_rev.status <> 'pending_review' then
    raise exception 'revision already processed';
  end if;
  if exists (select 1 from public.apps a where a.id = v_rev.app_id and a.status = 'suspended') then
    raise exception 'cannot approve revision for suspended app';
  end if;

  update public.app_revisions
  set status = 'approved',
      version_lock = version_lock + 1,
      reviewed_by = p_reviewer_id,
      reviewed_at = now(),
      review_note = p_note,
      updated_at = now()
  where id = p_revision_id;

  update public.apps
  set public_revision_id = p_revision_id,
      status = 'published',
      updated_at = now()
  where id = v_rev.app_id;

  insert into public.app_audit_events (actor_id, target_type, target_id, action, reason, details)
  values (
    p_reviewer_id,
    'app_revision',
    p_revision_id::text,
    'revision_approved',
    p_note,
    jsonb_build_object('app_id', v_rev.app_id, 'revision_number', v_rev.revision_number)
  );

  return jsonb_build_object('appId', v_rev.app_id, 'revisionId', p_revision_id, 'status', 'published');
end;
$$;

revoke all on function public.approve_app_revision(uuid, uuid, text) from public, anon;
grant execute on function public.approve_app_revision(uuid, uuid, text) to service_role;

-- ============================================================================
-- 9. Strict Row Level Security (Default Deny)
-- ============================================================================
alter table public.developers enable row level security;
alter table public.developer_members enable row level security;
alter table public.app_categories enable row level security;
alter table public.app_tags enable row level security;
alter table public.apps enable row level security;
alter table public.app_slug_redirects enable row level security;
alter table public.app_revisions enable row level security;
alter table public.app_versions enable row level security;
alter table public.app_files enable row level security;
alter table public.app_channels enable row level security;
alter table public.app_tag_links enable row level security;
alter table public.post_app_links enable row level security;
alter table public.app_product_links enable row level security;
alter table public.app_acquisitions enable row level security;
alter table public.app_favorites enable row level security;
alter table public.app_reviews enable row level security;
alter table public.app_reports enable row level security;
alter table public.app_home_sections enable row level security;
alter table public.app_platform_settings enable row level security;
alter table public.app_audit_events enable row level security;

drop policy if exists app_categories_read on public.app_categories;
create policy app_categories_read on public.app_categories for select using (active = true);

drop policy if exists app_home_sections_read on public.app_home_sections;
create policy app_home_sections_read on public.app_home_sections for select using (enabled = true);

drop policy if exists apps_public_read on public.apps;
create policy apps_public_read on public.apps for select
  using ((status = 'published' and public_revision_id is not null and deleted_at is null) or owner_user_id = auth.uid() or public.is_admin());

drop policy if exists app_revisions_public_read on public.app_revisions;
create policy app_revisions_public_read on public.app_revisions for select
  using (
    exists (select 1 from public.apps a where a.id = app_revisions.app_id and a.public_revision_id = app_revisions.id and a.status = 'published')
    or exists (select 1 from public.apps a where a.id = app_id and a.owner_user_id = auth.uid())
    or public.is_admin()
  );

drop policy if exists app_favorites_owner on public.app_favorites;
create policy app_favorites_owner on public.app_favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists app_reviews_read on public.app_reviews;
create policy app_reviews_read on public.app_reviews for select using (status = 'visible' or user_id = auth.uid() or public.is_admin());

-- Indexes on tables defined later in this migration.
create index if not exists app_revisions_app_status_idx on public.app_revisions(app_id, status);
create index if not exists app_files_app_scan_idx on public.app_files(app_id, scan_status);
create index if not exists app_channels_app_avail_idx on public.app_channels(app_id, is_available, priority);
create index if not exists post_app_links_app_idx on public.post_app_links(app_id);
