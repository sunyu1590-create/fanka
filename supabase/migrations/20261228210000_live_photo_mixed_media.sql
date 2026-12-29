-- ============================================================================
-- Live Photo (实况动图) + Option B 9-slot freely mixed media (20261228210000)
-- 100% idempotent & column-guarded.
-- ============================================================================

-- 1. public.post_media columns, constraints, backfill & partial indexes
do $$
begin
  if to_regclass('public.post_media') is not null then
    alter table public.post_media
      add column if not exists media_kind text not null default 'image';
    alter table public.post_media
      add column if not exists motion_video_path text;
    alter table public.post_media
      add column if not exists motion_duration_ms integer;
    alter table public.post_media
      add column if not exists motion_has_audio boolean not null default false;

    if not exists (
      select 1 from pg_constraint
      where conname = 'post_media_media_kind_check'
        and conrelid = 'public.post_media'::regclass
    ) then
      alter table public.post_media
        add constraint post_media_media_kind_check
        check (media_kind in ('image', 'live_photo', 'video'));
    end if;

    if not exists (
      select 1 from pg_constraint
      where conname = 'post_media_motion_duration_ms_check'
        and conrelid = 'public.post_media'::regclass
    ) then
      alter table public.post_media
        add constraint post_media_motion_duration_ms_check
        check (motion_duration_ms is null or (motion_duration_ms >= 1 and motion_duration_ms <= 6000));
    end if;

    -- Backfill existing video rows
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'post_media' and column_name = 'is_video'
    ) then
      execute $sql$
        update public.post_media
        set media_kind = case when is_video then 'video' else 'image' end
        where media_kind = 'image'
          and is_video = true
      $sql$;
    else
      execute $sql$
        update public.post_media
        set media_kind = 'video'
        where media_kind = 'image'
          and lower(coalesce(storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$'
      $sql$;
    end if;

    create index if not exists post_media_live_photo_post_idx
      on public.post_media (post_id, sort_order)
      where media_kind = 'live_photo';

    create index if not exists post_media_motion_video_path_idx
      on public.post_media (motion_video_path)
      where motion_video_path is not null;
  end if;
end $$;

-- 2. public.media_assets matching columns & constraints
do $$
begin
  if to_regclass('public.media_assets') is not null then
    alter table public.media_assets
      add column if not exists media_kind text not null default 'image';
    alter table public.media_assets
      add column if not exists motion_video_path text;
    alter table public.media_assets
      add column if not exists motion_duration_ms integer;
    alter table public.media_assets
      add column if not exists motion_has_audio boolean not null default false;

    if not exists (
      select 1 from pg_constraint
      where conname = 'media_assets_media_kind_check'
        and conrelid = 'public.media_assets'::regclass
    ) then
      alter table public.media_assets
        add constraint media_assets_media_kind_check
        check (media_kind in ('image', 'live_photo', 'video'));
    end if;

    if not exists (
      select 1 from pg_constraint
      where conname = 'media_assets_motion_duration_ms_check'
        and conrelid = 'public.media_assets'::regclass
    ) then
      alter table public.media_assets
        add constraint media_assets_motion_duration_ms_check
        check (motion_duration_ms is null or (motion_duration_ms >= 1 and motion_duration_ms <= 6000));
    end if;

    update public.media_assets
    set media_kind = 'video'
    where media_kind = 'image'
      and lower(coalesce(storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$';

    create index if not exists media_assets_motion_video_path_idx
      on public.media_assets (motion_video_path)
      where motion_video_path is not null;
  end if;
end $$;

-- 3. Update public.set_post_media_is_video() trigger so live_photo keeps is_video = false
create or replace function public.set_post_media_is_video()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_is_video_path boolean := lower(coalesce(new.storage_path, '')) ~ '\.(mp4|webm|mov|m4v)$';
begin
  if not v_is_video_path and new.motion_video_path is not null then
    new.media_kind := 'live_photo';
    new.is_video := false;
  elsif not v_is_video_path and new.media_kind = 'live_photo' and new.motion_video_path is null then
    new.media_kind := 'image';
    new.is_video := false;
  elsif new.media_kind = 'video' or v_is_video_path or new.hls_manifest_path is not null then
    new.media_kind := 'video';
    new.is_video := true;
  else
    new.media_kind := 'image';
    new.is_video := false;
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.post_media') is not null
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'post_media' and column_name = 'hls_manifest_path'
     )
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'post_media' and column_name = 'media_kind'
     )
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'post_media' and column_name = 'motion_video_path'
     )
     and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'post_media' and column_name = 'is_video'
     ) then
    drop trigger if exists trg_post_media_set_is_video on public.post_media;
    create trigger trg_post_media_set_is_video
      before insert or update of storage_path, hls_manifest_path, media_kind, motion_video_path
      on public.post_media
      for each row
      execute function public.set_post_media_is_video();
  end if;
end $$;

-- 4. Expand post_videos_read RLS policy so viewers can also read motion_video_path
do $$
begin
  if to_regclass('storage.objects') is not null
     and to_regclass('public.post_media') is not null
     and to_regclass('public.posts') is not null
     and to_regclass('public.profiles') is not null
     and to_regclass('public.creator_follows') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'post_media' and column_name = 'motion_video_path')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visibility')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visible_to_user_ids')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'notes_private')
     and to_regprocedure('public.is_admin()') is not null
     and to_regprocedure('public.has_staff_permission(text)') is not null then
    drop policy if exists post_videos_read on storage.objects;
    create policy post_videos_read on storage.objects
      for select to anon, authenticated
      using (
        bucket_id = 'post-videos'
        and (
          (storage.foldername(name))[1] = (select auth.uid())::text
          or (select public.is_admin())
          or (select public.has_staff_permission('content.review'))
          or exists (
            select 1
            from public.post_media media
            join public.posts post on post.id = media.post_id
            where (media.storage_path = objects.name or media.motion_video_path = objects.name)
              and post.status = 'published'
              and not coalesce(
                (select profile.notes_private from public.profiles profile where profile.id = post.author_id),
                false
              )
              and (
                coalesce(post.visibility, 'public') = 'public'
                or (
                  post.visibility = 'mutual'
                  and (select auth.uid()) is not null
                  and exists (
                    select 1 from public.creator_follows f1
                    where f1.follower_id = (select auth.uid()) and f1.creator_id = post.author_id
                  )
                  and exists (
                    select 1 from public.creator_follows f2
                    where f2.follower_id = post.author_id and f2.creator_id = (select auth.uid())
                  )
                )
                or (
                  post.visibility = 'custom'
                  and (select auth.uid()) is not null
                  and (select auth.uid()) = any(coalesce(post.visible_to_user_ids, array[]::uuid[]))
                )
              )
          )
        )
      );
  end if;
end $$;

-- 5. Update public.apply_post_revision(uuid, text) preserving ALL existing logic
--    while keeping media_kind / motion_video_path / motion_duration_ms / motion_has_audio
--    and thumbnails / dimensions / HLS state when re-inserting post_media.
create or replace function public.apply_post_revision(p_post_id uuid, p_review_note text)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  revision public.post_revisions%rowtype;
  current_post public.posts%rowtype;
  target_tag_id bigint;
  target_series_id uuid;
  media_paths text[];
  topic_names text[];
  current_poll public.post_polls%rowtype;
  current_options jsonb;
  current_votes bigint;
  target_poll jsonb;
  target_question text;
  target_options text[];
  target_poll_id uuid;
  prev_media jsonb;
begin
  if not public.has_staff_permission('content.review') then raise exception '需要作品审核权限'; end if;
  select * into revision from public.post_revisions where post_id = p_post_id and status = 'pending' for update;
  if not found then raise exception '待审核修改不存在'; end if;
  select * into current_post from public.posts where id = p_post_id for update;
  if not found or current_post.status <> 'published' or current_post.author_id <> revision.author_id then
    raise exception '原内容已不可用，无法应用修改';
  end if;
  if jsonb_typeof(revision.payload->'title') is distinct from 'string' or char_length(btrim(revision.payload->>'title')) not between 1 and 80
    or jsonb_typeof(revision.payload->'body') is distinct from 'string' or char_length(btrim(revision.payload->>'body')) not between 1 and 5000 then
    raise exception '待审核正文数据无效';
  end if;
  select id into target_tag_id from public.interest_tags where name = revision.payload->>'tag' and active;
  if target_tag_id is null then raise exception '分类已失效'; end if;
  target_series_id := nullif(revision.payload->>'seriesId', '')::uuid;
  if target_series_id is not null and not exists (select 1 from public.post_series where id = target_series_id and creator_id = revision.author_id) then
    raise exception '作品系列已失效';
  end if;
  if jsonb_typeof(revision.payload->'mediaPaths') is distinct from 'array' then raise exception '图片列表无效'; end if;
  select coalesce(array_agg(value order by ordinality), '{}') into media_paths
  from jsonb_array_elements_text(revision.payload->'mediaPaths') with ordinality as paths(value, ordinality);
  if cardinality(media_paths) > 9 or cardinality(media_paths) <> (select count(distinct value) from unnest(media_paths) value)
    or exists (
      select 1 from unnest(media_paths) value
      where value !~ ('^' || revision.author_id::text || '/[^/]+$')
        or char_length(value) > char_length(revision.author_id::text) + 281
    ) then
    raise exception '图片列表无效';
  end if;
  if jsonb_typeof(revision.payload->'topics') is distinct from 'array' then raise exception '话题列表无效'; end if;
  select coalesce(array_agg(value), '{}') into topic_names from jsonb_array_elements_text(revision.payload->'topics') as topics(value);
  if cardinality(topic_names) > 5 or cardinality(topic_names) <> (select count(distinct value) from unnest(topic_names) value)
    or exists (select 1 from unnest(topic_names) n left join public.interest_tags t on t.name = n and t.active where t.id is null) then
    raise exception '话题列表无效';
  end if;
  if coalesce(revision.payload->>'coverUrl', '') <> '' and revision.payload->>'coverUrl' !~ '^https?://' then raise exception '封面地址无效'; end if;

  target_poll := revision.payload->'poll';
  select * into current_poll from public.post_polls where post_id = p_post_id;
  if found then
    select coalesce(jsonb_agg(label order by position), '[]'::jsonb), coalesce(sum(vote_count), 0)
      into current_options, current_votes from public.post_poll_options where poll_id = current_poll.id;
    if current_votes > 0 and target_poll is distinct from jsonb_build_object('question', current_poll.question, 'options', current_options) then
      raise exception '投票已有人参与，无法应用对投票的修改';
    end if;
  else
    current_votes := 0;
  end if;
  if current_votes = 0 then
    if target_poll is null or target_poll = 'null'::jsonb then
      delete from public.post_polls where post_id = p_post_id;
    else
      target_question := btrim(target_poll->>'question');
      select array_agg(btrim(value) order by ordinality) into target_options
      from jsonb_array_elements_text(target_poll->'options') with ordinality as options(value, ordinality)
      where btrim(value) <> '';
      if target_question is null or char_length(target_question) not between 1 and 180 or coalesce(cardinality(target_options), 0) not between 2 and 4
        or exists (select 1 from unnest(target_options) value where char_length(value) > 80)
        or cardinality(target_options) <> (select count(distinct value) from unnest(target_options) value) then
        raise exception '投票内容无效';
      end if;
      if current_poll.id is not null then
        update public.post_polls set question = target_question where id = current_poll.id returning id into target_poll_id;
        delete from public.post_poll_options where post_poll_options.poll_id = target_poll_id;
      else
        insert into public.post_polls(post_id, question) values (p_post_id, target_question) returning id into target_poll_id;
      end if;
      insert into public.post_poll_options(poll_id, label, position)
      select target_poll_id, value, (ordinality - 1)::smallint from unnest(target_options) with ordinality as options(value, ordinality);
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(pm)), '[]'::jsonb) into prev_media
  from public.post_media pm
  where pm.post_id = p_post_id;

  perform set_config('heika.apply_review_post_id', p_post_id::text, true);
  delete from public.post_media where post_id = p_post_id;
  insert into public.post_media(
    post_id,
    storage_path,
    sort_order,
    media_kind,
    motion_video_path,
    motion_duration_ms,
    motion_has_audio,
    thumbnail_path,
    retina_thumbnail_path,
    width,
    height,
    hls_manifest_path,
    hls_status,
    hls_error,
    hls_updated_at
  )
  select
    p_post_id,
    p.value,
    (p.ordinality - 1)::int,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then 'video'
      when resolved.is_live then 'live_photo'
      else 'image'
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then null
      when resolved.is_live then resolved.motion_path
      else null
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then null
      when resolved.is_live and resolved.duration_ms between 1 and 6000 then resolved.duration_ms
      else null
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then false
      when resolved.is_live then coalesce(resolved.has_audio, false)
      else false
    end,
    coalesce(ma.thumbnail_path, prev.thumbnail_path),
    coalesce(ma.retina_thumbnail_path, prev.retina_thumbnail_path),
    coalesce(ma.width, prev.width),
    coalesce(ma.height, prev.height),
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then prev.hls_manifest_path
      else null
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$'
        then case when prev.hls_status is not null and prev.hls_status <> 'none' then prev.hls_status else 'pending' end
      else 'none'
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then prev.hls_error
      else null
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then coalesce(prev.hls_updated_at, now())
      else null
    end
  from unnest(media_paths) with ordinality as p(value, ordinality)
  left join lateral (
    select
      m.thumbnail_path,
      m.retina_thumbnail_path,
      m.width,
      m.height,
      m.media_kind,
      m.motion_video_path,
      m.motion_duration_ms,
      m.motion_has_audio
    from public.media_assets m
    where m.storage_path = p.value
      and m.user_id = revision.author_id
    limit 1
  ) ma on true
  left join lateral (
    select
      nullif(elem->>'thumbnail_path', '') as thumbnail_path,
      nullif(elem->>'retina_thumbnail_path', '') as retina_thumbnail_path,
      case when jsonb_typeof(elem->'width') = 'number' then (elem->>'width')::int else null end as width,
      case when jsonb_typeof(elem->'height') = 'number' then (elem->>'height')::int else null end as height,
      nullif(elem->>'media_kind', '') as media_kind,
      nullif(elem->>'motion_video_path', '') as motion_video_path,
      case when jsonb_typeof(elem->'motion_duration_ms') = 'number' then (elem->>'motion_duration_ms')::int else null end as motion_duration_ms,
      case when jsonb_typeof(elem->'motion_has_audio') = 'boolean' then (elem->>'motion_has_audio')::boolean else null end as motion_has_audio,
      nullif(elem->>'hls_manifest_path', '') as hls_manifest_path,
      nullif(elem->>'hls_status', '') as hls_status,
      nullif(elem->>'hls_error', '') as hls_error,
      case when elem->>'hls_updated_at' is not null then (elem->>'hls_updated_at')::timestamptz else null end as hls_updated_at
    from jsonb_array_elements(prev_media) as elem
    where elem->>'storage_path' = p.value
    limit 1
  ) prev on true
  left join lateral (
    select
      nullif(btrim(elem->>'motionVideoPath'), '') as motion_video_path,
      nullif(btrim(elem->>'kind'), '') as kind,
      case
        when jsonb_typeof(elem->'motionDurationMs') = 'number'
          then greatest(1, least(6000, round((elem->>'motionDurationMs')::numeric)::int))
        else null
      end as duration_ms,
      case
        when jsonb_typeof(elem->'motionHasAudio') = 'boolean'
          then (elem->>'motionHasAudio')::boolean
        else null
      end as has_audio
    from jsonb_array_elements(
      case
        when jsonb_typeof(revision.payload->'mediaMeta') = 'array' then revision.payload->'mediaMeta'
        else '[]'::jsonb
      end
    ) as elem
    where elem->>'path' = p.value
    limit 1
  ) meta on true
  cross join lateral (
    select
      case
        when meta.motion_video_path is not null
          and meta.motion_video_path ~* ('^' || revision.author_id::text || '/[0-9a-f-]{36}-motion\.mp4$')
          and (
            exists (
              select 1 from public.media_assets owner_ma
              where owner_ma.user_id = revision.author_id
                and owner_ma.media_kind = 'live_photo'
                and owner_ma.motion_video_path = meta.motion_video_path
            )
            or (prev.media_kind = 'live_photo' and prev.motion_video_path = meta.motion_video_path)
          )
        then meta.motion_video_path
        else null
      end as valid_meta_motion_path
  ) vm
  cross join lateral (
    select
      coalesce(
        vm.valid_meta_motion_path,
        case when ma.media_kind = 'live_photo' and ma.motion_video_path is not null then ma.motion_video_path else null end,
        case when prev.media_kind = 'live_photo' and prev.motion_video_path is not null then prev.motion_video_path else null end
      ) as motion_path,
      coalesce(meta.duration_ms, ma.motion_duration_ms, prev.motion_duration_ms) as duration_ms,
      coalesce(meta.has_audio, ma.motion_has_audio, prev.motion_has_audio, false) as has_audio,
      (
        coalesce(meta.kind, ma.media_kind, prev.media_kind) = 'live_photo'
        and coalesce(
          vm.valid_meta_motion_path,
          case when ma.media_kind = 'live_photo' and ma.motion_video_path is not null then ma.motion_video_path else null end,
          case when prev.media_kind = 'live_photo' and prev.motion_video_path is not null then prev.motion_video_path else null end
        ) is not null
      ) as is_live
  ) resolved;

  delete from public.post_topics where post_id = p_post_id;
  insert into public.post_topics(post_id, topic_id)
  select p_post_id, t.id from public.interest_tags t where t.name = any(topic_names) and t.active;
  update public.posts set
    title = btrim(revision.payload->>'title'), body = btrim(revision.payload->>'body'), tag_id = target_tag_id,
    series_id = target_series_id, image_url = nullif(revision.payload->>'coverUrl', ''), status = 'published',
    moderation_review_note = p_review_note, moderation_reviewed_at = now(), moderation_reviewed_by = auth.uid(), updated_at = now()
  where id = p_post_id;
  update public.post_revisions set status = 'approved', review_note = p_review_note, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
  where id = revision.id;
  return jsonb_build_object('id', p_post_id, 'status', 'published', 'revision_applied', true);
end;
$$;
revoke all on function public.apply_post_revision(uuid, text) from public, anon;
grant execute on function public.apply_post_revision(uuid, text) to authenticated;

-- 6. 同步升级 AI 自动审核与旧版人工审核两个版本应用 RPC，避免应用修订时抹掉
--    live_photo 元数据（media_kind / motion_*）、缩略图、尺寸及正式视频 HLS 状态。
create or replace function public.finish_ai_revision_review(p_job_id uuid, p_outcome jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_job public.ai_revision_reviews%rowtype;
  v_post public.posts%rowtype;
  v_revision public.post_revisions%rowtype;
  v_payload jsonb;
  v_verdict text;
  v_reason text;
  v_suggestions jsonb;
  v_target_tag bigint;
  v_target_type text;
  v_target_data jsonb;
  v_topic_names text[];
  v_media text[];
  v_prev_media jsonb := '[]'::jsonb;
  v_scenarios text[];
  v_series uuid;
  v_repairs text[] := '{}';
  v_applied boolean := false;
begin
  select * into v_job from public.ai_revision_reviews where id = p_job_id for update;
  if not found then raise exception '审核任务不存在'; end if;
  if v_job.status <> 'running' then
    return jsonb_build_object('applied', false, 'status', v_job.status);
  end if;

  v_verdict := lower(coalesce(p_outcome->>'decision', 'approve'));
  v_reason := left(coalesce(nullif(p_outcome->>'reason', ''), '正常内容默认通过'), 600);
  v_suggestions := case when jsonb_typeof(p_outcome->'suggestions') = 'array' then p_outcome->'suggestions' else '[]'::jsonb end;

  select * into v_post from public.posts where id = v_job.post_id for update;
  select * into v_revision from public.post_revisions where id = v_job.revision_id for update;

  if v_post.id is null or v_revision.id is null then
    update public.ai_revision_reviews set status = 'superseded', finished_at = now(), updated_at = now() where id = v_job.id;
    return jsonb_build_object('applied', false, 'status', 'superseded');
  end if;

  if md5(v_revision.payload::text) <> v_job.payload_hash then
    update public.ai_revision_reviews
      set status = 'superseded', finished_at = now(), updated_at = now(), decision = p_outcome,
          reason = '提交了更新的版本，本次审核结果作废'
      where id = v_job.id;
    return jsonb_build_object('applied', false, 'status', 'superseded');
  end if;

  if v_verdict = 'reject' then
    update public.post_revisions
      set status = 'rejected', review_note = v_reason, reviewed_at = now(), reviewed_by = null, updated_at = now()
      where id = v_revision.id and status = 'pending';
    update public.ai_revision_reviews
      set status = 'rejected', verdict = 'reject', reason = v_reason, suggestions = v_suggestions,
          decision = p_outcome, risk_level = p_outcome->>'riskLevel',
          risk_types = coalesce(array(select jsonb_array_elements_text(p_outcome->'riskTypes')), '{}'),
          model = p_outcome->>'model', policy_version = p_outcome->>'policyVersion',
          input_tokens = coalesce((p_outcome->>'inputTokens')::integer, 0),
          output_tokens = coalesce((p_outcome->>'outputTokens')::integer, 0),
          elapsed_ms = coalesce((p_outcome->>'elapsedMs')::integer, 0),
          finished_at = now(), locked_at = null, updated_at = now()
      where id = v_job.id;
    insert into public.moderation_audit_logs(actor_id, action, target_type, target_id, reason, details)
    values (null, 'ai_revision_auto_rejected', 'post', v_job.post_id::text, left(v_reason, 500),
      jsonb_build_object('job_id', v_job.id, 'risk_level', p_outcome->>'riskLevel', 'risk_types', p_outcome->'riskTypes', 'policy_version', p_outcome->>'policyVersion'));
    return jsonb_build_object('applied', false, 'status', 'rejected', 'reason', v_reason);
  end if;

  if v_post.status <> 'published' then
    update public.ai_revision_reviews
      set status = 'superseded', finished_at = now(), updated_at = now(), decision = p_outcome,
          reason = '作品状态在审核期间发生变化，本次修改未应用'
      where id = v_job.id;
    return jsonb_build_object('applied', false, 'status', 'superseded', 'reason', 'post_not_published');
  end if;
  if heika_private.ai_post_hash(v_post.title, v_post.body, v_post.tag_id, v_post.resource_data) <> v_job.base_hash then
    update public.post_revisions
      set status = 'rejected', review_note = '作品在审核期间发生了其他更新，请重新提交本次修改', reviewed_at = now(), reviewed_by = null, updated_at = now()
      where id = v_revision.id and status = 'pending';
    update public.ai_revision_reviews
      set status = 'superseded', finished_at = now(), updated_at = now(), decision = p_outcome,
          reason = '线上内容已变化，为避免覆盖较新的修改，本次结果未应用'
      where id = v_job.id;
    return jsonb_build_object('applied', false, 'status', 'superseded', 'reason', 'base_changed');
  end if;

  v_payload := v_job.payload;
  if char_length(btrim(coalesce(v_payload->>'title', ''))) not between 1 and 80
     or char_length(btrim(coalesce(v_payload->>'body', ''))) not between 1 and 5000 then
    raise exception '待应用内容无效';
  end if;
  v_target_type := coalesce(nullif(v_payload->>'contentType', ''), v_post.content_type);
  if v_target_type is null or v_target_type not in ('knowledge_article', 'agent', 'skill', 'prompt', 'ai_tool', 'tutorial') then
    v_target_type := v_post.content_type;
    v_repairs := v_repairs || 'contentType'::text;
  end if;
  v_target_data := coalesce(v_payload->'resourceData', '{}'::jsonb);
  if jsonb_typeof(v_target_data) <> 'object' then
    v_target_data := coalesce(v_post.resource_data, '{}'::jsonb);
    v_repairs := v_repairs || 'resourceData'::text;
  end if;
  select t.id into v_target_tag from public.interest_tags t
    where t.name = v_payload->>'tag' and t.channel = 'ai' and t.kind = 'category' and t.active and t.merged_into_id is null;
  if v_target_tag is null then
    v_target_tag := v_post.tag_id;
    v_repairs := v_repairs || 'category'::text;
  end if;
  if v_target_tag is null then raise exception 'AI 分类已失效'; end if;

  if v_payload ? 'mediaPaths' then
    if jsonb_typeof(v_payload->'mediaPaths') is distinct from 'array' then
      v_media := null;
      v_repairs := v_repairs || 'media'::text;
    else
      v_media := coalesce(array(
        select value from jsonb_array_elements_text(v_payload->'mediaPaths') value
        where value ~ ('^' || v_revision.author_id::text || '/[^/]{1,255}$')
        limit 9
      ), '{}');
      if cardinality(v_media) <> jsonb_array_length(v_payload->'mediaPaths') then
        v_repairs := v_repairs || 'media'::text;
      end if;
    end if;
  else
    v_media := null;
  end if;

  if jsonb_typeof(v_payload->'topics') is distinct from 'array' then
    v_topic_names := '{}';
  else
    v_topic_names := coalesce(array(
      select distinct t.name from jsonb_array_elements_text(v_payload->'topics') value
      join public.interest_tags t on t.name = value and t.channel = 'ai' and t.kind = 'tag'
        and t.active and t.moderation_status = 'approved'
      limit 5
    ), '{}');
    if cardinality(v_topic_names) <> jsonb_array_length(v_payload->'topics') then
      v_repairs := v_repairs || 'topics'::text;
    end if;
  end if;

  if jsonb_typeof(v_payload->'usageScenarios') = 'array' then
    v_scenarios := coalesce(array(select jsonb_array_elements_text(v_payload->'usageScenarios')), '{}');
  else
    v_scenarios := coalesce(v_post.usage_scenarios, '{}');
  end if;
  if jsonb_typeof(v_payload->'seriesId') = 'string' and (v_payload->>'seriesId') ~ '^[0-9a-f-]{36}$' then
    select s.id into v_series from public.post_series s
      where s.id = (v_payload->>'seriesId')::uuid and s.creator_id = v_revision.author_id;
    if v_series is null then
      v_series := v_post.series_id;
      v_repairs := v_repairs || 'series'::text;
    end if;
  elsif v_payload ? 'seriesId' then
    v_series := null;
  else
    v_series := v_post.series_id;
  end if;

  update public.posts set
    title = btrim(v_payload->>'title'),
    body = btrim(v_payload->>'body'),
    tag_id = v_target_tag,
    content_type = v_target_type,
    resource_data = v_target_data,
    usage_scenarios = v_scenarios,
    series_id = v_series,
    image_url = nullif(v_payload->>'coverUrl', ''),
    moderation_review_note = 'AI 自动审核通过：' || left(v_reason, 400),
    moderation_reviewed_by = null,
    moderation_reviewed_at = now(),
    updated_at = now()
  where id = v_job.post_id;

  if v_media is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'storage_path', m.storage_path,
      'thumbnail_path', m.thumbnail_path,
      'retina_thumbnail_path', m.retina_thumbnail_path,
      'width', m.width,
      'height', m.height,
      'media_kind', m.media_kind,
      'motion_video_path', m.motion_video_path,
      'motion_duration_ms', m.motion_duration_ms,
      'motion_has_audio', m.motion_has_audio,
      'hls_manifest_path', m.hls_manifest_path,
      'hls_status', m.hls_status,
      'hls_error', m.hls_error,
      'hls_updated_at', m.hls_updated_at
    )), '[]'::jsonb)
    into v_prev_media
    from public.post_media m
    where m.post_id = v_job.post_id;

    delete from public.post_media where post_id = v_job.post_id;
    insert into public.post_media(
      post_id, storage_path, sort_order,
      media_kind, motion_video_path, motion_duration_ms, motion_has_audio,
      thumbnail_path, retina_thumbnail_path, width, height,
      hls_manifest_path, hls_status, hls_error, hls_updated_at
    )
    select
      v_job.post_id,
      p.value,
      (p.ordinality - 1)::integer,
      case
        when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then 'video'
        when resolved.is_live then 'live_photo'
        else 'image'
      end,
      case
        when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then null
        when resolved.is_live then resolved.motion_path
        else null
      end,
      case
        when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then null
        when resolved.is_live then resolved.duration_ms
        else null
      end,
      case
        when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then false
        when resolved.is_live then coalesce(resolved.has_audio, false)
        else false
      end,
      coalesce(ma.thumbnail_path, prev.thumbnail_path),
      coalesce(ma.retina_thumbnail_path, prev.retina_thumbnail_path),
      coalesce(ma.width, prev.width),
      coalesce(ma.height, prev.height),
      case when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then prev.hls_manifest_path else null end,
      case
        when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$'
          then case when prev.hls_status is not null and prev.hls_status <> 'none' then prev.hls_status else 'pending' end
        else 'none'
      end,
      case when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then prev.hls_error else null end,
      case when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then coalesce(prev.hls_updated_at, now()) else null end
    from unnest(v_media) with ordinality as p(value, ordinality)
    left join lateral (
      select m.thumbnail_path, m.retina_thumbnail_path, m.width, m.height,
             m.media_kind, m.motion_video_path, m.motion_duration_ms, m.motion_has_audio
      from public.media_assets m
      where m.storage_path = p.value and m.user_id = v_revision.author_id
      limit 1
    ) ma on true
    left join lateral (
      select
        nullif(elem->>'thumbnail_path', '') as thumbnail_path,
        nullif(elem->>'retina_thumbnail_path', '') as retina_thumbnail_path,
        case when jsonb_typeof(elem->'width') = 'number' then (elem->>'width')::int else null end as width,
        case when jsonb_typeof(elem->'height') = 'number' then (elem->>'height')::int else null end as height,
        nullif(elem->>'media_kind', '') as media_kind,
        nullif(elem->>'motion_video_path', '') as motion_video_path,
        case when jsonb_typeof(elem->'motion_duration_ms') = 'number' then (elem->>'motion_duration_ms')::int else null end as motion_duration_ms,
        case when jsonb_typeof(elem->'motion_has_audio') = 'boolean' then (elem->>'motion_has_audio')::boolean else null end as motion_has_audio,
        nullif(elem->>'hls_manifest_path', '') as hls_manifest_path,
        nullif(elem->>'hls_status', '') as hls_status,
        nullif(elem->>'hls_error', '') as hls_error,
        case when elem->>'hls_updated_at' is not null then (elem->>'hls_updated_at')::timestamptz else null end as hls_updated_at
      from jsonb_array_elements(v_prev_media) as elem
      where elem->>'storage_path' = p.value
      limit 1
    ) prev on true
    left join lateral (
      select
        nullif(btrim(elem->>'motionVideoPath'), '') as motion_video_path,
        nullif(btrim(elem->>'kind'), '') as kind,
        case when jsonb_typeof(elem->'motionDurationMs') = 'number'
          then greatest(1, least(6000, round((elem->>'motionDurationMs')::numeric)::int)) else null end as duration_ms,
        case when jsonb_typeof(elem->'motionHasAudio') = 'boolean'
          then (elem->>'motionHasAudio')::boolean else null end as has_audio
      from jsonb_array_elements(
        case when jsonb_typeof(v_payload->'mediaMeta') = 'array' then v_payload->'mediaMeta' else '[]'::jsonb end
      ) as elem
      where elem->>'path' = p.value
      limit 1
    ) meta on true
    cross join lateral (
      select
        case
          when meta.motion_video_path is not null
            and meta.motion_video_path ~* ('^' || v_revision.author_id::text || '/[0-9a-f-]{36}-motion\.mp4$')
            and (
              exists (
                select 1 from public.media_assets owner_ma
                where owner_ma.user_id = v_revision.author_id
                  and owner_ma.media_kind = 'live_photo'
                  and owner_ma.motion_video_path = meta.motion_video_path
              )
              or (prev.media_kind = 'live_photo' and prev.motion_video_path = meta.motion_video_path)
            )
          then meta.motion_video_path
          else null
        end as valid_meta_motion_path
    ) vm
    cross join lateral (
      select
        coalesce(
          vm.valid_meta_motion_path,
          case when ma.media_kind = 'live_photo' and ma.motion_video_path is not null then ma.motion_video_path else null end,
          case when prev.media_kind = 'live_photo' and prev.motion_video_path is not null then prev.motion_video_path else null end
        ) as motion_path,
        coalesce(meta.duration_ms, ma.motion_duration_ms, prev.motion_duration_ms) as duration_ms,
        coalesce(meta.has_audio, ma.motion_has_audio, prev.motion_has_audio, false) as has_audio,
        (
          coalesce(meta.kind, ma.media_kind, prev.media_kind) = 'live_photo'
          and coalesce(
            vm.valid_meta_motion_path,
            case when ma.media_kind = 'live_photo' and ma.motion_video_path is not null then ma.motion_video_path else null end,
            case when prev.media_kind = 'live_photo' and prev.motion_video_path is not null then prev.motion_video_path else null end
          ) is not null
        ) as is_live
    ) resolved;
  end if;

  delete from public.post_topics where post_id = v_job.post_id;
  insert into public.post_topics(post_id, topic_id)
    select v_job.post_id, t.id from public.interest_tags t
    where t.name = any(v_topic_names) and t.channel = 'ai' and t.kind = 'tag' and t.active and t.moderation_status = 'approved';

  update public.post_revisions
    set status = 'approved', review_note = 'AI 自动审核通过：' || left(v_reason, 400), reviewed_at = now(), reviewed_by = null, updated_at = now()
    where id = v_revision.id and status = 'pending';

  update public.ai_revision_reviews
    set status = 'approved', verdict = 'approve', reason = v_reason, suggestions = '[]'::jsonb,
        decision = p_outcome, risk_level = p_outcome->>'riskLevel',
        risk_types = coalesce(array(select jsonb_array_elements_text(p_outcome->'riskTypes')), '{}'),
        model = p_outcome->>'model', policy_version = p_outcome->>'policyVersion',
        input_tokens = coalesce((p_outcome->>'inputTokens')::integer, 0),
        output_tokens = coalesce((p_outcome->>'outputTokens')::integer, 0),
        elapsed_ms = coalesce((p_outcome->>'elapsedMs')::integer, 0),
        finished_at = now(), locked_at = null, updated_at = now()
    where id = v_job.id;

  insert into public.moderation_audit_logs(actor_id, action, target_type, target_id, reason, details)
  values (null, 'ai_revision_auto_approved', 'post', v_job.post_id::text, left(v_reason, 500),
    jsonb_build_object('job_id', v_job.id, 'changed_fields', v_job.changed_fields, 'policy_version', p_outcome->>'policyVersion', 'degraded', p_outcome->'degraded'));

  v_applied := true;
  return jsonb_build_object('applied', v_applied, 'status', 'approved', 'jobId', v_job.id);
end
$$;
revoke all on function public.finish_ai_revision_review(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.finish_ai_revision_review(uuid, jsonb) to service_role;

create or replace function public.apply_ai_post_revision(p_post_id uuid, p_review_note text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  revision public.post_revisions%rowtype;
  current_post public.posts%rowtype;
  target_tag_id bigint;
  target_type text;
  target_data jsonb;
  target_scenarios text[];
  topic_names text[];
  media_paths text[];
  prev_media jsonb := '[]'::jsonb;
begin
  if not public.has_staff_permission('ai.review') then raise exception '需要 AI 内容审核权限'; end if;
  select * into revision from public.post_revisions where post_id = p_post_id and status = 'pending' for update;
  if not found then raise exception '待审核修改不存在'; end if;
  select * into current_post from public.posts where id = p_post_id for update;
  if not found or current_post.channel <> 'ai' or current_post.status <> 'published' or current_post.author_id <> revision.author_id then
    raise exception 'AI 资源已不可用，无法应用修改';
  end if;
  if char_length(btrim(revision.payload->>'title')) not between 1 and 80 or char_length(btrim(revision.payload->>'body')) not between 1 and 5000 then
    raise exception '待审核内容无效';
  end if;
  target_type := revision.payload->>'contentType';
  if target_type not in ('knowledge_article','agent','skill','prompt','ai_tool','tutorial') then raise exception 'AI 内容类型无效'; end if;
  if not exists(select 1 from public.ai_resource_types where resource_type = target_type and enabled) then raise exception 'AI 资源类型已停用'; end if;
  target_data := coalesce(revision.payload->'resourceData','{}'::jsonb);
  if jsonb_typeof(target_data) <> 'object' then raise exception 'AI 资源字段无效'; end if;
  select id into target_tag_id from public.interest_tags where name = revision.payload->>'tag' and channel = 'ai' and kind = 'category' and active and merged_into_id is null;
  if target_tag_id is null then raise exception 'AI 分类已失效'; end if;
  if jsonb_typeof(revision.payload->'mediaPaths') is distinct from 'array' then raise exception '媒体列表无效'; end if;
  if jsonb_array_length(revision.payload->'mediaPaths') > 9 or exists(select 1 from jsonb_array_elements_text(revision.payload->'mediaPaths') p where p !~ ('^' || revision.author_id::text || '/[^/]{1,255}$')) then raise exception '媒体路径无效'; end if;
  select coalesce(array_agg(value), '{}') into media_paths from jsonb_array_elements_text(revision.payload->'mediaPaths') as paths(value);
  if jsonb_typeof(revision.payload->'topics') is distinct from 'array' then raise exception '标签列表无效'; end if;
  select coalesce(array_agg(value), '{}') into topic_names from jsonb_array_elements_text(revision.payload->'topics') as topics(value);
  if cardinality(topic_names) > 5 or cardinality(topic_names) <> (select count(distinct value) from unnest(topic_names) value)
    or exists(select 1 from unnest(topic_names) n left join public.interest_tags t on t.name = n and t.channel = 'ai' and t.kind = 'tag' and t.active and t.moderation_status = 'approved' where t.id is null) then raise exception 'AI 标签无效'; end if;
  if jsonb_typeof(coalesce(revision.payload->'usageScenarios','[]'::jsonb)) <> 'array'
    or jsonb_array_length(coalesce(revision.payload->'usageScenarios','[]'::jsonb)) > 6
    or exists(select 1 from jsonb_array_elements_text(coalesce(revision.payload->'usageScenarios','[]'::jsonb)) as scenarios(value) where value not in ('learning','programming','writing','office','creation','life')) then raise exception 'AI 使用场景无效'; end if;
  select coalesce(array_agg(distinct value), '{}') into target_scenarios from jsonb_array_elements_text(coalesce(revision.payload->'usageScenarios','[]'::jsonb)) as scenarios(value);
  perform set_config('heika.apply_review_post_id', p_post_id::text, true);
  update public.posts set title = btrim(revision.payload->>'title'), body = btrim(revision.payload->>'body'), tag_id = target_tag_id,
    content_type = target_type, resource_data = target_data, usage_scenarios = target_scenarios, image_url = nullif(revision.payload->>'coverUrl',''),
    moderation_review_note = p_review_note, moderation_reviewed_at = now(), moderation_reviewed_by = auth.uid(), updated_at = now()
    where id = p_post_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'storage_path', m.storage_path,
    'thumbnail_path', m.thumbnail_path,
    'retina_thumbnail_path', m.retina_thumbnail_path,
    'width', m.width,
    'height', m.height,
    'media_kind', m.media_kind,
    'motion_video_path', m.motion_video_path,
    'motion_duration_ms', m.motion_duration_ms,
    'motion_has_audio', m.motion_has_audio,
    'hls_manifest_path', m.hls_manifest_path,
    'hls_status', m.hls_status,
    'hls_error', m.hls_error,
    'hls_updated_at', m.hls_updated_at
  )), '[]'::jsonb)
  into prev_media
  from public.post_media m
  where m.post_id = p_post_id;

  delete from public.post_media where post_id = p_post_id;
  insert into public.post_media(
    post_id, storage_path, sort_order,
    media_kind, motion_video_path, motion_duration_ms, motion_has_audio,
    thumbnail_path, retina_thumbnail_path, width, height,
    hls_manifest_path, hls_status, hls_error, hls_updated_at
  )
  select
    p_post_id,
    p.value,
    (p.ordinality - 1)::integer,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then 'video'
      when resolved.is_live then 'live_photo'
      else 'image'
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then null
      when resolved.is_live then resolved.motion_path
      else null
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then null
      when resolved.is_live then resolved.duration_ms
      else null
    end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then false
      when resolved.is_live then coalesce(resolved.has_audio, false)
      else false
    end,
    coalesce(ma.thumbnail_path, prev.thumbnail_path),
    coalesce(ma.retina_thumbnail_path, prev.retina_thumbnail_path),
    coalesce(ma.width, prev.width),
    coalesce(ma.height, prev.height),
    case when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then prev.hls_manifest_path else null end,
    case
      when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$'
        then case when prev.hls_status is not null and prev.hls_status <> 'none' then prev.hls_status else 'pending' end
      else 'none'
    end,
    case when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then prev.hls_error else null end,
    case when lower(coalesce(p.value, '')) ~ '\.(mp4|webm|mov|m4v)$' then coalesce(prev.hls_updated_at, now()) else null end
  from unnest(media_paths) with ordinality as p(value, ordinality)
  left join lateral (
    select m.thumbnail_path, m.retina_thumbnail_path, m.width, m.height,
           m.media_kind, m.motion_video_path, m.motion_duration_ms, m.motion_has_audio
    from public.media_assets m
    where m.storage_path = p.value and m.user_id = revision.author_id
    limit 1
  ) ma on true
  left join lateral (
    select
      nullif(elem->>'thumbnail_path', '') as thumbnail_path,
      nullif(elem->>'retina_thumbnail_path', '') as retina_thumbnail_path,
      case when jsonb_typeof(elem->'width') = 'number' then (elem->>'width')::int else null end as width,
      case when jsonb_typeof(elem->'height') = 'number' then (elem->>'height')::int else null end as height,
      nullif(elem->>'media_kind', '') as media_kind,
      nullif(elem->>'motion_video_path', '') as motion_video_path,
      case when jsonb_typeof(elem->'motion_duration_ms') = 'number' then (elem->>'motion_duration_ms')::int else null end as motion_duration_ms,
      case when jsonb_typeof(elem->'motion_has_audio') = 'boolean' then (elem->>'motion_has_audio')::boolean else null end as motion_has_audio,
      nullif(elem->>'hls_manifest_path', '') as hls_manifest_path,
      nullif(elem->>'hls_status', '') as hls_status,
      nullif(elem->>'hls_error', '') as hls_error,
      case when elem->>'hls_updated_at' is not null then (elem->>'hls_updated_at')::timestamptz else null end as hls_updated_at
    from jsonb_array_elements(prev_media) as elem
    where elem->>'storage_path' = p.value
    limit 1
  ) prev on true
  left join lateral (
    select
      nullif(btrim(elem->>'motionVideoPath'), '') as motion_video_path,
      nullif(btrim(elem->>'kind'), '') as kind,
      case when jsonb_typeof(elem->'motionDurationMs') = 'number'
        then greatest(1, least(6000, round((elem->>'motionDurationMs')::numeric)::int)) else null end as duration_ms,
      case when jsonb_typeof(elem->'motionHasAudio') = 'boolean'
        then (elem->>'motionHasAudio')::boolean else null end as has_audio
    from jsonb_array_elements(
      case when jsonb_typeof(revision.payload->'mediaMeta') = 'array' then revision.payload->'mediaMeta' else '[]'::jsonb end
    ) as elem
    where elem->>'path' = p.value
    limit 1
  ) meta on true
  cross join lateral (
    select
      case
        when meta.motion_video_path is not null
          and meta.motion_video_path ~* ('^' || revision.author_id::text || '/[0-9a-f-]{36}-motion\.mp4$')
          and (
            exists (
              select 1 from public.media_assets owner_ma
              where owner_ma.user_id = revision.author_id
                and owner_ma.media_kind = 'live_photo'
                and owner_ma.motion_video_path = meta.motion_video_path
            )
            or (prev.media_kind = 'live_photo' and prev.motion_video_path = meta.motion_video_path)
          )
        then meta.motion_video_path
        else null
      end as valid_meta_motion_path
  ) vm
  cross join lateral (
    select
      coalesce(
        vm.valid_meta_motion_path,
        case when ma.media_kind = 'live_photo' and ma.motion_video_path is not null then ma.motion_video_path else null end,
        case when prev.media_kind = 'live_photo' and prev.motion_video_path is not null then prev.motion_video_path else null end
      ) as motion_path,
      coalesce(meta.duration_ms, ma.motion_duration_ms, prev.motion_duration_ms) as duration_ms,
      coalesce(meta.has_audio, ma.motion_has_audio, prev.motion_has_audio, false) as has_audio,
      (
        coalesce(meta.kind, ma.media_kind, prev.media_kind) = 'live_photo'
        and coalesce(
          vm.valid_meta_motion_path,
          case when ma.media_kind = 'live_photo' and ma.motion_video_path is not null then ma.motion_video_path else null end,
          case when prev.media_kind = 'live_photo' and prev.motion_video_path is not null then prev.motion_video_path else null end
        ) is not null
      ) as is_live
  ) resolved;

  delete from public.post_topics where post_id = p_post_id;
  insert into public.post_topics(post_id, topic_id)
    select p_post_id, t.id from public.interest_tags t where t.name = any(topic_names) and t.channel = 'ai' and t.kind = 'tag' and t.active and t.moderation_status = 'approved';
  update public.post_revisions set status = 'approved', review_note = p_review_note, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now() where id = revision.id;
  return jsonb_build_object('id', p_post_id, 'status', 'published', 'revision_applied', true);
end
$$;
revoke all on function public.apply_ai_post_revision(uuid, text) from public, anon;
grant execute on function public.apply_ai_post_revision(uuid, text) to authenticated;

notify pgrst, 'reload schema';
