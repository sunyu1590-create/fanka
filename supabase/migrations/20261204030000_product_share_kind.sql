-- 商品分享：在私信消息类型白名单中增加 product_share。
-- 仅新增类型，不改动既有消息、权限、限频与幂等逻辑。
create or replace function public.dm_send_v2(
  room uuid, content text, nonce uuid,
  reply uuid default null, kind text default 'text', meta jsonb default '{}'::jsonb
)
returns public.dm_messages language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  peer uuid;
  result public.dm_messages;
  allowed_kinds text[] := array['text','image','video','file','work','collection','ai_resource','profile','profile_share','collection_share','post_share','series_share','product_share','user_share'];
  pending_request boolean;
begin
  if me is null then raise exception '请先登录'; end if;
  select case when user_a = me then user_b else user_a end into peer
    from public.dm_conversations where id = room and me in (user_a, user_b);
  if peer is null then raise exception '无权访问会话'; end if;

  -- 屏蔽关系优先于一切私信权限。
  if exists (select 1 from public.user_blocks
             where (owner_id = me and blocked_id = peer) or (owner_id = peer and blocked_id = me)) then
    raise exception '对方暂不接受私聊';
  end if;
  if not public.dm_permission_allows(me, peer) then
    raise exception '对方暂不接受私聊';
  end if;

  -- 存在待处理的陌生人请求时，必须等待对方接受，不能直接发送。
  select exists (
    select 1 from public.dm_requests
    where sender_id = me and recipient_id = peer and status = 'pending'
  ) into pending_request;
  if pending_request then raise exception '消息请求待对方接受后才能继续发送'; end if;

  if kind is null or not (kind = any(allowed_kinds)) then raise exception '不支持的消息类型'; end if;

  -- 幂等重放：同一发送者 + nonce 永远返回原消息。
  select * into result from public.dm_messages
    where client_nonce = nonce and sender_id = me and conversation_id = room;
  if found then return result; end if;

  perform pg_advisory_xact_lock(hashtext(me::text));
  if (select count(*) from public.dm_messages where sender_id = me and created_at > now() - interval '1 minute') >= 40 then
    insert into public.dm_send_counters (user_id, window_start, sent, blocked)
      values (me, date_trunc('minute', now()), 0, 1)
      on conflict (user_id, window_start) do update set blocked = public.dm_send_counters.blocked + 1;
    raise exception '发送过于频繁，请稍后重试';
  end if;

  insert into public.dm_messages
    (id, conversation_id, sender_id, body, message_type, client_nonce, reply_to, metadata)
  values
    (nonce, room, me, trim(content), coalesce(kind, 'text'), nonce, reply, coalesce(meta, '{}'::jsonb))
  returning * into result;

  update public.dm_reads set last_read_message_id = nonce
    where conversation_id = room and user_id = me;

  insert into public.dm_send_counters (user_id, window_start, sent, blocked)
    values (me, date_trunc('minute', now()), 1, 0)
    on conflict (user_id, window_start) do update set sent = public.dm_send_counters.sent + 1;

  return result;
end $$;

revoke all on function public.dm_send_v2(uuid, text, uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.dm_send_v2(uuid, text, uuid, uuid, text, jsonb) to authenticated;
