-- 安全加固迁移（F-03）：为 8 张缺失 RLS 的 public 表启用行级安全并收回客户端默认权限。
-- 说明：经前端源码全量排查，无任何浏览器/客户端组件通过 anon/authenticated 直接查询下列 8 张表；
-- 所有读写均在服务端通过 service_role 完成，因此收回 anon/authenticated 权限不影响现有业务。

do $$
declare
  t text;
  tables text[] := array[
    'admin_action_logs',
    'captcha_challenges',
    'content_hot',
    'distribution_config',
    'distribution_config_history',
    'guest_flip_usage',
    'search_events',
    'signup_tickets'
  ];
begin
  foreach t in array tables loop
    if exists (
      select 1 from pg_tables
      where schemaname = 'public' and tablename = t
    ) then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on table public.%I from anon, authenticated', t);
      execute format('grant all on table public.%I to service_role', t);
    end if;
  end loop;
end $$;
