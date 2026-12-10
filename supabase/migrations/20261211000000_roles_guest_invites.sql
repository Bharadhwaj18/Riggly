-- Roles, simplified: Admin (owner shows as Admin), Member, Guest.
--  * Admins invite anyone and change anyone's access.
--  * Members invite members or guests, never with more than they have themselves, and manage the guests they invited.
--  * Guests only see the items shared with them. They replace Setlist guest, Merch crew and "Only these" people.
-- Safe to run once. Wrapped in a transaction.

begin;

-- 1. The guest role, and who invited each person --------------------------------------------------
alter table public.workspace_members drop constraint if exists workspace_members_role_check;
alter table public.workspace_members add constraint workspace_members_role_check check (role in ('owner', 'admin', 'member', 'guest'));
alter table public.workspace_invites drop constraint if exists workspace_invites_role_check;
alter table public.workspace_invites add constraint workspace_invites_role_check check (role in ('admin', 'member', 'guest'));
alter table public.workspace_members add column if not exists invited_by uuid references auth.users(id) on delete set null;

-- 2. Existing people: anyone with no whole feature open (Setlist guests, Merch crew, shared-items only) becomes a guest.
update public.workspace_members m
   set role = 'guest',
       permissions = (coalesce(m.permissions, '{}'::jsonb) - 'merch_crew' - 'access_manager')
         || jsonb_build_object('sections',
              coalesce(m.permissions -> 'sections', '{}'::jsonb)
              || case when m.permissions ->> 'merch_crew' = 'true' then '{"merch":"items"}'::jsonb else '{}'::jsonb end)
 where m.role = 'member' and public.is_limited_member(m.role, m.permissions);

update public.workspace_invites i
   set role = 'guest'
 where i.role = 'member' and i.revoked_at is null and public.is_limited_member('member', i.permissions);

-- The Access manager tick is replaced by the role ladder.
update public.workspace_members set permissions = permissions - 'access_manager' where permissions ? 'access_manager';

-- 3. What a guest can open: only features where something is shared ('items'), nothing else -------
create or replace function public.is_limited_member(p_role text, p_permissions jsonb)
returns boolean language sql immutable set search_path = public as $$
  select p_role = 'guest' or (p_role not in ('owner', 'admin') and (
    coalesce(p_permissions ->> 'merch_crew', 'false') = 'true'
    or not exists (
      select 1 from unnest(array['shows','setlists','songs','recordings','finance','merch','calendar','tasks','notes','agencies']) k
       where coalesce(p_permissions -> 'sections' ->> k, 'edit') in ('view', 'edit')
    )
  ))
$$;

create or replace function public.section_scope(ws uuid, sec text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when not public.workspace_feature_on(ws, sec) then 'none'
      when m.role in ('owner', 'admin') then 'edit'
      when public.member_access_ended(ws) then 'none'
      when m.role = 'guest' then case when m.permissions -> 'sections' ->> sec = 'items' then 'items' else 'none' end
      when sec = 'merch' and m.permissions ->> 'merch_crew' = 'true' then 'items'
      when m.permissions -> 'sections' ->> sec in ('none', 'items', 'view', 'edit') then m.permissions -> 'sections' ->> sec
      else 'edit'
    end
    from public.workspace_members m where m.workspace_id = ws and m.user_id = auth.uid()
  ), 'none')
$$;

-- 4. Who may manage whom -----------------------------------------------------------------------------
-- Admins: anyone. Access managers are gone, so this is admins only.
create or replace function public.can_manage_access(ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_workspace_admin(ws)
$$;

-- Admins manage every member and guest; a member manages the guests they invited.
create or replace function public.can_manage_member(ws uuid, target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select target <> auth.uid() and exists (
    select 1 from public.workspace_members t
     where t.workspace_id = ws and t.user_id = target and t.role <> 'owner'
       and (
         (public.is_workspace_admin(ws))
         or (t.role = 'guest' and t.invited_by = auth.uid() and not public.member_access_ended(ws)
             and exists (select 1 from public.workspace_members me where me.workspace_id = ws and me.user_id = auth.uid() and me.role = 'member'))
       )
  )
$$;

drop policy if exists access_grants_read on public.access_grants;
create policy access_grants_read on public.access_grants for select
  using (user_id = auth.uid() or public.can_manage_member(workspace_id, user_id));

drop policy if exists members_update on public.workspace_members;
create policy members_update on public.workspace_members for update
  using (public.is_workspace_admin(workspace_id) and role <> 'owner')
  with check (public.is_workspace_admin(workspace_id) and role in ('admin', 'member', 'guest'));

-- Can the caller pass this item on at this level? Whole feature edit: yes. View: view only. Shared items: what they were given.
create or replace function public.can_share_item(ws uuid, sec text, item uuid, lvl text)
returns boolean language sql stable security definer set search_path = public as $$
  select case public.section_scope(ws, sec)
    when 'edit' then true
    when 'view' then lvl = 'view'
    when 'items' then exists (
      select 1 from public.access_grants g
       where g.workspace_id = ws and g.user_id = auth.uid() and g.section = sec and g.item_id = item
         and (g.until is null or g.until >= (now() at time zone 'Asia/Kolkata')::date)
         and (lvl = 'view' or g.level = 'edit'))
    else false
  end
$$;

-- Clean access for a member or guest, capped at what the caller has when the caller isn't an admin.
create or replace function public.clean_access(ws uuid, p_role text, p_sections jsonb, p_grants jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me_admin boolean := public.is_workspace_admin(ws);
  rank jsonb := '{"none":0,"items":1,"view":2,"edit":3}';
  k text; v text; mine text;
  sections jsonb := '{}'::jsonb;
  grants jsonb := '[]'::jsonb;
  g jsonb;
begin
  foreach k in array array['shows','setlists','songs','recordings','finance','merch','calendar','tasks','notes','agencies'] loop
    v := p_sections ->> k;
    if v is null or v not in ('none', 'items', 'view', 'edit') then v := case when p_role = 'guest' then 'none' else 'edit' end; end if;
    if p_role = 'guest' and v <> 'items' then v := 'none'; end if;
    if not me_admin then
      mine := public.section_scope(ws, k);
      -- Never more than the caller has. Shared-items access passes on as 'items' (each item is checked below).
      if (rank ->> v)::int > (rank ->> mine)::int then v := mine; end if;
    end if;
    sections := sections || jsonb_build_object(k, v);
  end loop;

  for g in select * from jsonb_array_elements(case when jsonb_typeof(p_grants) = 'array' then p_grants else '[]'::jsonb end) loop
    continue when sections ->> (g ->> 'section') is distinct from 'items';
    continue when coalesce(g ->> 'item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    if not me_admin and not public.can_share_item(ws, g ->> 'section', (g ->> 'item_id')::uuid, case when g ->> 'level' = 'edit' then 'edit' else 'view' end) then
      raise exception 'You can only share things you can open yourself.';
    end if;
    grants := grants || jsonb_build_array(g);
  end loop;

  return jsonb_build_object('sections', sections, 'grants', grants);
end $$;

-- 5. Invites: admins any role, members member or guest ---------------------------------------------
create or replace function public.create_invite(p_ws uuid, p_role text, p_days int, p_max int, p_sections jsonb, p_grants jsonb, p_access_until date)
returns text language plpgsql security definer set search_path = public as $$
declare
  my_role text;
  clean jsonb;
  perm jsonb := '{}'::jsonb;
  tok text;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select role into my_role from public.workspace_members where workspace_id = p_ws and user_id = auth.uid();
  if my_role is null then raise exception 'You’re not in this band.'; end if;
  if (select type from public.workspaces where id = p_ws) = 'personal' then raise exception 'Your personal space has no members.'; end if;
  if public.workspace_access(p_ws) <> 'full' then raise exception 'This band isn’t accepting new people right now.'; end if;
  if p_role not in ('admin', 'member', 'guest') then raise exception 'Pick Admin, Member or Guest.'; end if;
  if my_role = 'guest' or public.member_access_ended(p_ws) then raise exception 'Guests can’t invite people.'; end if;
  if my_role = 'member' and p_role = 'admin' then raise exception 'Only admins can invite admins.'; end if;
  if p_days is null or p_days < 1 or p_days > 30 then raise exception 'A link can work for 1 to 30 days.'; end if;
  if p_max is not null and p_max < 1 then raise exception 'At least 1 person.'; end if;
  if p_access_until is not null and (p_access_until < (now() at time zone 'Asia/Kolkata')::date or p_access_until > (now() at time zone 'Asia/Kolkata')::date + 366) then
    raise exception 'The last day must be between today and a year from now.';
  end if;

  if p_role <> 'admin' then
    clean := public.clean_access(p_ws, p_role, coalesce(p_sections, '{}'::jsonb), p_grants);
    perm := jsonb_build_object('sections', clean -> 'sections', 'grants', clean -> 'grants')
      || case when p_access_until is not null then jsonb_build_object('access_until', to_char(p_access_until, 'YYYY-MM-DD')) else '{}'::jsonb end;
    if p_role = 'guest' and jsonb_array_length(clean -> 'grants') = 0 then raise exception 'Share at least one thing with a guest.'; end if;
  end if;

  insert into public.workspace_invites (workspace_id, role, permissions, max_uses, expires_at, created_by)
  values (p_ws, p_role, perm, p_max, now() + make_interval(days => p_days), auth.uid())
  returning token into tok;
  return tok;
end $$;

drop policy if exists invites_select on public.workspace_invites;
create policy invites_select on public.workspace_invites for select
  using (public.is_workspace_admin(workspace_id) or created_by = auth.uid());

create or replace function public.revoke_workspace_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = public as $$
declare i public.workspace_invites%rowtype;
begin
  select * into i from public.workspace_invites where id = p_invite;
  if i.id is null or not (public.is_workspace_admin(i.workspace_id) or i.created_by = auth.uid()) then raise exception 'Invite not found'; end if;
  update public.workspace_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end $$;

-- Joining records who invited them, so a member can look after their own guests.
create or replace function public.accept_workspace_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  inv public.workspace_invites%rowtype;
  wtype text;
  added integer;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select * into inv from public.workspace_invites where token = p_token for update;
  if not found then raise exception 'This invite link is not valid'; end if;
  if inv.revoked_at is not null then raise exception 'This invite link was cancelled'; end if;
  if inv.expires_at <= now() then raise exception 'This invite link has expired'; end if;
  select type into wtype from public.workspaces where id = inv.workspace_id;
  if wtype = 'personal' or public.workspace_access(inv.workspace_id) <> 'full' then
    raise exception 'This workspace is not accepting new members right now';
  end if;

  if exists (select 1 from public.workspace_members m where m.workspace_id = inv.workspace_id and m.user_id = uid) then
    return inv.workspace_id;
  end if;
  if inv.max_uses is not null and inv.use_count >= inv.max_uses then raise exception 'This invite link has been used up'; end if;

  insert into public.workspace_members (workspace_id, user_id, role, permissions, invited_by)
  values (inv.workspace_id, uid, inv.role, inv.permissions, inv.created_by)
  on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    update public.workspace_invites set use_count = use_count + 1 where id = inv.id;
  end if;
  return inv.workspace_id;
end $$;

-- 6. Changing someone's access, role, or removing them ---------------------------------------------
create or replace function public.set_member_access(p_ws uuid, p_user uuid, p_sections jsonb, p_access_until date, p_grants jsonb, p_access_manager boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  t public.workspace_members%rowtype;
  clean jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_user = auth.uid() then raise exception 'You can’t change your own access.'; end if;
  if not public.can_manage_member(p_ws, p_user) then raise exception 'Only admins, or the member who invited this guest, can change this.'; end if;
  select * into t from public.workspace_members where workspace_id = p_ws and user_id = p_user for update;
  if t.role in ('owner', 'admin') then raise exception 'Admins always have full access.'; end if;
  if p_access_until is not null and p_access_until < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The last day can’t be in the past.';
  end if;

  clean := public.clean_access(p_ws, t.role, coalesce(p_sections, '{}'::jsonb), p_grants);
  update public.workspace_members m
     set permissions = (coalesce(m.permissions, '{}'::jsonb) - 'merch_crew' - 'setlist_guest' - 'setlist_ids' - 'access_until' - 'access_manager')
           || jsonb_build_object('sections', clean -> 'sections')
           || case when p_access_until is not null then jsonb_build_object('access_until', to_char(p_access_until, 'YYYY-MM-DD')) else '{}'::jsonb end
   where m.workspace_id = p_ws and m.user_id = p_user;
  perform public.apply_access_grants(p_ws, p_user, clean -> 'grants');
end $$;

create or replace function public.set_member_role(p_ws uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare t public.workspace_members%rowtype;
begin
  if not public.is_workspace_admin(p_ws) then raise exception 'Only an admin can change roles.'; end if;
  if p_user = auth.uid() then raise exception 'You can’t change your own role.'; end if;
  if p_role not in ('admin', 'member', 'guest') then raise exception 'Pick Admin, Member or Guest.'; end if;
  select * into t from public.workspace_members where workspace_id = p_ws and user_id = p_user for update;
  if t.user_id is null then raise exception 'They aren’t in this band.'; end if;
  if t.role = 'owner' then raise exception 'The band’s founder stays an admin.'; end if;
  if t.role = p_role then return; end if;

  update public.workspace_members m
     set role = p_role,
         permissions = case
           -- To guest: keep only the shared-items features.
           when p_role = 'guest' then (coalesce(m.permissions, '{}'::jsonb) - 'sections') || jsonb_build_object('sections', (
             select coalesce(jsonb_object_agg(k, case when m.permissions -> 'sections' ->> k = 'items' then 'items' else 'none' end), '{}'::jsonb)
               from unnest(array['shows','setlists','songs','recordings','finance','merch','calendar','tasks','notes','agencies']) k))
           -- Guest to member: everything open, shared items kept as they are.
           when t.role = 'guest' and p_role = 'member' then (coalesce(m.permissions, '{}'::jsonb) - 'sections' - 'access_until')
           else coalesce(m.permissions, '{}'::jsonb)
         end
   where m.workspace_id = p_ws and m.user_id = p_user;
end $$;

create or replace function public.remove_member(p_ws uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user = auth.uid() then raise exception 'Use “Leave” to remove yourself.'; end if;
  if not public.can_manage_member(p_ws, p_user) then raise exception 'Only admins, or the member who invited this guest, can remove them.'; end if;
  delete from public.access_grants where workspace_id = p_ws and user_id = p_user;
  delete from public.workspace_members where workspace_id = p_ws and user_id = p_user and role <> 'owner';
end $$;

grant execute on function public.can_manage_member(uuid, uuid) to authenticated;
grant execute on function public.can_share_item(uuid, text, uuid, text) to authenticated;
grant execute on function public.create_invite(uuid, text, int, int, jsonb, jsonb, date) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
revoke execute on function public.clean_access(uuid, text, jsonb, jsonb) from public, anon;

commit;
