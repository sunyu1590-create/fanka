-- 聊天图片消息类型修正：
-- send_dm 之前只写 body/media_path，message_type 始终为默认的 text，
-- 导致原生端按文本渲染只剩「[图片]」，资源库按 kind='image' 也查不到。
create or replace function public.send_dm(room uuid, content text, nonce uuid, image_path text default null)
returns public.dm_messages language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); peer uuid; result public.dm_messages;
begin
 if me is null then raise exception '请先登录'; end if;
 select case when user_a=me then user_b else user_a end into peer from public.dm_conversations where id=room and me in (user_a,user_b);
 if peer is null then raise exception '无权访问会话'; end if;
 if exists(select 1 from public.user_blocks where (owner_id=me and blocked_id=peer) or (owner_id=peer and blocked_id=me)) or exists(select 1 from public.browsing_preferences where user_id=peer and dm_permission='nobody') then raise exception '对方暂不接受私聊'; end if;
 select * into result from public.dm_messages where id=nonce and sender_id=me and conversation_id=room;
 if found then return result; end if;
 perform pg_advisory_xact_lock(hashtext(me::text));
 if (select count(*) from public.dm_messages where sender_id=me and created_at>now()-interval '1 minute')>=30 then raise exception '发送过于频繁，请稍后重试'; end if;
 if image_path is not null and (split_part(image_path,'/',1)<>room::text or split_part(image_path,'/',2)<>me::text) then raise exception '图片路径无效'; end if;
 insert into public.dm_messages(id,conversation_id,sender_id,body,message_type,media_path)
 values(nonce,room,me,trim(content),case when image_path is not null then 'image' else 'text' end,image_path)
 returning * into result;
 return result;
end $$;
revoke all on function public.send_dm(uuid,text,uuid,text) from public,anon;
grant execute on function public.send_dm(uuid,text,uuid,text) to authenticated;

update public.dm_messages
   set message_type='image'
 where media_path is not null and message_type='text';
