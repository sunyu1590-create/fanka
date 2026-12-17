-- 游客配额与公告受众
-- 1) guest_flip_usage：游客每日翻卡配额（按 IP+设备指纹+日期记账，清缓存也绕不过）
create table if not exists public.guest_flip_usage (
  guest_key text not null,
  local_date text not null,
  used integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (guest_key, local_date)
);

create index if not exists guest_flip_usage_updated_at_idx on public.guest_flip_usage (updated_at desc);

-- 2) announcements.audience：弹窗受众（all 全域 / logged_in 仅登录 / guest 仅游客）
alter table public.announcements
  add column if not exists audience text not null default 'all';

alter table public.announcements
  drop constraint if exists announcements_audience_check;

alter table public.announcements
  add constraint announcements_audience_check
  check (audience in ('all', 'logged_in', 'guest'));

-- 公告读取：附带受众字段
create or replace function public.announcement_get()
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'title', title,
    'body', body,
    'category', coalesce(category, 'official'),
    'audience', coalesce(audience, 'all'),
    'version', version,
    'updated_at', updated_at
  )
  from public.announcements
  where id = 'main' and active = true
  limit 1;
$$;

-- 公告读取（管理端）：附带受众字段
create or replace function public.announcement_admin_get()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_role text;
  item public.announcements%rowtype;
begin
  select role into current_role from public.profiles where id = auth.uid();
  if current_role is null or current_role not in ('admin', 'content_manager') then
    raise exception 'announcement permission denied' using errcode = '42501';
  end if;

  select * into item from public.announcements where id = 'main';
  if not found then return null; end if;
  return jsonb_build_object(
    'title', item.title,
    'body', item.body,
    'active', item.active,
    'category', coalesce(item.category, 'official'),
    'audience', coalesce(item.audience, 'all'),
    'version', item.version,
    'updated_at', item.updated_at
  );
end;
$$;

-- 公告保存：新增受众参数
create or replace function public.announcement_save(
  p_title text,
  p_body text,
  p_active boolean,
  p_category text,
  p_audience text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_role text;
  normalized_category text := coalesce(nullif(trim(p_category), ''), 'official');
  normalized_audience text := coalesce(nullif(trim(p_audience), ''), 'all');
  item public.announcements%rowtype;
begin
  select role into current_role from public.profiles where id = auth.uid();
  if current_role is null or current_role not in ('admin', 'content_manager') then
    raise exception 'announcement permission denied' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 40 then
    raise exception '标题长度须为 1-40' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_body, ''))) not between 1 and 600 then
    raise exception '内容长度须为 1-600' using errcode = '22023';
  end if;
  if normalized_category not in ('official', 'network', 'event', 'maintenance', 'warning') then
    raise exception '公告类型无效' using errcode = '22023';
  end if;
  if normalized_audience not in ('all', 'logged_in', 'guest') then
    raise exception '公告受众无效' using errcode = '22023';
  end if;

  update public.announcements
     set title = trim(p_title),
         body = trim(p_body),
         active = coalesce(p_active, false),
         category = normalized_category,
         audience = normalized_audience,
         version = coalesce(version, 0) + 1,
         updated_at = now()
   where id = 'main'
   returning * into item;
  if not found then raise exception '公告配置不存在' using errcode = '22023'; end if;
  return jsonb_build_object(
    'title', item.title,
    'body', item.body,
    'active', item.active,
    'category', item.category,
    'audience', item.audience,
    'version', item.version,
    'updated_at', item.updated_at
  );
end;
$$;

-- 兼容旧签名
create or replace function public.announcement_save(p_title text, p_body text, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_category text;
  existing_audience text;
begin
  select category, audience into existing_category, existing_audience from public.announcements where id = 'main';
  return public.announcement_save(p_title, p_body, p_active, coalesce(existing_category, 'official'), coalesce(existing_audience, 'all'));
end;
$$;

revoke all on function public.announcement_save(text, text, boolean, text, text) from public, anon;
grant execute on function public.announcement_save(text, text, boolean, text, text) to authenticated, service_role;
revoke all on function public.announcement_admin_get() from public, anon;
grant execute on function public.announcement_admin_get() to authenticated, service_role;
grant execute on function public.announcement_get() to anon, authenticated, service_role;
