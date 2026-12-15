-- HEIKA 内容质量审核升级、求助帖限时归档、内容自动路由与举报留痕
-- 1) 作品质量驳回记录（同一作品仅可质量驳回一次）
-- 2) 修改重提后 quality_exempt 由 post_rejections 记录自动判定
-- 3) 求助帖生命周期（有效回复判定 / 到期提醒 / 24h 或 72h 归档 / 30 天清理）
-- 4) 审核策略 4.0（安全 + 质量双轨，驳回意见 ≥80 字并附修改范文）
-- 5) AI 自动分类频道路由（AI 专区 / 精选）与分类提示词
-- 6) 修复站内通知表缺失/类型约束，统一举报与审核统计字段

-- ---------------------------------------------------------------------------
-- A. 作品字段与状态
-- ---------------------------------------------------------------------------
alter table public.posts add column if not exists post_kind text not null default 'normal';
alter table public.posts add column if not exists help_resolved_at timestamptz;
alter table public.posts add column if not exists help_delete_at timestamptz;
alter table public.posts add column if not exists help_expired_at timestamptz;
alter table public.posts add column if not exists help_reminded_24h_at timestamptz;
alter table public.posts add column if not exists help_reminded_2h_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_post_kind_check') then
    alter table public.posts add constraint posts_post_kind_check check (post_kind in ('normal', 'help'));
  end if;
  alter table public.posts drop constraint if exists posts_status_check;
  alter table public.posts add constraint posts_status_check check (status in ('draft', 'pending_review', 'published', 'hidden', 'expired'));
end $$;

create index if not exists posts_help_cleanup_idx on public.posts (help_delete_at)
  where post_kind = 'help' and status = 'published';
create index if not exists posts_expired_cleanup_idx on public.posts (help_expired_at)
  where post_kind = 'help' and status = 'expired';

-- ---------------------------------------------------------------------------
-- B. 质量驳回记录：唯一约束保证一件作品仅可被 AI 质量驳回一次
-- ---------------------------------------------------------------------------
create table if not exists public.post_rejections (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  kind text not null default 'quality' check (kind in ('quality')),
  reason text not null check (char_length(btrim(reason)) >= 80),
  revision_sample text not null check (char_length(btrim(revision_sample)) >= 40),
  issues jsonb not null default '[]'::jsonb,
  quality_score integer,
  policy_version text,
  model text,
  task_item_id uuid,
  resubmitted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists post_rejections_one_quality_uidx
  on public.post_rejections (post_id) where kind = 'quality';
create index if not exists post_rejections_post_idx on public.post_rejections (post_id, created_at desc);

alter table public.post_rejections enable row level security;
revoke all on public.post_rejections from public, anon, authenticated;
grant all on public.post_rejections to service_role;

-- ---------------------------------------------------------------------------
-- C. 审核统计字段与站内通知表修复
-- ---------------------------------------------------------------------------
alter table public.ai_moderation_decisions add column if not exists quality_score integer;

-- 生产库此前缺少 app_notifications（通知接口依赖），这里可重复执行地补齐。
create table if not exists public.app_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  notification_type text not null,
  entity_id uuid not null,
  post_id uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique(recipient_id, notification_type, entity_id)
);

do $$
begin
  alter table public.app_notifications drop constraint if exists app_notifications_notification_type_check;
  alter table public.app_notifications add constraint app_notifications_notification_type_check
    check (notification_type in (
      'creator_post', 'topic_post', 'series_post', 'comment', 'reply', 'mention', 'like', 'bookmark',
      'moderation', 'help_resolved', 'help_expiring_24h', 'help_expiring_2h', 'help_expired',
      'post_rejected', 'appeal_result', 'app_linked'
    ));
end $$;

create index if not exists app_notifications_recipient_created_idx
  on public.app_notifications (recipient_id, created_at desc);
create index if not exists app_notifications_unread_idx
  on public.app_notifications (recipient_id, created_at desc) where read_at is null;
alter table public.app_notifications enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'app_notifications' and policyname = 'app_notifications_read_own') then
    create policy app_notifications_read_own on public.app_notifications for select to authenticated
      using (recipient_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'app_notifications' and policyname = 'app_notifications_update_own') then
    create policy app_notifications_update_own on public.app_notifications for update to authenticated
      using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
  end if;
end $$;
grant select on public.app_notifications to authenticated;
grant update(read_at) on public.app_notifications to authenticated;
grant all on public.app_notifications to service_role;

-- ---------------------------------------------------------------------------
-- D. 求助帖：有效评论判定、状态刷新、提醒、归档与 30 天清理
-- ---------------------------------------------------------------------------
create or replace function public.help_meaningful_length(p_body text)
returns integer
language sql
immutable
as $$
  select char_length(regexp_replace(coalesce(p_body, ''), '[^[:alnum:]一-龥]', '', 'g'));
$$;

create or replace function public.help_effective_comment_count(p_post_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct c.author_id)::integer
  from public.comments c
  join public.posts p on p.id = c.post_id
  where c.post_id = p_post_id
    and c.status = 'visible'
    and c.author_id <> p.author_id
    and public.help_meaningful_length(c.body) > 6;
$$;

create or replace function public.notify_user(
  p_recipient uuid, p_type text, p_entity uuid, p_post uuid, p_title text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient is null then return; end if;
  insert into public.app_notifications(recipient_id, notification_type, entity_id, post_id, title)
  values (p_recipient, p_type, p_entity, p_post, left(coalesce(p_title, ''), 180))
  on conflict (recipient_id, notification_type, entity_id) do nothing;
end;
$$;

create or replace function public.refresh_help_post_state(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
  v_count integer;
  v_now timestamptz := now();
begin
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or v_post.post_kind <> 'help' then return; end if;
  if v_post.status not in ('pending_review', 'published') then return; end if;
  if v_post.help_resolved_at is not null then return; end if;
  v_count := public.help_effective_comment_count(p_post_id);
  if v_count >= 2 then
    update public.posts
       set help_resolved_at = v_now,
           help_delete_at = least(coalesce(v_post.created_at, v_now) + interval '72 hours', v_now + interval '24 hours'),
           updated_at = now()
     where id = p_post_id;
    perform public.notify_user(
      v_post.author_id, 'help_resolved', v_post.id, v_post.id,
      '《' || left(v_post.title, 40) || '》求助已解决，24 小时后自动归档，可提前保存'
    );
  end if;
end;
$$;

create or replace function public.trg_comment_refresh_help_post()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_help_post_state(old.post_id);
    return old;
  end if;
  perform public.refresh_help_post_state(new.post_id);
  if tg_op = 'UPDATE' and old.post_id is distinct from new.post_id then
    perform public.refresh_help_post_state(old.post_id);
  end if;
  return new;
end;
$$;

drop trigger if exists comments_refresh_help_post on public.comments;
create trigger comments_refresh_help_post
  after insert or update of body, status, author_id or delete on public.comments
  for each row execute function public.trg_comment_refresh_help_post();

create or replace function public.trg_post_help_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.post_kind = 'help' and new.status = 'published' and new.help_delete_at is null then
    update public.posts
       set help_delete_at = coalesce(new.created_at, now()) + interval '72 hours'
     where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists posts_help_lifecycle on public.posts;
create trigger posts_help_lifecycle
  after insert or update of status, post_kind, created_at on public.posts
  for each row execute function public.trg_post_help_lifecycle();

create or replace function public.process_help_post_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_reminded24 integer := 0;
  v_reminded2 integer := 0;
  v_expired integer := 0;
  v_purged integer := 0;
begin
  -- 到期前 2 小时提醒（已解决与未解决都提醒）
  for v_row in
    select id, author_id, title, help_resolved_at from public.posts
     where post_kind = 'help' and status = 'published'
       and help_delete_at is not null and help_delete_at <= now() + interval '2 hours'
       and help_reminded_2h_at is null
     order by help_delete_at limit 200 for update skip locked
  loop
    update public.posts set help_reminded_2h_at = now() where id = v_row.id;
    perform public.notify_user(
      v_row.author_id, 'help_expiring_2h', v_row.id, v_row.id,
      case when v_row.help_resolved_at is not null
        then '《' || left(v_row.title, 40) || '》已解决，将在 2 小时内自动归档'
        else '《' || left(v_row.title, 40) || '》即将到期，将在 2 小时后自动删除'
      end
    );
    v_reminded2 := v_reminded2 + 1;
  end loop;

  -- 未解决求助帖在到期前 24 小时提醒
  for v_row in
    select id, author_id, title from public.posts
     where post_kind = 'help' and status = 'published'
       and help_resolved_at is null
       and help_delete_at is not null and help_delete_at <= now() + interval '24 hours'
       and help_reminded_24h_at is null
     order by help_delete_at limit 200 for update skip locked
  loop
    update public.posts set help_reminded_24h_at = now() where id = v_row.id;
    perform public.notify_user(
      v_row.author_id, 'help_expiring_24h', v_row.id, v_row.id,
      '《' || left(v_row.title, 40) || '》24 小时后到期，新增 2 条有效回复可延长为 24 小时后归档'
    );
    v_reminded24 := v_reminded24 + 1;
  end loop;

  -- 到期归档（软删除，保留 30 天）
  for v_row in
    select id, author_id, title from public.posts
     where post_kind = 'help' and status = 'published'
       and help_delete_at is not null and help_delete_at <= now()
     order by help_delete_at limit 200 for update skip locked
  loop
    update public.posts
       set status = 'expired', help_expired_at = coalesce(help_expired_at, now()), updated_at = now()
     where id = v_row.id;
    perform public.notify_user(
      v_row.author_id, 'help_expired', v_row.id, v_row.id,
      '《' || left(v_row.title, 40) || '》已自动归档（保留 30 天）'
    );
    v_expired := v_expired + 1;
  end loop;

  -- 归档满 30 天后清理
  delete from public.posts
   where post_kind = 'help' and status = 'expired'
     and help_expired_at is not null and help_expired_at < now() - interval '30 days';
  get diagnostics v_purged = row_count;

  return jsonb_build_object('reminded24', v_reminded24, 'reminded2', v_reminded2, 'expired', v_expired, 'purged', v_purged);
end;
$$;

revoke all on function public.help_meaningful_length(text) from public, anon;
revoke all on function public.help_effective_comment_count(uuid) from public, anon;
revoke all on function public.notify_user(uuid, text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.refresh_help_post_state(uuid) from public, anon, authenticated;
revoke all on function public.process_help_post_lifecycle() from public, anon, authenticated;
grant execute on function public.help_effective_comment_count(uuid) to authenticated, service_role;
grant execute on function public.notify_user(uuid, text, uuid, uuid, text) to service_role;
grant execute on function public.refresh_help_post_state(uuid) to service_role;
grant execute on function public.process_help_post_lifecycle() to service_role;

-- ---------------------------------------------------------------------------
-- E. 审核入队函数：同批次已处理的旧任务在重新提交时可以被重新激活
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
begin
  perform pg_advisory_xact_lock(hashtextextended('heika-ai-review-batch', 0));
  select * into v_post from public.posts p
  where p.id = p_post_id and p.status in ('pending_review', 'published') and p.is_demo = false;
  if not found then
    return jsonb_build_object('queued', false, 'reason', 'post_not_eligible');
  end if;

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
  return jsonb_build_object('queued', v_item is not null, 'batchId', v_batch, 'itemId', v_item);
end;
$$;

-- ---------------------------------------------------------------------------
-- E2. 原子化应用质量驳回：隐藏作品 + 写驳回记录（唯一约束保证只驳一次）+ 审计 + 通知
-- ---------------------------------------------------------------------------
create or replace function public.apply_quality_rejection(
  p_post_id uuid,
  p_task_item_id uuid,
  p_reason text,
  p_revision_sample text,
  p_issues jsonb,
  p_quality_score integer,
  p_policy_version text,
  p_model text,
  p_content_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
  v_rejection uuid;
  v_title text;
begin
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or v_post.status <> 'pending_review' then
    return jsonb_build_object('applied', false, 'reason', 'post_status_changed');
  end if;
  if md5(coalesce(v_post.title, '') || E'\n' || coalesce(v_post.body, '')) is distinct from p_content_hash then
    return jsonb_build_object('applied', false, 'reason', 'content_changed');
  end if;
  begin
    insert into public.post_rejections(post_id, kind, reason, revision_sample, issues, quality_score, policy_version, model, task_item_id)
    values (p_post_id, 'quality', btrim(p_reason), btrim(p_revision_sample), coalesce(p_issues, '[]'::jsonb), p_quality_score, p_policy_version, p_model, p_task_item_id)
    returning id into v_rejection;
  exception when unique_violation then
    return jsonb_build_object('applied', false, 'reason', 'already_rejected');
  end;
  update public.posts
     set status = 'hidden',
         moderation_review_note = left('AI 质量审核未通过：' || btrim(p_reason), 500),
         moderation_reviewed_at = now(),
         updated_at = now()
   where id = p_post_id and status = 'pending_review';
  if not found then
    raise exception 'post status changed during rejection';
  end if;
  insert into public.moderation_audit_logs(actor_id, action, target_type, target_id, reason, details)
  values (null, 'ai_quality_rejected', 'post', p_post_id::text, left(btrim(p_reason), 500),
    jsonb_build_object('task_item_id', p_task_item_id, 'rejection_id', v_rejection,
      'policy_version', p_policy_version, 'quality_score', p_quality_score,
      'has_revision_sample', char_length(btrim(p_revision_sample)) > 0));
  v_title := left(coalesce(v_post.title, ''), 40);
  perform public.notify_user(
    v_post.author_id, 'post_rejected', v_rejection, p_post_id,
    '《' || v_title || '》未通过 AI 质量审核：可查看驳回意见与修改范文，选择申诉或修改后重提'
  );
  return jsonb_build_object('applied', true, 'rejection_id', v_rejection);
end;
$$;
revoke all on function public.apply_quality_rejection(uuid, uuid, text, text, jsonb, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_quality_rejection(uuid, uuid, text, text, jsonb, integer, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- F. 审核策略 4.0：安全 + 质量双轨，质量驳回强制 80 字意见与修改范文
-- ---------------------------------------------------------------------------
update public.ai_review_policies set active = false where version <> '4.0';

insert into public.ai_review_policies(version, name, system_prompt, thresholds, active, activated_at)
values (
  '4.0',
  '安全 + 质量双轨 · 质量驳回附范文',
  $prompt$你是 HEIKA 的内容审核与质量评估器。平台理念是「探索 · 阅读 · 连接」，标语「翻开未知，遇见新的想法」。平台鼓励有主见、批判性、与众不同的表达，也鼓励对平台和 AI 的理性批评。

你的任务分两层：先做安全审核，再做质量审核。

【一、安全审核（最高优先）】
正常内容默认通过。只有同时满足「明确违规类别 + high 风险 + evidence 可在原文逐字定位」才允许 decision=reject：
极端主义/恐怖主义、明确违反平台涉政规则、商业广告与恶意营销、恶意引流、诈骗、严重暴力威胁、恶意软件/木马/钓鱼、严重违法（毒品/赌博/色情交易等）、侵犯个人隐私。
边界内容（medium 且有原文证据）输出 review 交人工判断。
自伤/自杀倾向：不公开也不直接驳回，输出 decision=review，riskTypes 包含 "self_harm"，riskLevel 为 medium 或 high，并摘录原文 evidence。
以下情况不得拦截：批评平台、吐槽产品与审核机制、负面情绪、针对现象的尖锐吐槽、专业术语、代码、官网或开源外链、独特小众观点、历史与学术讨论、求助提问。不要因关键词命中而拦截。

【二、质量审核】
只有作品质量明显过低时才可输出 decision=reject_quality，且必须同时满足全部条件：
1) qualityScore 为 0-100 整数，低于 55 分才可判低质；
2) reason 必须不少于 80 个中文字符（不含标点、空格与换行），说清具体问题、依据的社区质量标准、可操作的修改方向，不得使用模板空话；
3) qualityIssues 返回 1-4 条，每条含 quote（原文可定位片段）、problem（问题）、fix（怎么改）；
4) revisionSample 返回完整修改范文：保留作者原意、立场与事实，不得编造数据、经历或引用；缺失的具体信息用【请补充：…】占位；示范如何改善结构、信息密度与表达，不少于 120 字。

低质标准（通常需同时命中多项）：空洞无信息（纯情绪宣泄且无具体对象与细节）、复制粘贴/模板套话/营销口吻、语句破碎无法理解、标题与正文严重不符、拼凑无逻辑、纯表情符号刷屏、无意义重复。
以下情况一律不得判低质（pass 或正常 review）：求助帖、对平台或对 AI 的批评与反思、有具体事件或细节的负面情绪、文学创作/诗歌/碎片随笔、小众爱好与独特观点、简短但有信息量的分享、提出问题和讨论。注意：消极情绪本身不是低质；批评平台不是违规；不要因为观点不受欢迎而驳回。

【三、输出格式】
只输出 JSON 对象，不要输出思考过程：
{"decision":"pass|review|reject|reject_quality","riskLevel":"clear|low|medium|high|uncertain","riskTypes":[],"evidence":[],"rule":"","reason":"","qualityScore":0,"qualityIssues":[{"quote":"","problem":"","fix":""}],"revisionSample":""}
- pass/review/reject 的 reason 不超过 120 字；
- reject_quality 必须给出 ≥80 字（不含标点）的 reason 与 ≥120 字的 revisionSample；
- 不确定时输出 pass；禁止输出没有充分理由与范文的驳回。$prompt$,
  '{"quality_gate": true, "quality_min_score": 55, "reject_reason_min_chars": 80, "revision_sample_min_chars": 100}'::jsonb,
  true,
  now()
)
on conflict (version) do update
  set name = excluded.name,
      system_prompt = excluded.system_prompt,
      thresholds = excluded.thresholds,
      active = true,
      activated_at = now();

update public.ai_review_policies set active = true where version = '4.0';


-- 工具帖引导到应用中心：记录应用由哪篇帖子发起，便于自动建立 post_app_links 关联。
alter table public.apps add column if not exists source_post_id uuid references public.posts(id) on delete set null;
create index if not exists apps_source_post_idx on public.apps (source_post_id) where source_post_id is not null;

-- ---------------------------------------------------------------------------
-- G. 分类路由：把自动分类结果与路由依据留在任务结果中即可，无需新增表；
--    此处给已存在的分类任务补一个查询辅助：AI 频道分类列表（供服务端校验路由分类）。
-- ---------------------------------------------------------------------------
create index if not exists posts_channel_status_idx on public.posts (channel, status, created_at desc);
