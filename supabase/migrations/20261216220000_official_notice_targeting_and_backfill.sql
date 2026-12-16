-- 官方公告支持定向通知（如内容处置/审核通知）与全员广播并存：
-- 1. target_user_id 为空 = 全员/档位广播，新注册用户也应按 audience 看到历史公告；
-- 2. target_user_id 非空 = 仅目标用户可见，避免个人处置通知被广播泄漏；
-- 3. 为存量广播公告补齐现有用户收件记录，后续新用户由接口按可见规则自动补投。

alter table public.official_notices
  add column if not exists target_user_id uuid references public.profiles(id) on delete cascade;

create index if not exists official_notices_target_idx
  on public.official_notices(target_user_id);

-- 旧版处置通知以 audience=all 写入且只投递单个用户，这里按收件人回填为定向通知。
update public.official_notices n
set target_user_id = r.user_id
from public.official_notice_recipients r
where n.target_user_id is null
  and r.notice_id = n.id
  and n.title like '内容处置通知%'
  and (select count(*) from public.official_notice_recipients x where x.notice_id = n.id) = 1;

-- 存量广播公告补投给当前符合档位的用户。
insert into public.official_notice_recipients(notice_id, user_id, delivered_at)
select n.id, p.id, n.published_at
from public.official_notices n
join public.profiles p
  on (n.audience = 'all' or p.membership_tier = n.audience)
where n.target_user_id is null
on conflict (notice_id, user_id) do nothing;
