-- Add a shared announcement category for web and Android clients.
-- Existing announcements are migrated to the historical default: official.
alter table public.announcements
  add column if not exists category text not null default 'official';

alter table public.announcements
  drop constraint if exists announcements_category_check;

alter table public.announcements
  add constraint announcements_category_check
  check (category in ('official', 'network', 'event', 'maintenance', 'warning'));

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
    'version', item.version,
    'updated_at', item.updated_at
  );
end;
$$;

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
    'version', version,
    'updated_at', updated_at
  )
  from public.announcements
  where id = 'main' and active = true
  limit 1;
$$;

create or replace function public.announcement_save(
  p_title text,
  p_body text,
  p_active boolean,
  p_category text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_role text;
  normalized_category text := coalesce(nullif(trim(p_category), ''), 'official');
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

  update public.announcements
     set title = trim(p_title),
         body = trim(p_body),
         active = coalesce(p_active, false),
         category = normalized_category,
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
    'version', item.version,
    'updated_at', item.updated_at
  );
end;
$$;

-- Preserve the original RPC signature for already-installed clients and scripts.
create or replace function public.announcement_save(p_title text, p_body text, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing_category text;
begin
  select category into existing_category from public.announcements where id = 'main';
  return public.announcement_save(p_title, p_body, p_active, coalesce(existing_category, 'official'));
end;
$$;

revoke all on function public.announcement_save(text, text, boolean, text) from public, anon;
grant execute on function public.announcement_save(text, text, boolean, text) to authenticated, service_role;
revoke all on function public.announcement_admin_get() from public, anon;
grant execute on function public.announcement_admin_get() to authenticated, service_role;
grant execute on function public.announcement_get() to anon, authenticated, service_role;
