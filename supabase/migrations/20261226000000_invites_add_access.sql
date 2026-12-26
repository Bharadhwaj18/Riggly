-- An invite link opened by someone who is already in the workspace adds to what they have. Before, nothing changed, so
-- a guest from an old gig stayed at "Access ended" however many new links they were sent.
--   * Everything they already had stays. The link's sections and shared items are added on top; where both cover the
--     same thing, the higher level and the later last day win.
--   * Their own last day becomes the later of the two (no last day on the link means no last day).
--   * A Guest opening a Member or Admin link becomes one. Nobody is ever moved down, and admins aren't touched.
--   * Bringing back ended access, moving a last day or changing a role needs a link from someone who could do that
--     by hand: an admin, or the member who invited that guest.
--   * Each person can use a link once, and it counts as a use, so an old link can't undo a later change by an admin.
-- Safe to re-run.

begin;

create table if not exists public.workspace_invite_uses (
  invite_id uuid not null references public.workspace_invites(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  used_at timestamptz not null default now(),
  primary key (invite_id, user_id)
);
create index if not exists workspace_invite_uses_user_idx on public.workspace_invite_uses (user_id);
-- Only join_with_invite reads and writes this.
alter table public.workspace_invite_uses enable row level security;
revoke all on public.workspace_invite_uses from anon, authenticated;

create or replace function public.join_with_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  inv public.workspace_invites%rowtype;
  me public.workspace_members%rowtype;
  v_ws uuid;
  v_perm jsonb;
  v_sections jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  rank jsonb := '{"none":0,"items":1,"view":2,"edit":3}';
  k text; have text; gets text;
  merged jsonb := '{}'::jsonb;
  my_until date;
  link_until date;
  new_role text;
  trusted boolean;
  g jsonb;
begin
  if uid is null then raise exception 'Sign in to join'; end if;
  select * into inv from public.workspace_invites where token = p_token for update;
  if inv.id is null then raise exception 'Invite link not found'; end if;
  v_perm := coalesce(inv.permissions, '{}'::jsonb);
  v_sections := case when jsonb_typeof(v_perm -> 'sections') = 'object' then v_perm -> 'sections' end;
  if v_perm ->> 'merch_crew' = 'true' then v_sections := coalesce(v_sections, '{}'::jsonb) || '{"merch":"items"}'::jsonb; end if;
  link_until := case when (v_perm ->> 'access_until') ~ '^\d{4}-\d{2}-\d{2}$' then (v_perm ->> 'access_until')::date end;

  select * into me from public.workspace_members where workspace_id = inv.workspace_id and user_id = uid for update;

  -- Checks the link still works, and adds them if they're new.
  v_ws := public.accept_workspace_invite(p_token);

  if me.user_id is null then
    insert into public.workspace_invite_uses (invite_id, user_id) values (inv.id, uid) on conflict do nothing;
    if inv.role <> 'admin' then
      update public.workspace_members m
         set permissions = coalesce(m.permissions, '{}'::jsonb)
               || case when v_sections is not null then jsonb_build_object('sections', v_sections) else '{}'::jsonb end
               || case when link_until is not null then jsonb_build_object('access_until', to_char(link_until, 'YYYY-MM-DD')) else '{}'::jsonb end
       where m.workspace_id = v_ws and m.user_id = uid and m.role not in ('owner', 'admin');
      perform public.apply_access_grants(v_ws, uid, v_perm -> 'grants');
    end if;
    return v_ws;
  end if;

  -- Already in. Admins have everything; your own link, or one you've used (or that's older than you being here), adds nothing.
  if me.role in ('owner', 'admin') or inv.created_by = uid or inv.created_at <= me.created_at
     or exists (select 1 from public.workspace_invite_uses u where u.invite_id = inv.id and u.user_id = uid) then
    return v_ws;
  end if;
  if inv.max_uses is not null and inv.use_count >= inv.max_uses then raise exception 'This invite link has been used up'; end if;

  -- Could whoever made the link change this person's access by hand? (Same rule as can_manage_member.)
  trusted := exists (
    select 1 from public.workspace_members c
     where c.workspace_id = v_ws and c.user_id = inv.created_by
       and (c.role in ('owner', 'admin')
         or (c.role = 'member' and me.role = 'guest' and me.invited_by = inv.created_by
             and not coalesce((c.permissions ->> 'access_until') ~ '^\d{4}-\d{2}-\d{2}$' and c.permissions ->> 'access_until' < to_char(today, 'YYYY-MM-DD'), false))));

  my_until := case when (me.permissions ->> 'access_until') ~ '^\d{4}-\d{2}-\d{2}$' then (me.permissions ->> 'access_until')::date end;
  if my_until < today and not trusted then
    raise exception 'Your access here has ended. Ask an admin to send you a new invite.';
  end if;

  new_role := case when inv.role = 'admin' then 'admin' when me.role = 'guest' and inv.role = 'member' then 'member' else me.role end;
  if new_role <> me.role and not trusted then
    raise exception 'Only an admin can change your role here. Ask an admin to send you the invite.';
  end if;

  if new_role = 'admin' then
    update public.workspace_members m set role = 'admin', permissions = coalesce(m.permissions, '{}'::jsonb) - 'access_until'
     where m.workspace_id = v_ws and m.user_id = uid;
  else
    foreach k in array array['shows','setlists','songs','recordings','finance','merch','calendar','tasks','notes','agencies'] loop
      have := me.permissions -> 'sections' ->> k;
      if me.role = 'guest' then have := case when have = 'items' then 'items' else 'none' end;
      elsif k = 'merch' and me.permissions ->> 'merch_crew' = 'true' then have := 'items';
      elsif have is null or have not in ('none', 'items', 'view', 'edit') then have := 'edit';
      end if;
      gets := v_sections ->> k;
      if inv.role = 'guest' then gets := case when gets = 'items' then 'items' else 'none' end;
      elsif gets is null or gets not in ('none', 'items', 'view', 'edit') then gets := 'edit';
      end if;
      merged := merged || jsonb_build_object(k, case when (rank ->> gets)::int > (rank ->> have)::int then gets else have end);
    end loop;

    if trusted then my_until := case when my_until is null or link_until is null then null else greatest(my_until, link_until) end; end if;
    update public.workspace_members m
       set role = new_role,
           permissions = (coalesce(m.permissions, '{}'::jsonb) - 'merch_crew' - 'access_until')
             || jsonb_build_object('sections', merged)
             || case when my_until is not null then jsonb_build_object('access_until', to_char(my_until, 'YYYY-MM-DD')) else '{}'::jsonb end
     where m.workspace_id = v_ws and m.user_id = uid;

    for g in select * from jsonb_array_elements(case when jsonb_typeof(v_perm -> 'grants') = 'array' then v_perm -> 'grants' else '[]'::jsonb end) loop
      continue when coalesce(g ->> 'item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
      continue when not public.access_item_exists(v_ws, g ->> 'section', (g ->> 'item_id')::uuid);
      insert into public.access_grants as a (workspace_id, user_id, section, item_id, level, until, granted_by)
      values (v_ws, uid, g ->> 'section', (g ->> 'item_id')::uuid,
              case when g ->> 'level' = 'edit' then 'edit' else 'view' end,
              -- An item never lasts longer than the link's own last day.
              least(case when coalesce(g ->> 'until', '') ~ '^\d{4}-\d{2}-\d{2}$' then (g ->> 'until')::date end, link_until),
              inv.created_by)
      on conflict (workspace_id, user_id, section, item_id) do update
        set level = case when 'edit' in (a.level, excluded.level) then 'edit' else 'view' end,
            until = case when a.until is null or excluded.until is null then null else greatest(a.until, excluded.until) end;
    end loop;
  end if;

  insert into public.workspace_invite_uses (invite_id, user_id) values (inv.id, uid);
  update public.workspace_invites set use_count = use_count + 1 where id = inv.id;
  return v_ws;
end $$;
revoke all on function public.join_with_invite(text) from public, anon;
grant execute on function public.join_with_invite(text) to authenticated;

-- Your role in the workspace a link is for, or null if you're not in it. Lets the invite page say the link adds to what you have.
create or replace function public.invite_my_role(p_token text)
returns text language sql stable security definer set search_path = public as $$
  select m.role from public.workspace_invites i
    join public.workspace_members m on m.workspace_id = i.workspace_id and m.user_id = auth.uid()
   where i.token = p_token;
$$;
revoke all on function public.invite_my_role(text) from public, anon;
grant execute on function public.invite_my_role(text) to authenticated;

commit;

notify pgrst, 'reload schema';
