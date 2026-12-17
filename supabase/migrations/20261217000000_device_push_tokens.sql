-- Phone push: one row per phone with the Rigly app installed and alerts turned on.
-- The token is an Expo push token ("ExponentPushToken[...]"); the website sends to it through Expo's push service.
-- Only the owner can see or delete their rows. Saving goes through save_device_push_token(), so a phone that
-- switches accounts moves its token to the new account (RLS would hide the old owner's row from an upsert).
-- Sending reads tokens with the service role, like push_subscriptions.

begin;

create table if not exists public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists device_push_tokens_profile_idx on public.device_push_tokens (profile_id);

alter table public.device_push_tokens enable row level security;

drop policy if exists dpt_select on public.device_push_tokens;
create policy dpt_select on public.device_push_tokens for select to authenticated
  using (profile_id = (select auth.uid()));

drop policy if exists dpt_delete on public.device_push_tokens;
create policy dpt_delete on public.device_push_tokens for delete to authenticated
  using (profile_id = (select auth.uid()));

-- No insert/update policy: writes go through the function below.
revoke all on public.device_push_tokens from anon;
grant select, delete on public.device_push_tokens to authenticated;

create or replace function public.save_device_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if coalesce(p_token, '') !~ '^Expo(nent)?PushToken\[[^\]]+\]$' or char_length(p_token) > 200 then
    raise exception 'Not a valid push token';
  end if;
  if p_platform not in ('android', 'ios') then raise exception 'Unknown platform'; end if;
  insert into public.device_push_tokens (profile_id, token, platform)
  values (uid, p_token, p_platform)
  on conflict (token) do update
    set profile_id = excluded.profile_id, platform = excluded.platform, last_seen_at = now();
end $$;
revoke all on function public.save_device_push_token(text, text) from public, anon;
grant execute on function public.save_device_push_token(text, text) to authenticated;

commit;
