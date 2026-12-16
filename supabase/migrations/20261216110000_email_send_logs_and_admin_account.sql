-- 邮件发送日志 + 管理端账号邮件信息
--
-- 1) email_send_logs 记录每一次验证码邮件的发送结果（成功/失败），
--    供健康检查监控邮件系统、以及管理端查看「某用户今天发了几封邮件」。
-- 2) admin_user_auth_profile 只允许 service_role 调用，返回管理端展示所需的
--    账号（邮箱/手机号/注册与登录时间）与密码状态信息。
--    密码为单向哈希，函数只返回算法与哈希前缀，不返回明文（也无法还原明文）。

create table if not exists public.email_send_logs (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('signup', 'login', 'reset')),
  status text not null check (status in ('sent', 'failed')),
  error text,
  request_ip text,
  created_at timestamptz not null default now()
);
create index if not exists email_send_logs_email_idx
  on public.email_send_logs (email, created_at desc);
create index if not exists email_send_logs_ip_idx
  on public.email_send_logs (request_ip, created_at desc);
create index if not exists email_send_logs_status_idx
  on public.email_send_logs (status, created_at desc);
alter table public.email_send_logs enable row level security;
revoke all on public.email_send_logs from anon, authenticated;

create or replace function public.admin_user_auth_profile(p_uid uuid)
returns jsonb
language sql
security definer
set search_path = auth, public
as $$
  select jsonb_build_object(
    'email', u.email,
    'phone', u.phone,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'email_confirmed_at', u.email_confirmed_at,
    'password_configured', coalesce(nullif(u.encrypted_password, ''), null) is not null,
    'password_algorithm',
      case
        when u.encrypted_password like '$2a$%' or u.encrypted_password like '$2b$%' or u.encrypted_password like '$2y$%' then 'bcrypt'
        when u.encrypted_password like '$argon2%' then 'argon2'
        when u.encrypted_password like 'scrypt:%' then 'scrypt'
        when coalesce(u.encrypted_password, '') = '' then null
        else 'unknown'
      end,
    'password_hash_prefix',
      case
        when coalesce(u.encrypted_password, '') = '' then null
        else left(u.encrypted_password, 7)
      end,
    'password_hash_length',
      case
        when coalesce(u.encrypted_password, '') = '' then null
        else length(u.encrypted_password)
      end,
    'updated_at', u.updated_at
  )
  from auth.users u
  where u.id = p_uid;
$$;
revoke all on function public.admin_user_auth_profile(uuid) from public;
revoke all on function public.admin_user_auth_profile(uuid) from anon, authenticated;
grant execute on function public.admin_user_auth_profile(uuid) to service_role;
