-- GitHub OAuth 账号绑定、实时联邦搜索缓存与热度待办池
-- 1) user_github_connections: 存储用户授权的 GitHub 账号与 AES-256-GCM 加密后的 OAuth Token
-- 2) github_repo_cache: 临时仓库缓存与 AI 中文解析结果，支持按热度自动转待办与 30 天冷数据淘汰
-- 3) github_repo_access_logs: 独立访客/用户去重日志，用于计算真实热度分

create table if not exists public.user_github_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  github_user_id bigint not null unique,
  github_login text not null,
  github_name text,
  github_avatar_url text,
  github_email text,
  scopes text not null default 'read:user',
  access_token_ciphertext text not null,
  token_status text not null default 'active' check (token_status in ('active', 'revoked')),
  connected_at timestamptz not null default now(),
  last_used_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_github_connections_login
  on public.user_github_connections (lower(github_login));

create table if not exists public.github_repo_cache (
  id uuid primary key default gen_random_uuid(),
  repo_key text not null unique,
  repo_full_name text not null,
  owner text not null,
  repo_name text not null,
  html_url text not null,
  homepage text,
  description text,
  language text,
  license text,
  stars integer not null default 0,
  forks integer not null default 0,
  topics text[] not null default '{}',
  pushed_at timestamptz,
  version_name text,
  release_notes text,
  release_assets jsonb not null default '[]'::jsonb,
  readme_images jsonb not null default '[]'::jsonb,
  ai_title text,
  ai_tagline text,
  ai_description text,
  ai_features jsonb not null default '[]'::jsonb,
  ai_category text,
  ai_hydrated_at timestamptz,
  search_hits integer not null default 0,
  view_hits integer not null default 0,
  unique_viewers integer not null default 0,
  heat_score integer not null default 0,
  status text not null default 'cached' check (status in ('cached', 'todo_promote', 'promoted', 'ignored')),
  promoted_app_id uuid references public.apps(id) on delete set null,
  promoted_slug text,
  admin_note text,
  last_searched_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_github_repo_cache_status_heat
  on public.github_repo_cache (status, heat_score desc, last_accessed_at desc);

create index if not exists idx_github_repo_cache_eviction
  on public.github_repo_cache (status, last_accessed_at asc);

create table if not exists public.github_repo_access_logs (
  repo_key text not null references public.github_repo_cache(repo_key) on delete cascade,
  actor_key text not null,
  action text not null check (action in ('search', 'view')),
  created_at timestamptz not null default now(),
  primary key (repo_key, actor_key, action)
);

create index if not exists idx_github_repo_access_logs_repo
  on public.github_repo_access_logs (repo_key, action);

-- 严格收口 RLS：仅允许服务端 service_role 访问，避免前端直接读取密文或热度日志
alter table public.user_github_connections enable row level security;
alter table public.github_repo_cache enable row level security;
alter table public.github_repo_access_logs enable row level security;

revoke all on table public.user_github_connections from anon, authenticated;
revoke all on table public.github_repo_cache from anon, authenticated;
revoke all on table public.github_repo_access_logs from anon, authenticated;
