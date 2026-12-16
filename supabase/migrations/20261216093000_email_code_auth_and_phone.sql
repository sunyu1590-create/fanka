-- 邮箱验证码登录/注册 + 手机号登录与绑定
--
-- 背景：Supabase 自带 SMTP 未配置（localhost:2500），邮箱验证码无法发出；
-- 线上注册原来不验证邮箱归属。这里改成本站自建验证码表（6 位数字、5 分钟、
-- 一次有效、最多 5 次尝试），由服务端调用阿里云邮件推送（DirectMail）发信。
-- 手机号只作为登录账号与找回辅助，不发短信；手机号存在独立表里，避免
-- profiles 表被前端公开读取时泄露。

-- 1) 账号手机号（用户 id 一对一；一个手机号只能绑定一个账号）
create table if not exists public.account_phones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists account_phones_phone_uidx on public.account_phones (phone);
alter table public.account_phones enable row level security;
revoke all on public.account_phones from anon, authenticated;

-- 2) 邮箱验证码（只存哈希；purpose: signup 注册 / login 登录 / reset 找回密码）
create table if not exists public.email_verification_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('signup', 'login', 'reset')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz,
  request_ip text,
  created_at timestamptz not null default now()
);
create index if not exists email_verification_codes_lookup_idx
  on public.email_verification_codes (email, purpose, created_at desc);
create index if not exists email_verification_codes_ip_idx
  on public.email_verification_codes (request_ip, created_at desc);
alter table public.email_verification_codes enable row level security;
revoke all on public.email_verification_codes from anon, authenticated;

-- 3) 服务端按邮箱/用户 id 查 auth.users 的辅助函数（只允许 service_role 执行）
create or replace function public.auth_user_id_by_email(p_email text)
returns uuid
language sql
security definer
set search_path = auth, public
as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;

create or replace function public.auth_user_email_by_id(p_uid uuid)
returns text
language sql
security definer
set search_path = auth, public
as $$
  select email from auth.users where id = p_uid limit 1;
$$;

revoke all on function public.auth_user_id_by_email(text) from public;
revoke all on function public.auth_user_email_by_id(uuid) from public;
grant execute on function public.auth_user_id_by_email(text) to service_role;
grant execute on function public.auth_user_email_by_id(uuid) to service_role;
