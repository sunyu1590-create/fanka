-- Deduplicate rapid like/bookmark notifications and clean up historical duplicates.
create index if not exists app_notifications_engagement_dedup_idx
  on public.app_notifications(recipient_id, actor_id, post_id, notification_type, created_at desc)
  where notification_type in ('like', 'bookmark');

create or replace function heika_private.notify_post_engagement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_post_id uuid;
  v_type text;
  v_title text;
  v_owner uuid;
  v_existing_id uuid;
begin
  if tg_table_name = 'user_interactions' then
    if new.liked is distinct from true then return new; end if;
    if tg_op = 'UPDATE' and old.liked is true then return new; end if;
    v_actor := new.user_id;
    v_post_id := new.post_id;
    v_type := 'like';
    v_title := '赞了你的作品';
  else
    v_actor := new.user_id;
    v_post_id := new.post_id;
    v_type := 'bookmark';
    v_title := '收藏了你的作品';
  end if;

  select p.author_id into v_owner from public.posts p where p.id = v_post_id;
  if v_owner is not null and v_owner <> v_actor then
    -- Cooldown dedup: if the same actor already notified the owner for this post
    -- within the last 24 hours, refresh timestamp instead of inserting duplicate rows.
    select n.id into v_existing_id
      from public.app_notifications n
     where n.recipient_id = v_owner
       and n.actor_id = v_actor
       and n.post_id = v_post_id
       and n.notification_type = v_type
       and n.created_at >= (now() - interval '24 hours')
     order by n.created_at desc
     limit 1;

    if v_existing_id is not null then
      update public.app_notifications
         set created_at = now()
       where id = v_existing_id;
    else
      insert into public.app_notifications(recipient_id, actor_id, notification_type, entity_id, post_id, title)
      values(v_owner, v_actor, v_type, gen_random_uuid(), v_post_id, v_title);
    end if;
  end if;
  return new;
end;
$$;

revoke all on function heika_private.notify_post_engagement() from public, anon, authenticated;

-- Clean historical duplicate like/bookmark notifications (keep newest row per recipient/actor/post/type/day).
with ranked as (
  select id,
         row_number() over (
           partition by recipient_id, actor_id, post_id, notification_type, date_trunc('day', created_at)
           order by created_at desc, id desc
         ) as rn
    from public.app_notifications
   where notification_type in ('like', 'bookmark')
     and actor_id is not null
     and post_id is not null
)
delete from public.app_notifications n
 using ranked r
 where n.id = r.id
   and r.rn > 1;
