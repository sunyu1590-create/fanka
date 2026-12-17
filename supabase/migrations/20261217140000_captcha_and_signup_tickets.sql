-- 注册流程升级：滑动拼图人机验证 + 验证码校验票据 + 昵称/手机号后置
-- 1) captcha_challenges：滑块拼图挑战（服务端保存答案，客户端只拿渲染参数）
-- 2) signup_tickets：邮箱验证码校验通过后的短期票据，用于分步注册

create table if not exists public.captcha_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null default 'signup',
  request_ip text,
  answer_x double precision not null,
  piece_x double precision not null,
  piece_y double precision not null,
  payload jsonb not null default '{}'::jsonb,
  ticket uuid,
  ticket_expires_at timestamptz,
  solved boolean not null default false,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '5 minutes')
);

create index if not exists captcha_challenges_created_at_idx on public.captcha_challenges (created_at desc);

create table if not exists public.signup_tickets (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  ticket uuid not null unique,
  purpose text not null default 'signup',
  used boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);

create index if not exists signup_tickets_ticket_idx on public.signup_tickets (ticket);
