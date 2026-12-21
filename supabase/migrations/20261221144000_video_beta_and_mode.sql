-- Additive migration: HEIKA Video Beta access control & invite codes (2026-12-21)

create table if not exists public.video_beta_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source text not null default 'manual' check (source in ('admin', 'manual', 'invite')),
  granted_by uuid references auth.users(id) on delete set null,
  note text,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists video_beta_grants_active_idx
  on public.video_beta_grants(user_id) where revoked_at is null;

alter table public.video_beta_grants enable row level security;
revoke all on public.video_beta_grants from public, anon;
grant select on public.video_beta_grants to authenticated;

drop policy if exists video_beta_grants_self_read on public.video_beta_grants;
create policy video_beta_grants_self_read on public.video_beta_grants
  for select to authenticated
  using (auth.uid() = user_id);

create table if not exists public.video_beta_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  label text not null default '视频 Beta 邀请码',
  status text not null default 'unused' check (status in ('unused', 'redeemed', 'disabled')),
  created_by uuid references auth.users(id) on delete set null,
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists video_beta_codes_status_idx
  on public.video_beta_codes(status, created_at desc);

alter table public.video_beta_codes enable row level security;
revoke all on public.video_beta_codes from public, anon, authenticated;

-- Atomic invite code redemption -> unlocks video_beta_grants
create or replace function public.redeem_video_beta_code(p_code_hash text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code public.video_beta_codes%rowtype;
begin
  select * into v_code
  from public.video_beta_codes
  where code_hash = p_code_hash
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', '邀请码不存在');
  end if;
  if v_code.status = 'disabled' then
    return jsonb_build_object('ok', false, 'error', '该邀请码已停用');
  end if;
  if v_code.status = 'redeemed' then
    return jsonb_build_object('ok', false, 'error', '该邀请码已被使用');
  end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', '该邀请码已过期');
  end if;

  update public.video_beta_codes
  set status = 'redeemed',
      redeemed_by = p_user_id,
      redeemed_at = now()
  where id = v_code.id;

  insert into public.video_beta_grants(user_id, source, note, revoked_at, updated_at)
  values (p_user_id, 'invite', v_code.label, null, now())
  on conflict (user_id) do update
    set source = excluded.source,
        note = excluded.note,
        revoked_at = null,
        updated_at = now();

  return jsonb_build_object('ok', true, 'label', v_code.label);
end;
$$;

revoke all on function public.redeem_video_beta_code(text, uuid) from public, anon, authenticated;
grant execute on function public.redeem_video_beta_code(text, uuid) to service_role;
