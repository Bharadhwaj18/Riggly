-- Trying the demo band without an account. A visitor is signed in as a guest (a Supabase anonymous sign-in, which has to be
-- switched on under Authentication) and gets their own demo band. That's all a guest can have: no real band, no joining
-- one, no invites and no uploads. Guests and their demos are deleted after a few days by the daily job.
-- Safe to re-run, and safe to run before anonymous sign-ins are switched on.

begin;
set local lock_timeout = '5s';

create or replace function public.is_guest() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and u.is_anonymous)
$$;
revoke all on function public.is_guest() from public, anon;
grant execute on function public.is_guest() to authenticated, service_role;

-- A guest's workspace is always their own demo. It can't become a real band or be handed to someone else.
create or replace function public.guest_workspace_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_guest() then return new; end if;
  if (new.settings ->> 'demo')::boolean is not true or new.owner_id is distinct from auth.uid() then
    raise exception 'Make a free account to start your own band.';
  end if;
  -- A limit for everyone together, so demos can't fill the database.
  if tg_op = 'INSERT' and (select count(*) from public.workspaces w join auth.users u on u.id = w.owner_id
                            where u.is_anonymous and w.created_at > now() - interval '1 day') >= 200 then
    raise exception 'A lot of people are trying the demo today. Make a free account and you get your own.';
  end if;
  return new;
end $$;
drop trigger if exists guest_workspace_check on public.workspaces;
create trigger guest_workspace_check before insert or update on public.workspaces for each row execute function public.guest_workspace_check();

create or replace function public.guest_member_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from auth.users u where u.id = new.user_id and u.is_anonymous)
     and not exists (select 1 from public.workspaces w where w.id = new.workspace_id and w.owner_id = new.user_id) then
    raise exception 'Make a free account to join a band.';
  end if;
  return new;
end $$;
drop trigger if exists guest_member_check on public.workspace_members;
create trigger guest_member_check before insert or update of user_id, workspace_id on public.workspace_members for each row execute function public.guest_member_check();

create or replace function public.guest_invite_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_guest() then raise exception 'Make a free account to invite people.'; end if;
  return new;
end $$;
drop trigger if exists guest_invite_check on public.workspace_invites;
create trigger guest_invite_check before insert on public.workspace_invites for each row execute function public.guest_invite_check();

-- No uploads, in any bucket.
do $$ begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists guest_no_insert on storage.objects;
  create policy guest_no_insert on storage.objects as restrictive for insert to authenticated with check (not (select public.is_guest()));
  drop policy if exists guest_no_update on storage.objects;
  create policy guest_no_update on storage.objects as restrictive for update to authenticated using (not (select public.is_guest()));
end $$;

-- The daily job: guests older than this go, with their demo band.
create or replace function public.delete_old_guests(p_days integer default 3) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_days < 1 then raise exception 'Keep guests for at least a day.'; end if;
  delete from public.workspaces w using auth.users u
   where u.id = w.owner_id and u.is_anonymous and u.created_at < now() - make_interval(days => p_days);
  delete from auth.users u where u.is_anonymous and u.created_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.delete_old_guests(integer) from public, anon, authenticated;
grant execute on function public.delete_old_guests(integer) to service_role;
revoke all on function public.guest_workspace_check() from public, anon, authenticated;
revoke all on function public.guest_member_check() from public, anon, authenticated;
revoke all on function public.guest_invite_check() from public, anon, authenticated;

-- A new guest is called "Guest" and has no personal space.
create or replace function public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, case when new.is_anonymous then 'Guest' else new.raw_user_meta_data->>'full_name' end);
  return new;
end;
$$;

create or replace function public.create_personal_workspace() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare ws uuid;
begin
  -- A guest only gets the demo band.
  if exists (select 1 from auth.users u where u.id = new.id and u.is_anonymous) then return new; end if;
  insert into public.workspaces (name, type, owner_id)
  values (coalesce(new.display_name, 'Me') || '''s space', 'personal', new.id) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  return new;
end $$;

-- Guests aren't counted or listed in the admin panel.
create or replace function public.admin_overview() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can see this.'; end if;
  return jsonb_build_object(
    'users', (select count(*) from auth.users where not is_anonymous),
    'confirmed', (select count(*) from auth.users where not is_anonymous and email_confirmed_at is not null),
    'signups_7d', (select count(*) from auth.users where not is_anonymous and created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where not is_anonymous and created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from auth.users where not is_anonymous and last_sign_in_at > now() - interval '7 days'),
    'active_30d', (select count(*) from auth.users where not is_anonymous and last_sign_in_at > now() - interval '30 days'),
    'bands', (select count(*) from public.workspaces where type <> 'personal' and not coalesce((settings ->> 'demo')::boolean, false)),
    'demos', (select count(*) from public.workspaces w where coalesce((w.settings ->> 'demo')::boolean, false) and not exists (select 1 from auth.users u where u.id = w.owner_id and u.is_anonymous)),
    'personal', (select count(*) from public.workspaces where type = 'personal'),
    'paused', (select count(*) from public.workspaces where status = 'blocked'),
    'bands_7d', (select count(*) from public.workspaces where type <> 'personal' and not coalesce((settings ->> 'demo')::boolean, false) and created_at > now() - interval '7 days'),
    'plans', coalesce((select jsonb_object_agg(plan, n) from (
      select plan, count(*) n from public.workspaces where type <> 'personal' and not coalesce((settings ->> 'demo')::boolean, false) group by plan
    ) x), '{}'::jsonb),
    'signups_by_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'n',
        (select count(*) from auth.users u where not u.is_anonymous and u.created_at >= d and u.created_at < d + interval '1 day')) order by d)
      from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d),
    'announcements_live', (select count(*) from public.announcements a where a.starts_at <= now() and (a.ends_at is null or a.ends_at > now()))
  );
end $$;

create or replace function public.admin_users() RETURNS TABLE(id uuid, email text, name text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, confirmed boolean, is_admin boolean, workspaces jsonb)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can see this.'; end if;
  return query
    select u.id, u.email::text, p.display_name, u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null,
           exists (select 1 from public.platform_admins a where a.user_id = u.id),
           coalesce((
             select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'role', m.role) order by w.name)
               from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
              where m.user_id = u.id and w.type <> 'personal'
           ), '[]'::jsonb)
      from auth.users u
      left join public.profiles p on p.id = u.id
     where not u.is_anonymous
     order by u.created_at desc;
end $$;

create or replace function public.admin_workspaces() RETURNS TABLE(id uuid, name text, type text, kind text, color text, plan text, status text, created_at timestamp with time zone, owner_id uuid, owner_name text, owner_email text, members integer, features jsonb, demo boolean, today_off jsonb, last_active timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can see this.'; end if;
  return query
    select w.id, w.name, w.type, w.kind, w.color, w.plan, w.status, w.created_at,
           w.owner_id, p.display_name, u.email::text,
           (select count(*)::integer from public.workspace_members m where m.workspace_id = w.id),
           coalesce(w.settings -> 'features', '{}'::jsonb),
           coalesce((w.settings ->> 'demo')::boolean, false),
           coalesce(w.settings -> 'today_off', '[]'::jsonb),
           (select max(au.last_sign_in_at) from public.workspace_members m join auth.users au on au.id = m.user_id where m.workspace_id = w.id)
      from public.workspaces w
      left join public.profiles p on p.id = w.owner_id
      left join auth.users u on u.id = w.owner_id
     where u.is_anonymous is not true
     order by w.type = 'personal', w.created_at desc;
end $$;

commit;
