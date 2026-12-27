-- Additive & idempotent migration:
-- 1. Decor center admin enhancements (featured, rollback snapshot, soft-delete, submit restrictions)
-- 2. Platform review modes (article/video auto vs manual) + posts.review_mode
-- 3. App repost commitment acceptance timestamp
-- 4. Update enqueue_ai_review_for_post() to respect platform_review_modes

-- ---------------------------------------------------------------------------
-- 1. decor_themes & decor_submit_restrictions
-- ---------------------------------------------------------------------------
alter table public.decor_themes
  add column if not exists is_featured boolean not null default false,
  add column if not exists featured_order integer not null default 0,
  add column if not exists previous_config jsonb,
  add column if not exists deleted_at timestamptz;

create index if not exists decor_themes_featured_idx
  on public.decor_themes(status, is_featured desc, featured_order asc, published_at desc)
  where deleted_at is null;

drop policy if exists decor_themes_read on public.decor_themes;
create policy decor_themes_read on public.decor_themes for select
  using (deleted_at is null and (status = 'approved' or author_id = (select auth.uid())));

-- Ensure service_role has full privileges including hard delete for admin moderation.
grant select, insert, update, delete on public.decor_themes to service_role;

create table if not exists public.decor_submit_restrictions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text not null default '',
  restricted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.decor_submit_restrictions enable row level security;
revoke all on public.decor_submit_restrictions from public, anon, authenticated;
grant select, insert, update, delete on public.decor_submit_restrictions to service_role;

-- ---------------------------------------------------------------------------
-- 2. platform_review_modes & posts.review_mode
-- ---------------------------------------------------------------------------
create table if not exists public.platform_review_modes (
  scope text primary key check (scope in ('article', 'video')),
  mode text not null default 'auto' check (mode in ('auto', 'manual')),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_review_modes (scope, mode)
values ('article', 'auto'), ('video', 'auto')
on conflict (scope) do nothing;

alter table public.platform_review_modes enable row level security;
revoke all on public.platform_review_modes from public, anon, authenticated;
grant select, insert, update, delete on public.platform_review_modes to service_role;

alter table public.posts
  add column if not exists review_mode text not null default 'auto' check (review_mode in ('auto', 'manual'));

create index if not exists posts_pending_review_mode_idx
  on public.posts(review_mode, created_at)
  where status = 'pending_review';

-- ---------------------------------------------------------------------------
-- 3. apps.repost_commitment_accepted_at
-- ---------------------------------------------------------------------------
alter table public.apps
  add column if not exists repost_commitment_accepted_at timestamptz;

-- ---------------------------------------------------------------------------
-- 4. Update enqueue_ai_review_for_post(uuid) to respect platform_review_modes
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_ai_review_for_post(p_post_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
  v_batch uuid;
  v_item uuid;
  v_inserted boolean := false;
  v_model text;
  v_has_video boolean := false;
  v_scope text := 'article';
  v_mode text := 'auto';
begin
  perform pg_advisory_xact_lock(hashtextextended('heika-ai-review-batch', 0));
  select * into v_post from public.posts p
  where p.id = p_post_id and p.status in ('pending_review', 'published') and p.is_demo = false;
  if not found then
    return jsonb_build_object('queued', false, 'reason', 'post_not_eligible');
  end if;

  select exists (
    select 1
    from public.post_media m
    where m.post_id = v_post.id
      and (
        m.storage_path ~* '\.(mp4|webm|mov|m4v|m3u8)(\?.*)?$'
        or m.hls_manifest_path is not null
      )
  ) into v_has_video;

  v_scope := case when v_has_video then 'video' else 'article' end;

  select coalesce(rm.mode, 'auto')
    into v_mode
    from public.platform_review_modes rm
   where rm.scope = v_scope;

  if v_mode = 'manual' then
    update public.posts
       set review_mode = 'manual',
           updated_at = now()
     where id = p_post_id;
    return jsonb_build_object('queued', false, 'reason', 'manual_review_mode', 'scope', v_scope);
  end if;

  update public.posts
     set review_mode = 'auto'
   where id = p_post_id
     and review_mode is distinct from 'auto';

  select b.id into v_batch from public.ai_task_batches b
  where b.task_type = 'review_pending' and b.status in ('queued', 'running', 'paused')
  for update;
  if v_batch is null then
    select c.model into v_model from public.ai_model_configs c where c.purpose = 'review';
    insert into public.ai_task_batches(task_type, status, config_snapshot)
    values ('review_pending', 'running', jsonb_build_object('model', coalesce(v_model, 'deepseek-chat')))
    returning id into v_batch;
  end if;

  with upsert as (
    insert into public.ai_task_items(batch_id, post_id, content_hash)
    values (v_batch, v_post.id, md5(coalesce(v_post.title, '') || E'\n' || coalesce(v_post.body, '')))
    on conflict on constraint ai_task_items_batch_id_post_id_key do update
      set content_hash = excluded.content_hash,
          status = 'pending',
          attempts = 0,
          error_message = null,
          completed_at = null,
          updated_at = now()
      where public.ai_task_items.status in ('completed', 'skipped', 'failed', 'review')
    returning id, (xmax = 0) as inserted
  )
  select id, inserted into v_item, v_inserted from upsert;

  if v_item is not null and v_inserted then
    update public.ai_task_batches set total_count = total_count + 1, completed_at = null, updated_at = now() where id = v_batch;
  end if;
  return jsonb_build_object('queued', v_item is not null, 'batchId', v_batch, 'itemId', v_item, 'scope', v_scope);
end;
$$;

revoke all on function public.enqueue_ai_review_for_post(uuid) from public, anon, authenticated;
grant execute on function public.enqueue_ai_review_for_post(uuid) to service_role;
