-- ============================================================================
-- Security Hardening Migration (20261228090000)
-- Fully idempotent & schema-guarded; preserves normal service_role operations.
--
-- 1) Lock down client writes on student_quiz_attempts, student_verifications,
--    member_flip_boosts, member_ai_credit_grants, support_ai_usage (keep own SELECT).
-- 2) Deduplicate member_ai_credit_grants (source = 'membership') and enforce
--    partial unique index on (user_id, period) where source = 'membership'.
-- 3) Rewrite consume_member_ai_credit for atomic multi-row FOR UPDATE deduction.
-- 4) Restrict count_post_feed_stats (<=200 ids) & increment_app_view_count to service_role.
-- 5) Harden heika_banner_track (ignore spoofed p_user, clamp p_duration, revoke PUBLIC).
-- 6) Harden dm_forward (dm_permission_allows, pending dm_requests, 40/min rate limit).
-- 7) Harden dm_permission_allows against cross-user privacy probing.
-- 8) Revoke public/anon/authenticated access on archive schema if present.
-- 9) Add atomic service_role helper RPCs:
--    increment_captcha_attempt, increment_email_code_attempt, claim_signup_ticket
--    (attempt helpers return true only while the incremented count remains < p_max).
-- 10) Add verified visibility + not notes_private guards to posts (posts_read),
--     post_media (media_read), post-covers thumbnails (covers_read_thumbnails),
--     and post-videos (post_videos_read, with content.review staff access).
--     Deliberately leaves post-covers (covers_read) untouched due to its
--     pre-existing unrestricted media_assets OR branch.
-- 11) Expand post-videos bucket allowed_mime_types to include supported audio MIME
--     types via idempotent array union.
-- ============================================================================

-- ============================================================================
-- 1. Revoke client writes on sensitive membership/student/AI usage tables
--    (keep user SELECT-own policies intact; service_role retains full access)
-- ============================================================================
do $$
declare
  v_table text;
  v_pol record;
  v_tables text[] := array[
    'student_quiz_attempts',
    'student_verifications',
    'member_flip_boosts',
    'member_ai_credit_grants',
    'support_ai_usage'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass('public.' || v_table) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format('revoke insert, update, delete on table public.%I from public, anon, authenticated', v_table);
      execute format('grant all on table public.%I to service_role', v_table);

      -- Drop any client-facing write policies (INSERT / UPDATE / DELETE / ALL)
      for v_pol in
        select pol.policyname
          from pg_policies pol
         where pol.schemaname = 'public'
           and pol.tablename = v_table
           and pol.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
           and (
             'public' = any(pol.roles)
             or 'anon' = any(pol.roles)
             or 'authenticated' = any(pol.roles)
           )
      loop
        execute format('drop policy if exists %I on public.%I', v_pol.policyname, v_table);
      end loop;
    end if;
  end loop;
end $$;

-- Explicit named policy drops (redundant safety guard, 100% idempotent)
do $$
begin
  if to_regclass('public.student_quiz_attempts') is not null then
    drop policy if exists student_quiz_attempts_insert on public.student_quiz_attempts;
    drop policy if exists student_quiz_attempts_update on public.student_quiz_attempts;
  end if;
  if to_regclass('public.student_verifications') is not null then
    drop policy if exists student_verifications_insert on public.student_verifications;
    drop policy if exists student_verifications_update on public.student_verifications;
  end if;
  if to_regclass('public.member_flip_boosts') is not null then
    drop policy if exists member_flip_boosts_own_insert on public.member_flip_boosts;
    drop policy if exists member_flip_boosts_own_update on public.member_flip_boosts;
  end if;
end $$;

-- ============================================================================
-- 2. Deduplicate public.member_ai_credit_grants (source = 'membership')
--    and create partial unique index on (user_id, period)
-- ============================================================================
do $$
begin
  if to_regclass('public.member_ai_credit_grants') is not null then
    with ranked as (
      select
        id,
        user_id,
        period,
        amount,
        used,
        expires_at,
        row_number() over (partition by user_id, period order by created_at asc, id asc) as rn,
        count(*) over (partition by user_id, period) as grp_cnt,
        max(amount) over (partition by user_id, period) as max_amount,
        max(used) over (partition by user_id, period) as max_used,
        bool_or(expires_at is null) over (partition by user_id, period) as has_null_expiry,
        max(expires_at) over (partition by user_id, period) as max_expiry
      from public.member_ai_credit_grants
      where source = 'membership'
    ),
    updated_keepers as (
      update public.member_ai_credit_grants g
         set amount = greatest(r.max_amount, r.max_used, 1),
             used = greatest(0, r.max_used),
             expires_at = case when r.has_null_expiry then null else r.max_expiry end
        from ranked r
       where g.id = r.id
         and r.rn = 1
         and r.grp_cnt > 1
         and (
           g.amount is distinct from greatest(r.max_amount, r.max_used, 1)
           or g.used is distinct from greatest(0, r.max_used)
           or g.expires_at is distinct from (case when r.has_null_expiry then null else r.max_expiry end)
         )
      returning g.id
    )
    delete from public.member_ai_credit_grants g
     using ranked r
     where g.id = r.id
       and r.rn > 1;

    create unique index if not exists member_ai_credit_grants_membership_unique_idx
      on public.member_ai_credit_grants (user_id, period)
      where source = 'membership';
  end if;
end $$;

-- ============================================================================
-- 3. Fix public.consume_member_ai_credit(uuid, integer)
--    Atomic advisory lock + FOR UPDATE row locks + multi-row deduction in
--    expires_at ASC order; returns false if remaining < p_amount or deducted < p_amount.
-- ============================================================================
do $$
begin
  if to_regclass('public.member_ai_credit_grants') is not null then
    execute $sql$
      create or replace function public.consume_member_ai_credit(p_user_id uuid, p_amount integer default 1)
      returns boolean
      language plpgsql
      volatile
      security definer
      set search_path = ''
      as $body$
      declare
        v_remaining bigint := 0;
        v_left integer := p_amount;
        v_deducted integer := 0;
        v_take integer := 0;
        v_row record;
      begin
        if p_user_id is null or p_amount is null or p_amount < 1 then
          return false;
        end if;
        if coalesce(auth.role(), '') <> 'service_role'
           and p_user_id is distinct from auth.uid() then
          return false;
        end if;

        perform pg_catalog.pg_advisory_xact_lock(
          pg_catalog.hashtextextended(p_user_id::text || ':member-ai', 0)
        );

        -- Lock all matching unexpired grant rows with available balance
        select coalesce(pg_catalog.sum(locked.avail), 0)::bigint
          into v_remaining
          from (
            select greatest(0, g.amount - g.used) as avail
              from public.member_ai_credit_grants g
             where g.user_id = p_user_id
               and (g.expires_at is null or g.expires_at > pg_catalog.now())
               and g.used < g.amount
             order by g.expires_at asc nulls last, g.created_at asc, g.id asc
             for update
          ) locked;

        if v_remaining < p_amount then
          return false;
        end if;

        begin
          for v_row in
            select g.id, (g.amount - g.used) as avail
              from public.member_ai_credit_grants g
             where g.user_id = p_user_id
               and (g.expires_at is null or g.expires_at > pg_catalog.now())
               and g.used < g.amount
             order by g.expires_at asc nulls last, g.created_at asc, g.id asc
             for update
          loop
            exit when v_left <= 0;
            v_take := least(v_left, v_row.avail);
            if v_take > 0 then
              update public.member_ai_credit_grants g
                 set used = g.used + v_take
               where g.id = v_row.id
                 and g.used + v_take <= g.amount;
              if found then
                v_left := v_left - v_take;
                v_deducted := v_deducted + v_take;
              end if;
            end if;
          end loop;

          if v_deducted < p_amount then
            raise exception 'insufficient_member_ai_credit' using errcode = 'P0001';
          end if;
        exception
          when sqlstate 'P0001' then
            return false;
        end;

        return true;
      end;
      $body$;
    $sql$;

    revoke all on function public.consume_member_ai_credit(uuid, integer) from public, anon;
    grant execute on function public.consume_member_ai_credit(uuid, integer) to authenticated, service_role;
  end if;
end $$;

-- ============================================================================
-- 4. Harden 20261228080000 RPCs: count_post_feed_stats & increment_app_view_count
-- ============================================================================
do $$
begin
  if to_regclass('public.posts') is not null
     and to_regclass('public.comments') is not null
     and to_regclass('public.bookmarks') is not null then
    execute $sql$
      create or replace function public.count_post_feed_stats(p_post_ids uuid[])
      returns table (
        post_id uuid,
        comment_count bigint,
        bookmark_count bigint
      )
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        with target_posts as (
          select distinct p.id
          from unnest(coalesce(p_post_ids, array[]::uuid[])) as u(pid)
          join public.posts p
            on p.id = u.pid
           and p.status = 'published'
           and p.visibility = 'public'
          where coalesce(cardinality(p_post_ids), 0) <= 200
        ),
        c_counts as (
          select c.post_id, count(*)::bigint as cnt
          from public.comments c
          join target_posts tp on tp.id = c.post_id
          where c.status = 'visible'
            and c.deleted_at is null
          group by c.post_id
        ),
        b_counts as (
          select b.post_id, count(*)::bigint as cnt
          from public.bookmarks b
          join target_posts tp on tp.id = b.post_id
          group by b.post_id
        )
        select
          tp.id as post_id,
          coalesce(cc.cnt, 0)::bigint as comment_count,
          coalesce(bc.cnt, 0)::bigint as bookmark_count
        from target_posts tp
        left join c_counts cc on cc.post_id = tp.id
        left join b_counts bc on bc.post_id = tp.id;
      $body$;
    $sql$;
  end if;

  if to_regprocedure('public.count_post_feed_stats(uuid[])') is not null then
    revoke all on function public.count_post_feed_stats(uuid[]) from public, anon, authenticated;
    grant execute on function public.count_post_feed_stats(uuid[]) to service_role;
  end if;

  if to_regprocedure('public.increment_app_view_count(uuid)') is not null then
    revoke all on function public.increment_app_view_count(uuid) from public, anon, authenticated;
    grant execute on function public.increment_app_view_count(uuid) to service_role;
  end if;
end $$;

-- ============================================================================
-- 5. Harden public.heika_banner_track
--    Always ignore spoofable p_user (use auth.uid()), clamp p_duration to [0, 3600000],
--    and revoke execute from PUBLIC (keep anon, authenticated, service_role).
-- ============================================================================
do $$
begin
  if to_regclass('public.home_banners') is not null
     and to_regclass('public.home_banner_events') is not null then
    execute $sql$
      create or replace function public.heika_banner_track(
        p_banner uuid,
        p_event text,
        p_platform text,
        p_session text,
        p_duration integer default null,
        p_user uuid default null
      )
      returns jsonb
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        v_day date := (pg_catalog.now() at time zone 'Asia/Shanghai')::date;
        v_user_id uuid := auth.uid();
        v_duration integer := greatest(0, least(3600000, coalesce(p_duration, 0)));
        v_banner public.home_banners;
        v_existing public.home_banner_events;
        v_hits integer := 1;
      begin
        -- Keep p_user parameter strictly for signature compatibility; never trust caller input.
        if p_event not in ('impression', 'click', 'video_start', 'video_complete') then
          raise exception 'event_invalid';
        end if;
        if p_platform not in ('app', 'web') then
          raise exception 'platform_invalid';
        end if;
        if p_session is null or pg_catalog.char_length(p_session) < 6 or pg_catalog.char_length(p_session) > 64 then
          raise exception 'session_invalid';
        end if;

        select * into v_banner from public.home_banners where id = p_banner;
        if not found or not v_banner.enabled or v_banner.status <> 'published' then
          raise exception 'banner_unavailable';
        end if;

        select * into v_existing from public.home_banner_events
         where banner_id = p_banner and event = p_event and platform = p_platform
           and day = v_day and session_key = p_session;

        if found and p_event in ('impression', 'click') and v_existing.last_at > pg_catalog.now() - interval '30 seconds' then
          update public.home_banner_events
             set last_at = pg_catalog.now(),
                 user_id = coalesce(user_id, v_user_id)
           where banner_id = p_banner and event = p_event and platform = p_platform
             and day = v_day and session_key = p_session;
          return pg_catalog.jsonb_build_object('recorded', false, 'reason', 'throttled');
        end if;

        if found and p_event = 'video_complete' and v_existing.last_at > pg_catalog.now() - interval '3 seconds' then
          return pg_catalog.jsonb_build_object('recorded', false, 'reason', 'throttled');
        end if;

        insert into public.home_banner_events (banner_id, event, platform, day, session_key, user_id, hits, duration_ms, first_at, last_at)
        values (p_banner, p_event, p_platform, v_day, p_session, v_user_id, v_hits, v_duration, pg_catalog.now(), pg_catalog.now())
        on conflict (banner_id, event, platform, day, session_key) do update
          set hits = public.home_banner_events.hits + 1,
              duration_ms = public.home_banner_events.duration_ms + coalesce(excluded.duration_ms, 0),
              last_at = pg_catalog.now(),
              user_id = coalesce(public.home_banner_events.user_id, excluded.user_id);

        return pg_catalog.jsonb_build_object('recorded', true);
      end;
      $body$;
    $sql$;

    revoke all on function public.heika_banner_track(uuid, text, text, text, integer, uuid) from public;
    grant execute on function public.heika_banner_track(uuid, text, text, text, integer, uuid) to anon, authenticated, service_role;
  end if;
end $$;

-- ============================================================================
-- 6. Harden public.dm_permission_allows(sender uuid, recipient uuid)
--    Reject cross-user privacy probing while preserving internal SECURITY DEFINER
--    calls from dm_send_v2 / dm_forward / dm_request_send and service_role calls.
-- ============================================================================
do $$
begin
  if to_regclass('public.browsing_preferences') is not null
     and to_regclass('public.creator_follows') is not null then
    execute $sql$
      create or replace function public.dm_permission_allows(sender uuid, recipient uuid)
      returns boolean
      language plpgsql
      stable
      security definer
      set search_path = ''
      as $body$
      declare
        v_allowed boolean;
      begin
        if sender is null or recipient is null then
          return false;
        end if;

        -- Prevent authenticated clients from probing whether other users can DM a recipient.
        -- Inside dm_send_v2 / dm_forward / dm_request_send (SECURITY DEFINER), auth.uid()
        -- remains the real caller UUID matching sender.
        if coalesce(auth.role(), '') = 'authenticated'
           and (auth.uid() is null or sender is distinct from auth.uid()) then
          return false;
        end if;
        if auth.uid() is not null
           and coalesce(auth.role(), '') <> 'service_role'
           and sender is distinct from auth.uid() then
          return false;
        end if;

        select case coalesce((select bp.dm_permission from public.browsing_preferences bp where bp.user_id = recipient), 'everyone')
          when 'nobody' then false
          when 'following' then exists (
            select 1 from public.creator_follows cf
             where cf.follower_id = recipient and cf.creator_id = sender
          )
          when 'mutual' then exists (
            select 1 from public.creator_follows a
            join public.creator_follows b
              on a.follower_id = b.creator_id and a.creator_id = b.follower_id
             where a.follower_id = sender and a.creator_id = recipient
          )
          else true
        end into v_allowed;

        return coalesce(v_allowed, false);
      end;
      $body$;
    $sql$;

    revoke all on function public.dm_permission_allows(uuid, uuid) from public, anon;
    grant execute on function public.dm_permission_allows(uuid, uuid) to authenticated, service_role;
  end if;
end $$;

-- ============================================================================
-- 7. Harden public.dm_forward(source_message uuid, to_room uuid, nonce uuid)
--    Add dm_permission_allows, pending dm_requests check, and 40/min rate limit
--    matching public.dm_send_v2.
-- ============================================================================
do $$
begin
  if to_regclass('public.dm_messages') is not null
     and to_regclass('public.dm_conversations') is not null
     and to_regclass('public.user_blocks') is not null
     and to_regclass('public.dm_requests') is not null
     and to_regclass('public.dm_send_counters') is not null
     and to_regprocedure('public.dm_permission_allows(uuid, uuid)') is not null then
    execute $sql$
      create or replace function public.dm_forward(
        source_message uuid, to_room uuid, nonce uuid
      )
      returns public.dm_messages
      language plpgsql
      security definer
      set search_path = ''
      as $body$
      declare
        me uuid := auth.uid();
        src public.dm_messages;
        peer uuid;
        result public.dm_messages;
        new_kind text;
        new_meta jsonb;
        pending_request boolean;
      begin
        if me is null then raise exception '请先登录'; end if;
        select * into src from public.dm_messages where id = source_message;
        if not found or coalesce(src.recalled, false) then raise exception '原消息不可用'; end if;
        -- Source must be a conversation the viewer belongs to.
        if not exists (select 1 from public.dm_conversations
                       where id = src.conversation_id and me in (user_a, user_b)) then
          raise exception '无权访问原消息';
        end if;
        select case when user_a = me then user_b else user_a end into peer
          from public.dm_conversations where id = to_room and me in (user_a, user_b);
        if peer is null then raise exception '无权访问目标会话'; end if;

        -- 屏蔽关系优先于一切私信权限。
        if exists (select 1 from public.user_blocks
                   where (owner_id = me and blocked_id = peer) or (owner_id = peer and blocked_id = me)) then
          raise exception '对方暂不接受私聊';
        end if;
        if not public.dm_permission_allows(me, peer) then
          raise exception '对方暂不接受私聊';
        end if;

        -- 存在待处理的陌生人请求时，必须等待对方接受，不能通过转发绕过。
        select exists (
          select 1 from public.dm_requests
           where sender_id = me and recipient_id = peer and status = 'pending'
        ) into pending_request;
        if pending_request then raise exception '消息请求待对方接受后才能继续发送'; end if;

        -- 幂等重放：同一发送者 + nonce 永远返回原消息。
        select * into result from public.dm_messages
         where client_nonce = nonce and sender_id = me and conversation_id = to_room;
        if found then return result; end if;

        -- 与 dm_send_v2 对齐的每分钟限流（40 条/分钟，共用 advisory lock 与计数表）。
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(me::text));
        if (select count(*) from public.dm_messages where sender_id = me and created_at > pg_catalog.now() - interval '1 minute') >= 40 then
          insert into public.dm_send_counters (user_id, window_start, sent, blocked)
            values (me, pg_catalog.date_trunc('minute', pg_catalog.now()), 0, 1)
            on conflict (user_id, window_start) do update set blocked = public.dm_send_counters.blocked + 1;
          raise exception '发送过于频繁，请稍后重试';
        end if;

        new_kind := case when src.message_type in ('image','video','file') then 'forward' else src.message_type end;
        new_meta := pg_catalog.jsonb_build_object('forward', true, 'source_type', src.message_type);
        if src.message_type in ('image','video','file') then
          -- Keep only a reference + summary; do not carry the private storage path.
          new_meta := new_meta || pg_catalog.jsonb_build_object('media_ref', src.id, 'source_room', src.conversation_id);
        end if;

        insert into public.dm_messages
          (id, conversation_id, sender_id, body, message_type, client_nonce, metadata)
        values
          (nonce, to_room, me, src.body, new_kind, nonce, new_meta)
        returning * into result;

        insert into public.dm_send_counters (user_id, window_start, sent, blocked)
          values (me, pg_catalog.date_trunc('minute', pg_catalog.now()), 1, 0)
          on conflict (user_id, window_start) do update set sent = public.dm_send_counters.sent + 1;

        return result;
      end;
      $body$;
    $sql$;

    revoke all on function public.dm_forward(uuid, uuid, uuid) from public, anon;
    grant execute on function public.dm_forward(uuid, uuid, uuid) to authenticated;
  end if;
end $$;

-- ============================================================================
-- 8. Harden archive schema (revoke access from public, anon, authenticated)
-- ============================================================================
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'archive') then
    revoke all on schema archive from public, anon, authenticated;
    revoke all on all tables in schema archive from public, anon, authenticated;
    revoke all on all sequences in schema archive from public, anon, authenticated;
    revoke all on all functions in schema archive from public, anon, authenticated;
    grant usage on schema archive to service_role;
    grant all on all tables in schema archive to service_role;
  end if;
end $$;

-- ============================================================================
-- 9. Atomic helper RPCs for Fix Stream 1 (service_role only)
--    - increment_captcha_attempt(p_id uuid, p_max integer) -> boolean
--    - increment_email_code_attempt(p_id uuid, p_max integer) -> boolean
--    - claim_signup_ticket(p_ticket text) -> boolean (casts to signup_tickets.ticket uuid)
-- ============================================================================
do $$
begin
  if to_regclass('public.captcha_challenges') is not null then
    execute $sql$
      create or replace function public.increment_captcha_attempt(p_id uuid, p_max integer)
      returns boolean
      language plpgsql
      volatile
      security definer
      set search_path = public
      as $body$
      declare
        v_new_attempts integer;
      begin
        if p_id is null or p_max is null or p_max < 1 then
          return false;
        end if;
        update public.captcha_challenges
           set attempts = coalesce(attempts, 0) + 1
         where id = p_id
           and coalesce(solved, false) = false
           and coalesce(attempts, 0) < p_max
        returning attempts into v_new_attempts;
        if not found then
          return false;
        end if;
        return v_new_attempts < p_max;
      end;
      $body$;
    $sql$;

    revoke all on function public.increment_captcha_attempt(uuid, integer) from public, anon, authenticated;
    grant execute on function public.increment_captcha_attempt(uuid, integer) to service_role;
  end if;

  if to_regclass('public.email_verification_codes') is not null then
    execute $sql$
      create or replace function public.increment_email_code_attempt(p_id uuid, p_max integer)
      returns boolean
      language plpgsql
      volatile
      security definer
      set search_path = public
      as $body$
      declare
        v_new_attempts integer;
      begin
        if p_id is null or p_max is null or p_max < 1 then
          return false;
        end if;
        update public.email_verification_codes
           set attempts = coalesce(attempts, 0) + 1
         where id = p_id
           and consumed_at is null
           and coalesce(attempts, 0) < p_max
        returning attempts into v_new_attempts;
        if not found then
          return false;
        end if;
        return v_new_attempts < p_max;
      end;
      $body$;
    $sql$;

    revoke all on function public.increment_email_code_attempt(uuid, integer) from public, anon, authenticated;
    grant execute on function public.increment_email_code_attempt(uuid, integer) to service_role;
  end if;

  if to_regclass('public.signup_tickets') is not null then
    execute $sql$
      create or replace function public.claim_signup_ticket(p_ticket text)
      returns boolean
      language plpgsql
      volatile
      security definer
      set search_path = public
      as $body$
      declare
        v_ticket uuid;
      begin
        if p_ticket is null or btrim(p_ticket) = '' then
          return false;
        end if;
        begin
          v_ticket := btrim(p_ticket)::uuid;
        exception
          when invalid_text_representation then
            return false;
        end;

        update public.signup_tickets
           set used = true
         where ticket = v_ticket
           and used = false
           and expires_at > now();
        return found;
      end;
      $body$;
    $sql$;

    revoke all on function public.claim_signup_ticket(text) from public, anon, authenticated;
    grant execute on function public.claim_signup_ticket(text) to service_role;
  end if;
end $$;

-- ============================================================================
-- 10. Verified visibility guards on posts (posts_read), post_media (media_read),
--     post-covers thumbnails (covers_read_thumbnails), and post-videos
--     (post_videos_read). posts.visibility allows ('public','mutual','custom','private')
--     and posts.visible_to_user_ids is uuid[].
--     NOTE: storage.objects policy covers_read (post-covers) is intentionally NOT
--     modified here because 20261124140000_media_integrity_and_tracking.sql added an
--     unrestricted media_assets OR branch that must be audited alongside staged
--     uploads/revisions before tightening covers_read.
-- ============================================================================
do $$
begin
  if to_regclass('public.posts') is not null
     and to_regclass('public.profiles') is not null
     and to_regclass('public.creator_follows') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visibility')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visible_to_user_ids')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'notes_private')
     and to_regprocedure('public.is_admin()') is not null
     and to_regprocedure('public.has_staff_permission(text)') is not null then
    drop policy if exists posts_read on public.posts;
    create policy posts_read on public.posts for select to anon, authenticated
      using (
        posts.author_id = (select auth.uid())
        or (select public.is_admin())
        or (select public.has_staff_permission('content.review'))
        or (
          posts.status = 'published'
          and not coalesce((select profile.notes_private from public.profiles profile where profile.id = posts.author_id), false)
          and (
            coalesce(posts.visibility, 'public') = 'public'
            or (
              posts.visibility = 'mutual'
              and (select auth.uid()) is not null
              and exists (
                select 1 from public.creator_follows f1
                where f1.follower_id = (select auth.uid()) and f1.creator_id = posts.author_id
              )
              and exists (
                select 1 from public.creator_follows f2
                where f2.follower_id = posts.author_id and f2.creator_id = (select auth.uid())
              )
            )
            or (
              posts.visibility = 'custom'
              and (select auth.uid()) is not null
              and (select auth.uid()) = any(coalesce(posts.visible_to_user_ids, array[]::uuid[]))
            )
          )
        )
      );
  end if;

  if to_regclass('public.post_media') is not null
     and to_regclass('public.posts') is not null
     and to_regclass('public.profiles') is not null
     and to_regclass('public.creator_follows') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visibility')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visible_to_user_ids')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'notes_private')
     and to_regprocedure('public.is_admin()') is not null
     and to_regprocedure('public.has_staff_permission(text)') is not null then
    drop policy if exists media_read on public.post_media;
    create policy media_read on public.post_media for select to anon, authenticated
      using (exists (
        select 1 from public.posts p
        where p.id = post_id and (
          p.author_id = (select auth.uid())
          or (select public.is_admin())
          or (select public.has_staff_permission('content.review'))
          or (
            p.status = 'published'
            and not coalesce((select profile.notes_private from public.profiles profile where profile.id = p.author_id), false)
            and (
              coalesce(p.visibility, 'public') = 'public'
              or (
                p.visibility = 'mutual'
                and (select auth.uid()) is not null
                and exists (
                  select 1 from public.creator_follows f1
                  where f1.follower_id = (select auth.uid()) and f1.creator_id = p.author_id
                )
                and exists (
                  select 1 from public.creator_follows f2
                  where f2.follower_id = p.author_id and f2.creator_id = (select auth.uid())
                )
              )
              or (
                p.visibility = 'custom'
                and (select auth.uid()) is not null
                and (select auth.uid()) = any(coalesce(p.visible_to_user_ids, array[]::uuid[]))
              )
            )
          )
        )
      ));
  end if;

  if to_regclass('storage.objects') is not null
     and to_regclass('public.post_media') is not null
     and to_regclass('public.posts') is not null
     and to_regclass('public.profiles') is not null
     and to_regclass('public.creator_follows') is not null
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'post_media' and column_name = 'thumbnail_path')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'post_media' and column_name = 'retina_thumbnail_path')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visibility')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'visible_to_user_ids')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'notes_private')
     and to_regprocedure('public.is_admin()') is not null
     and to_regprocedure('public.has_staff_permission(text)') is not null then
    drop policy if exists covers_read_thumbnails on storage.objects;
    create policy covers_read_thumbnails on storage.objects
      for select to anon, authenticated
      using (
        bucket_id = 'post-covers'
        and exists (
          select 1
          from public.post_media m
          join public.posts p on p.id = m.post_id
          where (m.thumbnail_path = objects.name or m.retina_thumbnail_path = objects.name)
            and (
              p.author_id = (select auth.uid())
              or (select public.is_admin())
              or (select public.has_staff_permission('content.review'))
              or (
                p.status = 'published'
                and not coalesce((select profile.notes_private from public.profiles profile where profile.id = p.author_id), false)
                and (
                  coalesce(p.visibility, 'public') = 'public'
                  or (
                    p.visibility = 'mutual'
                    and (select auth.uid()) is not null
                    and exists (
                      select 1 from public.creator_follows f1
                      where f1.follower_id = (select auth.uid()) and f1.creator_id = p.author_id
                    )
                    and exists (
                      select 1 from public.creator_follows f2
                      where f2.follower_id = p.author_id and f2.creator_id = (select auth.uid())
                    )
                  )
                  or (
                    p.visibility = 'custom'
                    and (select auth.uid()) is not null
                    and (select auth.uid()) = any(coalesce(p.visible_to_user_ids, array[]::uuid[]))
                  )
                )
              )
            )
        )
      );
  end if;

  if to_regclass('storage.objects') is not null
     and to_regclass('public.post_media') is not null
     and to_regclass('public.posts') is not null
     and to_regclass('public.profiles') is not null
     and to_regclass('public.creator_follows') is not null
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
            where media.storage_path = objects.name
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

-- ============================================================================
-- 11. Expand post-videos bucket allowed_mime_types for video + audio uploads
--     (idempotent array union with any existing values)
-- ============================================================================
do $$
declare
  v_required_mimes text[] := array[
    'video/mp4',
    'video/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/aac',
    'audio/ogg',
    'audio/wav',
    'audio/webm'
  ]::text[];
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets b
       set allowed_mime_types = (
         select array_agg(distinct m order by m)
           from unnest(coalesce(b.allowed_mime_types, array[]::text[]) || v_required_mimes) as t(m)
          where m is not null
       )
     where b.id = 'post-videos'
       and not (coalesce(b.allowed_mime_types, array[]::text[]) @> v_required_mimes);
  end if;
end $$;

notify pgrst, 'reload schema';
