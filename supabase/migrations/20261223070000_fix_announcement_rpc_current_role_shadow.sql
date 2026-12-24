-- ============================================================================
-- Fix: PostgreSQL PL/pgSQL 保留关键字 `current_role` 遮蔽局部变量导致公告管理 403 失败
-- 根因：announcement_admin_get() 与 announcement_save(...) 中声明 `current_role text;`
--       在 PL/pgSQL 中 `current_role` 优先解析为 SQL 内置无参函数 CURRENT_ROLE（返回 'postgres'），
--       导致所有管理员读取/保存/关闭弹窗公告均抛出 42501 (announcement permission denied)。
-- 修复：将局部变量更名为 `v_caller_role`，保持 SECURITY DEFINER 与最小权限不变。
-- ============================================================================

create or replace function public.announcement_admin_get()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller_role text;
  item public.announcements%rowtype;
begin
  select role into v_caller_role from public.profiles where id = auth.uid();
  if v_caller_role is null or v_caller_role not in ('admin', 'content_manager') then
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
  v_caller_role text;
  normalized_category text := coalesce(nullif(trim(p_category), ''), 'official');
  item public.announcements%rowtype;
begin
  select role into v_caller_role from public.profiles where id = auth.uid();
  if v_caller_role is null or v_caller_role not in ('admin', 'content_manager') then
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
  v_caller_role text;
  normalized_category text := coalesce(nullif(trim(p_category), ''), 'official');
  normalized_audience text := coalesce(nullif(trim(p_audience), ''), 'all');
  item public.announcements%rowtype;
begin
  select role into v_caller_role from public.profiles where id = auth.uid();
  if v_caller_role is null or v_caller_role not in ('admin', 'content_manager') then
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

revoke all on function public.announcement_admin_get() from public, anon;
grant execute on function public.announcement_admin_get() to authenticated, service_role;
revoke all on function public.announcement_save(text, text, boolean, text) from public, anon;
grant execute on function public.announcement_save(text, text, boolean, text) to authenticated, service_role;
revoke all on function public.announcement_save(text, text, boolean, text, text) from public, anon;
grant execute on function public.announcement_save(text, text, boolean, text, text) to authenticated, service_role;
