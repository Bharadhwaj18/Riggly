-- Copied from the live database by refresh-schema.mjs. Don't edit by hand.
-- Includes migrations up to: 20261226000000

-- Restore the backup's grants exactly. A new Supabase project would otherwise also grant every table,
-- sequence and function created below to anon/authenticated by default. The backup's own default
-- privileges are re-applied at the end of this file.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6
-- Dumped by pg_dump version 19.0 (Ubuntu 19.0-2.pgdg26.04+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--



--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--



--
-- Name: accept_workspace_invite(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.accept_workspace_invite(p_token text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: access_item_exists(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.access_item_exists(ws uuid, sec text, item uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  return case sec
    when 'shows'      then exists (select 1 from public.shows where id = item and workspace_id = ws)
    when 'setlists'   then exists (select 1 from public.setlists where id = item and workspace_id = ws)
    when 'songs'      then exists (select 1 from public.songs where id = item and workspace_id = ws)
    when 'recordings' then exists (select 1 from public.recordings where id = item and workspace_id = ws)
    when 'calendar'   then exists (select 1 from public.calendar_events where id = item and workspace_id = ws)
    when 'tasks'      then exists (select 1 from public.task_boards where id = item and workspace_id = ws)
    when 'notes'      then exists (select 1 from public.notes where id = item and workspace_id = ws)
    when 'agencies'   then exists (select 1 from public.event_management where id = item and workspace_id = ws)
    when 'finance'    then exists (select 1 from public.finance_projects where id = item and workspace_id = ws)
                        or exists (select 1 from public.budgets where id = item and workspace_id = ws)
    when 'merch'      then exists (select 1 from public.merch_kits where id = item and workspace_id = ws)
    else false
  end;
end $$;


--
-- Name: add_order_proofs(uuid, uuid, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.add_order_proofs(p_ws uuid, p_sale uuid, p_method text, p_proofs jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  n integer := case when jsonb_typeof(p_proofs) = 'array' then jsonb_array_length(p_proofs) else 0 end;
begin
  if p_method <> 'upi' then return; end if;
  if n = 0 then raise exception 'Add a photo of the UPI payment.'; end if;
  if n > 20 then raise exception 'That’s too many photos for one order.'; end if;
  if exists (select 1 from jsonb_array_elements_text(p_proofs) f
              where f not like p_ws::text || '/' || auth.uid()::text || '/%' or f like '%..%') then
    raise exception 'A payment photo didn’t upload properly. Add it again.';
  end if;
  insert into public.merch_payment_proofs (workspace_id, sale_id, file_path, created_by)
  select p_ws, p_sale, f, auth.uid() from jsonb_array_elements_text(p_proofs) f;
end $$;


--
-- Name: admin_delete_workspace(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_delete_workspace(p_workspace uuid, p_confirm_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ws record;
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can delete workspaces.'; end if;
  select w.name, w.type into ws from public.workspaces w where w.id = p_workspace;
  if not found then raise exception 'That workspace is no longer there.'; end if;
  if ws.type = 'personal' then raise exception 'A personal space can''t be deleted.'; end if;
  if btrim(coalesce(p_confirm_name, '')) <> ws.name then raise exception 'The name typed doesn''t match.'; end if;
  delete from public.workspaces where id = p_workspace;
end $$;


--
-- Name: admin_overview(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_overview() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can see this.'; end if;
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'confirmed', (select count(*) from auth.users where email_confirmed_at is not null),
    'signups_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'active_7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'active_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'bands', (select count(*) from public.workspaces where type <> 'personal' and not coalesce((settings ->> 'demo')::boolean, false)),
    'demos', (select count(*) from public.workspaces where coalesce((settings ->> 'demo')::boolean, false)),
    'personal', (select count(*) from public.workspaces where type = 'personal'),
    'paused', (select count(*) from public.workspaces where status = 'blocked'),
    'bands_7d', (select count(*) from public.workspaces where type <> 'personal' and not coalesce((settings ->> 'demo')::boolean, false) and created_at > now() - interval '7 days'),
    'plans', coalesce((select jsonb_object_agg(plan, n) from (
      select plan, count(*) n from public.workspaces where type <> 'personal' and not coalesce((settings ->> 'demo')::boolean, false) group by plan
    ) x), '{}'::jsonb),
    'signups_by_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'n',
        (select count(*) from auth.users u where u.created_at >= d and u.created_at < d + interval '1 day')) order by d)
      from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d),
    'announcements_live', (select count(*) from public.announcements a where a.starts_at <= now() and (a.ends_at is null or a.ends_at > now()))
  );
end $$;


--
-- Name: admin_set_core_features(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_core_features(p_sections text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can change the core features.'; end if;
  if exists (select 1 from unnest(coalesce(p_sections, '{}')) s where not s = any(public.all_sections())) then
    raise exception 'Unknown section.';
  end if;
  update public.platform_settings
     set core_features = (select coalesce(array_agg(distinct s), '{}') from unnest(coalesce(p_sections, '{}')) s),
         updated_at = now(), updated_by = auth.uid()
   where id = 1;
end $$;


--
-- Name: admin_set_today(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_today(p_today jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  clean jsonb := '{}'::jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can change Today.'; end if;
  if p_today is null or jsonb_typeof(p_today) <> 'object' then raise exception 'Today must be an object.'; end if;

  if jsonb_typeof(p_today -> 'tips') = 'array' then
    if jsonb_array_length(p_today -> 'tips') > 30 then raise exception 'At most 30 tips.'; end if;
    if exists (select 1 from jsonb_array_elements_text(p_today -> 'tips') t where char_length(btrim(t)) not between 1 and 200) then
      raise exception 'Each tip must be 1-200 characters.';
    end if;
    clean := clean || jsonb_build_object('tips', p_today -> 'tips');
  end if;
  if jsonb_typeof(p_today -> 'updates') = 'array' then
    if jsonb_array_length(p_today -> 'updates') > 10 then raise exception 'At most 10 updates.'; end if;
    if exists (select 1 from jsonb_array_elements_text(p_today -> 'updates') t where char_length(btrim(t)) not between 1 and 200) then
      raise exception 'Each update must be 1-200 characters.';
    end if;
    clean := clean || jsonb_build_object('updates', p_today -> 'updates');
  end if;
  if jsonb_typeof(p_today -> 'reviews') = 'array' then
    if jsonb_array_length(p_today -> 'reviews') > 20 then raise exception 'At most 20 reviews.'; end if;
    if exists (select 1 from jsonb_array_elements(p_today -> 'reviews') r
                where char_length(btrim(coalesce(r ->> 'quote', ''))) not between 1 and 300
                   or char_length(btrim(coalesce(r ->> 'by', ''))) not between 1 and 60) then
      raise exception 'Each review needs a quote (up to 300 characters) and who said it (up to 60).';
    end if;
    clean := clean || jsonb_build_object('reviews', p_today -> 'reviews');
  end if;
  if p_today ? 'news' then
    if char_length(coalesce(p_today ->> 'news', '')) > 300 then raise exception 'News must be 300 characters or fewer.'; end if;
    clean := clean || jsonb_build_object('news', p_today ->> 'news');
  end if;
  if p_today ? 'start' then
    if char_length(coalesce(p_today ->> 'start', '')) > 300 then raise exception 'Get started must be 300 characters or fewer.'; end if;
    clean := clean || jsonb_build_object('start', p_today ->> 'start');
  end if;
  if jsonb_typeof(p_today -> 'off') = 'array' then
    if exists (select 1 from jsonb_array_elements_text(p_today -> 'off') c where not c = any(public.today_card_ids())) then
      raise exception 'Unknown Today card.';
    end if;
    clean := clean || jsonb_build_object('off', p_today -> 'off');
  end if;

  update public.platform_settings set today = clean, updated_at = now(), updated_by = auth.uid() where id = 1;
end $$;


--
-- Name: admin_set_workspace_features(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_workspace_features(p_workspace uuid, p_features jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  clean jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can change features.'; end if;
  if p_features is null or jsonb_typeof(p_features) <> 'object' then raise exception 'Features must be an object.'; end if;
  select coalesce(jsonb_object_agg(s, coalesce((p_features ->> s)::boolean, true)), '{}'::jsonb) into clean
    from unnest(public.all_sections()) s;
  update public.workspaces
     set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{features}', clean, true)
   where id = p_workspace;
  if not found then raise exception 'That workspace is no longer there.'; end if;
end $$;


--
-- Name: admin_set_workspace_today(uuid, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_set_workspace_today(p_workspace uuid, p_off text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can change Today.'; end if;
  if exists (select 1 from unnest(coalesce(p_off, '{}')) c where not c = any(public.today_card_ids())) then
    raise exception 'Unknown Today card.';
  end if;
  update public.workspaces
     set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{today_off}', to_jsonb(coalesce(p_off, '{}')), true)
   where id = p_workspace;
  if not found then raise exception 'That workspace is no longer there.'; end if;
end $$;


--
-- Name: admin_update_workspace(uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_update_workspace(p_workspace uuid, p_name text, p_plan text, p_status text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  clean_name text := btrim(coalesce(p_name, ''));
  clean_plan text := lower(btrim(coalesce(p_plan, '')));
begin
  if not public.is_platform_admin() then raise exception 'Only platform admins can change workspaces.'; end if;
  if char_length(clean_name) not between 1 and 60 then raise exception 'Name must be 1-60 characters.'; end if;
  if char_length(clean_plan) not between 1 and 30 then raise exception 'Plan must be 1-30 characters.'; end if;
  if p_status not in ('active', 'read_only', 'blocked') then raise exception 'Unknown status.'; end if;
  update public.workspaces
     set name = clean_name, plan = clean_plan, status = p_status,
         blocked_at = case when p_status = 'blocked' then coalesce(blocked_at, now()) else null end
   where id = p_workspace;
  if not found then raise exception 'That workspace is no longer there.'; end if;
end $$;


--
-- Name: admin_users(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_users() RETURNS TABLE(id uuid, email text, name text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, confirmed boolean, is_admin boolean, workspaces jsonb)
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
     order by u.created_at desc;
end $$;


--
-- Name: admin_workspaces(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_workspaces() RETURNS TABLE(id uuid, name text, type text, kind text, color text, plan text, status text, created_at timestamp with time zone, owner_id uuid, owner_name text, owner_email text, members integer, features jsonb, demo boolean, today_off jsonb, last_active timestamp with time zone)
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
     order by w.type = 'personal', w.created_at desc;
end $$;


--
-- Name: all_sections(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.all_sections() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    AS $$
  select array['shows', 'setlists', 'songs', 'recordings', 'finance', 'merch', 'calendar', 'tasks', 'notes', 'agencies']
$$;


--
-- Name: apply_access_grants(uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_access_grants(ws uuid, p_user uuid, p_grants jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare g jsonb;
begin
  delete from public.access_grants where workspace_id = ws and user_id = p_user;
  for g in select * from jsonb_array_elements(case when jsonb_typeof(p_grants) = 'array' then p_grants else '[]'::jsonb end) loop
    continue when coalesce(g ->> 'item_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    continue when not public.access_item_exists(ws, g ->> 'section', (g ->> 'item_id')::uuid);
    insert into public.access_grants (workspace_id, user_id, section, item_id, level, until, granted_by)
    values (ws, p_user, g ->> 'section', (g ->> 'item_id')::uuid,
            case when g ->> 'level' = 'edit' then 'edit' else 'view' end,
            case when coalesce(g ->> 'until', '') ~ '^\d{4}-\d{2}-\d{2}$' then (g ->> 'until')::date end,
            auth.uid())
    on conflict (workspace_id, user_id, section, item_id) do update set level = excluded.level, until = excluded.until;
  end loop;
end $_$;


--
-- Name: approve_all_finance_requests(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.approve_all_finance_requests(p_ws uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r record;
  n integer := 0;
begin
  if not public.finance_approver(p_ws) then raise exception 'Only an admin or treasurer can approve entries'; end if;
  for r in select id, show_id from public.finance_requests where workspace_id = p_ws and account_id is null order by created_at loop
    if r.show_id is not null and exists (select 1 from public.shows s where s.id = r.show_id and s.split_at is not null) then
      continue;
    end if;
    perform public.approve_finance_request(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;


--
-- Name: approve_finance_request(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.approve_finance_request(p_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.finance_requests%rowtype;
  new_id uuid;
begin
  select * into r from public.finance_requests where id = p_id for update;
  if r.id is null then raise exception 'That entry is no longer waiting'; end if;
  if not public.finance_approver(r.workspace_id) then raise exception 'Only an admin or treasurer can approve entries'; end if;
  if r.show_id is not null and exists (select 1 from public.shows s where s.id = r.show_id and s.split_at is not null) then
    raise exception 'That show has already been split. Ask for it to be added as a general entry instead.';
  end if;

  insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, show_id, budget_id, project_id, tags, date, recorded_by)
  values (r.workspace_id,
          case when r.account_id is null then coalesce(r.member_id, r.submitted_by) end,
          r.account_id, r.amount, r.description, r.category, r.show_id, r.budget_id, r.project_id, r.tags, r.date, r.submitted_by)
  returning id into new_id;

  delete from public.finance_requests where id = p_id;
  return new_id;
end $$;


--
-- Name: approve_merch_kit(uuid, uuid, uuid, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.approve_merch_kit(p_kit uuid, p_member uuid DEFAULT NULL::uuid, p_account uuid DEFAULT NULL::uuid, p_amount numeric DEFAULT NULL::numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  k public.merch_kits%rowtype;
  s_title text; s_date date; s_split timestamptz;
  handed numeric;
  total numeric;
  holder uuid;
  new_id uuid;
begin
  select * into k from public.merch_kits where id = p_kit for update;
  if k.id is null then raise exception 'That kit is no longer there.'; end if;
  if not public.merch_approver(k.workspace_id) then raise exception 'Only an admin or someone with the Merch role can approve merch takings.'; end if;
  if k.status <> 'closed' then raise exception 'Close the kit before approving it.'; end if;
  if p_member is not null and p_account is not null then raise exception 'The money goes to a person or an account, not both.'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'The amount can’t be negative.'; end if;
  if p_member is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = k.workspace_id and m.user_id = p_member) then
    raise exception 'That person isn’t in this workspace.';
  end if;
  if p_account is not null and not exists (select 1 from public.finance_accounts a where a.id = p_account and a.workspace_id = k.workspace_id and a.archived_at is null) then
    raise exception 'That account isn’t available.';
  end if;

  select title, show_date, split_at into s_title, s_date, s_split from public.shows where id = k.show_id;
  handed := coalesce(k.cash_in, 0) + coalesce(k.upi_in, 0) + coalesce(k.card_in, 0);
  total := round(coalesce(p_amount, handed), 2);

  if total > 0 then
    holder := case when p_account is null then coalesce(p_member, k.lead_id, auth.uid()) end;
    if holder is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = k.workspace_id and m.user_id = holder) then
      holder := auth.uid();
    end if;
    insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, show_id, date, recorded_by)
    values (k.workspace_id, holder, p_account, total,
            left('Merch sales at ' || coalesce(s_title, 'a show')
                 || case when total <> handed then ' (adjusted from ' || trim(to_char(handed, 'FM999999999990.00')) || ')' else '' end, 300),
            'merch', null, coalesce(s_date, current_date), auth.uid())
    returning id into new_id;
  end if;

  insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, show_id, kit_id, note, date)
  select k.workspace_id, l.variant_id, -l.given, 'giveaway', k.show_id, k.id, 'Given away at the show', coalesce(s_date, current_date)
    from public.merch_kit_lines l where l.kit_id = k.id and l.given > 0;
  insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, show_id, kit_id, note, date)
  select k.workspace_id, l.variant_id, -l.lost, 'damaged', k.show_id, k.id, 'Missing after the show', coalesce(s_date, current_date)
    from public.merch_kit_lines l where l.kit_id = k.id and l.lost > 0;

  update public.merch_sales set status = 'approved', approved_by = auth.uid(), approved_at = now(), finance_transaction_id = new_id where kit_id = k.id;
  update public.merch_kits set status = 'approved', approved_by = auth.uid(), approved_at = now(), finance_transaction_id = new_id, approved_amount = total where id = k.id;
  return new_id;
end $$;


--
-- Name: approve_merch_sales(uuid[], uuid, uuid, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.approve_merch_sales(p_ids uuid[], p_member uuid DEFAULT NULL::uuid, p_account uuid DEFAULT NULL::uuid, p_amount numeric DEFAULT NULL::numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ws uuid;
  shows_n integer;
  sale_show uuid;
  recorded numeric;
  total numeric;
  last_date date;
  first_holder uuid;
  all_online boolean;
  s_title text;
  s_date date;
  s_split timestamptz;
  holder uuid;
  descr text;
  new_id uuid;
  n integer;
  r record;
  left_over numeric;
  share numeric;
  i integer := 0;
begin
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'Pick at least one sale to approve.'; end if;
  if p_member is not null and p_account is not null then raise exception 'The money goes to a person or an account, not both.'; end if;
  if p_amount is not null and p_amount < 0 then raise exception 'The amount can’t be negative.'; end if;

  perform 1 from public.merch_sales where id = any(p_ids) for update;

  select count(*), min(workspace_id::text)::uuid, count(distinct coalesce(show_id::text, '-'))
    into n, ws, shows_n
    from public.merch_sales where id = any(p_ids);
  if n <> cardinality(p_ids) then raise exception 'Some of those sales are no longer there.'; end if;
  if (select count(distinct workspace_id) from public.merch_sales where id = any(p_ids)) <> 1 then raise exception 'Those sales are from different workspaces.'; end if;
  if not public.merch_approver(ws) then raise exception 'Only an admin or someone with the Merch role can approve merch takings.'; end if;
  if exists (select 1 from public.merch_sales where id = any(p_ids) and kit_id is not null) then raise exception 'Kit sales are approved with their kit.'; end if;
  if exists (select 1 from public.merch_sales where id = any(p_ids) and status <> 'pending') then raise exception 'Some of those sales are already approved.'; end if;
  if shows_n <> 1 then raise exception 'Approve one show’s sales at a time.'; end if;

  select min(show_id::text)::uuid, coalesce(sum(cash_amount + upi_amount + card_amount + online_amount), 0), max(date), bool_and(mode = 'online')
    into sale_show, recorded, last_date, all_online
    from public.merch_sales where id = any(p_ids);
  total := round(coalesce(p_amount, recorded), 2);
  select held_by into first_holder from public.merch_sales where id = any(p_ids) and held_by is not null order by date, created_at limit 1;

  if p_member is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = p_member) then
    raise exception 'That person isn’t in this workspace.';
  end if;
  if p_account is not null and not exists (select 1 from public.finance_accounts a where a.id = p_account and a.workspace_id = ws and a.archived_at is null) then
    raise exception 'That account isn’t available.';
  end if;

  if total > 0 then
    if sale_show is not null then
      select title, show_date, split_at into s_title, s_date, s_split from public.shows where id = sale_show;
    end if;
    holder := case when p_account is null then coalesce(p_member, first_holder, auth.uid()) end;
    if holder is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = holder) then
      holder := auth.uid();
    end if;
    descr := left(case when all_online then 'Website merch orders' else 'Merch sales' || coalesce(' at ' || s_title, '') end
                  || case when total <> recorded then ' (adjusted from ' || trim(to_char(recorded, 'FM999999999990.00')) || ')' else '' end, 300);

    insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, show_id, date, recorded_by)
    values (ws, holder, p_account, total, descr, 'merch',
            null,
            coalesce(s_date, last_date, current_date), auth.uid())
    returning id into new_id;
  end if;

  left_over := total;
  for r in select id, cash_amount + upi_amount + card_amount + online_amount as amt from public.merch_sales where id = any(p_ids) order by date, created_at loop
    i := i + 1;
    if i = n then share := left_over;
    elsif recorded > 0 then share := round(total * r.amt / recorded, 2);
    else share := case when i = 1 then total else 0 end;
    end if;
    share := greatest(least(share, left_over), 0);
    left_over := left_over - share;
    update public.merch_sales
       set status = 'approved', approved_by = auth.uid(), approved_at = now(), finance_transaction_id = new_id, approved_amount = share
     where id = r.id;
  end loop;

  return new_id;
end $$;


--
-- Name: calendar_external(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.calendar_external(p_ws uuid) RETURNS TABLE(kind text, item_id uuid, member_id uuid, source_name text, start_date date, end_date date, visibility text, title text, detail text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_workspace_member(p_ws) then
    return;
  end if;
  -- Inside a demo band: nothing from anywhere else.
  if exists (select 1 from public.workspaces w where w.id = p_ws and w.settings -> 'demo' = 'true'::jsonb) then
    return;
  end if;

  return query
  with shared as (
    select other.user_id, other.workspace_id as src
    from public.workspace_members here
    join public.workspace_members other
      on other.user_id = here.user_id and other.workspace_id <> p_ws
    join public.workspaces ow on ow.id = other.workspace_id
    where here.workspace_id = p_ws
      and public.workspace_access(other.workspace_id) <> 'none'
      and coalesce(ow.settings -> 'demo', 'false'::jsonb) <> 'true'::jsonb
  )
  select 'show'::text, s.id, sh.user_id,
         case when s.visibility = 'details' then w.name end,
         s.show_date::date, s.show_date::date, s.visibility,
         case when s.visibility = 'details' then s.title end,
         case when s.visibility = 'details' then s.venue end
  from shared sh
  join public.shows s on s.workspace_id = sh.src
  join public.workspaces w on w.id = sh.src
  where s.visibility <> 'hidden' and s.show_date is not null
  union all
  select 'event'::text, e.id, sh.user_id,
         case when e.visibility = 'details' then w.name end,
         e.start_date::date, e.end_date::date, e.visibility,
         case when e.visibility = 'details' then e.title end,
         case when e.visibility = 'details' then e.notes end
  from shared sh
  join public.calendar_events e on e.workspace_id = sh.src
  join public.workspaces w on w.id = sh.src
  where e.visibility <> 'hidden'
  union all
  select 'unavailable'::text, u.id, u.member_id,
         case when u.visibility = 'details' then w.name end,
         u.start_date::date, u.end_date::date, u.visibility,
         null::text,
         case when u.visibility = 'details' then u.reason end
  from shared sh
  join public.unavailability u on u.workspace_id = sh.src and u.member_id = sh.user_id
  join public.workspaces w on w.id = sh.src
  where u.visibility <> 'hidden';
end;
$$;


--
-- Name: can_manage_access(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_access(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.is_workspace_admin(ws)
$$;


--
-- Name: can_manage_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_manage_member(ws uuid, target uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: can_share_item(uuid, text, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_share_item(ws uuid, sec text, item uuid, lvl text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: check_account_balance(uuid, uuid, numeric, date, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_account_balance(p_ws uuid, p_account uuid, p_bank numeric, p_date date DEFAULT CURRENT_DATE, p_note text DEFAULT NULL::text, p_adjust boolean DEFAULT false) RETURNS numeric
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  who uuid := auth.uid();
  bank numeric := round(p_bank, 2);
  have numeric;
  diff numeric;
  adj uuid;
begin
  if who is null then raise exception 'Not signed in'; end if;
  if not (public.is_workspace_member(p_ws) and public.workspace_access(p_ws) = 'full'
          and public.section_level(p_ws, 'finance') = 'edit') then
    raise exception 'You can only view money in this workspace, not change it.';
  end if;
  if not public.finance_approver(p_ws) then raise exception 'Only an admin or treasurer can check an account.'; end if;
  if bank is null then raise exception 'Enter the balance the bank shows.'; end if;
  if not exists (select 1 from public.finance_accounts a where a.id = p_account and a.workspace_id = p_ws) then
    raise exception 'That account is missing.';
  end if;
  if p_adjust and exists (select 1 from public.finance_accounts a where a.id = p_account and a.archived_at is not null) then
    raise exception 'That account is archived.';
  end if;

  select coalesce(sum(amount), 0) into have from public.finance_transactions where workspace_id = p_ws and account_id = p_account;
  diff := round(bank - have, 2);

  if p_adjust and diff <> 0 then
    insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, date, recorded_by)
    values (p_ws, null, p_account, diff,
            'Balance correction' || case when coalesce(btrim(p_note), '') <> '' then ': ' || left(btrim(p_note), 200) else '' end,
            'correction', coalesce(p_date, current_date), who)
    returning id into adj;
  end if;

  insert into public.finance_account_checks (workspace_id, account_id, checked_on, bank_balance, recorded_balance, difference, note, adjustment_id, checked_by)
  values (p_ws, p_account, coalesce(p_date, current_date), bank, have, diff, nullif(left(btrim(coalesce(p_note, '')), 200), ''), adj, who);

  return diff;
end $$;


--
-- Name: clean_access(uuid, text, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.clean_access(ws uuid, p_role text, p_sections jsonb, p_grants jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
end $_$;


--
-- Name: close_merch_kit(uuid, jsonb, numeric, numeric, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_merch_kit(p_kit uuid, p_counts jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  k public.merch_kits%rowtype;
  s_date date;
  r record;
  c jsonb;
  tapped integer;
  rest integer;
  count_sale uuid;
  t_cash numeric; t_upi numeric; t_card numeric;
  sold_ids uuid[] := '{}';
  sold_qtys integer[] := '{}';
begin
  select * into k from public.merch_kits where id = p_kit for update;
  if k.id is null then raise exception 'That kit is no longer there.'; end if;
  if not (public.merch_kit_mine(k.id) or public.merch_can_edit(k.workspace_id)) then raise exception 'You aren’t on this kit.'; end if;
  if k.status <> 'open' then raise exception 'This kit is already closed.'; end if;
  if coalesce(p_cash, 0) < 0 or coalesce(p_upi, 0) < 0 or coalesce(p_card, 0) < 0 then raise exception 'Amounts can’t be negative.'; end if;
  select show_date into s_date from public.shows where id = k.show_id;

  for r in select * from public.merch_kit_lines where kit_id = k.id loop
    select e into c from jsonb_array_elements(coalesce(p_counts, '[]'::jsonb)) e where (e ->> 'variant_id')::uuid = r.variant_id limit 1;
    if c is null or c ->> 'returned' is null then raise exception 'Count how many came back of every item.'; end if;
    if (c ->> 'returned')::integer < 0 or coalesce((c ->> 'given')::integer, 0) < 0 or coalesce((c ->> 'lost')::integer, 0) < 0 then
      raise exception 'Counts can’t be negative.';
    end if;
    select coalesce(sum(-m.qty), 0) into tapped from public.merch_stock_moves m where m.kit_id = k.id and m.variant_id = r.variant_id and m.reason = 'sale';
    rest := r.taken - tapped - (c ->> 'returned')::integer - coalesce((c ->> 'given')::integer, 0) - coalesce((c ->> 'lost')::integer, 0);
    if rest < 0 then raise exception 'More counted than went out for one of the items (% went, % already sold).', r.taken, tapped; end if;
    update public.merch_kit_lines
       set returned = (c ->> 'returned')::integer, given = coalesce((c ->> 'given')::integer, 0), lost = coalesce((c ->> 'lost')::integer, 0)
     where kit_id = k.id and variant_id = r.variant_id;
    if rest > 0 then
      sold_ids := sold_ids || r.variant_id;
      sold_qtys := sold_qtys || rest;
    end if;
  end loop;

  select coalesce(sum(cash_amount), 0), coalesce(sum(upi_amount), 0), coalesce(sum(card_amount), 0)
    into t_cash, t_upi, t_card from public.merch_sales where kit_id = k.id;

  if cardinality(sold_ids) > 0 or greatest(coalesce(p_cash, 0) - t_cash, 0) + greatest(coalesce(p_upi, 0) - t_upi, 0) + greatest(coalesce(p_card, 0) - t_card, 0) > 0 then
    insert into public.merch_sales (workspace_id, show_id, kit_id, date, mode, cash_amount, upi_amount, card_amount, held_by, notes)
    values (k.workspace_id, k.show_id, k.id, coalesce(s_date, current_date), 'count',
            greatest(coalesce(p_cash, 0) - t_cash, 0), greatest(coalesce(p_upi, 0) - t_upi, 0), greatest(coalesce(p_card, 0) - t_card, 0),
            auth.uid(), 'Counted at close')
    returning id into count_sale;
    insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, unit_price, show_id, sale_id, kit_id, date)
    select k.workspace_id, u.vid, -u.q, 'sale', coalesce(l.price, v.price, i.price), k.show_id, count_sale, k.id, coalesce(s_date, current_date)
      from unnest(sold_ids, sold_qtys) as u(vid, q)
      join public.merch_kit_lines l on l.kit_id = k.id and l.variant_id = u.vid
      join public.merch_variants v on v.id = u.vid
      join public.merch_items i on i.id = v.item_id;
  end if;

  update public.merch_kits
     set status = 'closed', cash_in = coalesce(p_cash, 0), upi_in = coalesce(p_upi, 0), card_in = coalesce(p_card, 0),
         close_notes = left(nullif(btrim(p_notes), ''), 2000), closed_by = auth.uid(), closed_at = now()
   where id = k.id;
end $$;


--
-- Name: confirm_split(uuid, uuid, jsonb, jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  who uuid := auth.uid();
  ids uuid[];
  one_show uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  s record;
  p record;
begin
  if who is null then raise exception 'Not signed in'; end if;
  if not (public.is_workspace_member(p_ws) and public.workspace_access(p_ws) = 'full' and public.section_level(p_ws, 'finance') = 'edit') then
    raise exception 'You can only view money in this workspace, not change it.';
  end if;
  if not public.finance_approver(p_ws) then raise exception 'Only an admin or treasurer can split shows.'; end if;

  select array_agg((x ->> 'id')::uuid) into ids from jsonb_array_elements(p_shows) x;
  if coalesce(cardinality(ids), 0) = 0 then raise exception 'Pick at least one show to split.'; end if;
  if cardinality(ids) <> (select count(distinct i) from unnest(ids) i) then raise exception 'A show is in this split twice.'; end if;

  -- Whoever confirms second waits here, then finds the show already split.
  perform 1 from public.shows where id = any(ids) and workspace_id = p_ws order by id for update;
  for s in
    select x.value ->> 'title' as title, (x.value ->> 'net')::numeric as net, sh.id, sh.split_at,
           coalesce((select sum(t.amount) from public.finance_transactions t where t.show_id = sh.id), 0) as now_net
      from jsonb_array_elements(p_shows) x
      left join public.shows sh on sh.id = (x.value ->> 'id')::uuid and sh.workspace_id = p_ws
  loop
    if s.id is null then raise exception '“%” is no longer there.', s.title; end if;
    if s.split_at is not null then raise exception '“%” has already been split. Nothing was changed.', s.title; end if;
    if s.net is null or abs(s.net - s.now_net) > 0.01 then
      raise exception '“%” has had an entry added or changed since you opened this. Reopen Split and check it again.', s.title;
    end if;
  end loop;
  one_show := case when cardinality(ids) = 1 then ids[1] end;

  for p in
    select (x ->> 'id')::uuid as id, (x ->> 'from_member')::uuid as from_member, (x ->> 'from_account')::uuid as from_account,
           (x ->> 'to_member')::uuid as to_member, round((x ->> 'amount')::numeric, 2) as amount, x ->> 'description' as description
      from jsonb_array_elements(p_payments) x
  loop
    if p.amount is null or p.amount <= 0 then raise exception 'Every payment needs an amount.'; end if;
    if num_nonnulls(p.from_member, p.from_account) <> 1 then raise exception 'Every payment comes from one person or one account.'; end if;
    if not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = p.to_member)
       or (p.from_member is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = p.from_member)) then
      raise exception 'Someone in this split is no longer in the workspace.';
    end if;
    if p.from_account is not null and not exists (select 1 from public.finance_accounts a where a.id = p.from_account and a.workspace_id = p_ws and a.archived_at is null) then
      raise exception 'One of the accounts paying out is archived or missing.';
    end if;

    if p.from_member = p.to_member then
      insert into public.finance_transactions (workspace_id, member_id, amount, description, category, show_id, date, recorded_by, split_run_id)
      values (p_ws, p.from_member, -p.amount, p.description, 'split', one_show, today, who, p_run);
    else
      insert into public.pending_payments (id, workspace_id, from_member, from_account, to_member, amount, description, category, show_id, split_run_id)
      values (p.id, p_ws, p.from_member, p.from_account, p.to_member, p.amount, p.description, 'split', one_show, p_run);
    end if;
  end loop;

  update public.shows set split_at = now() where id = any(ids) and workspace_id = p_ws;
  insert into public.split_runs (id, created_at, created_by, workspace_id, band_pct, total_net, total_band_fund, shows, payments, report)
  values (p_run, now(), who, p_ws, (p_record ->> 'band_pct')::numeric, coalesce((p_record ->> 'total_net')::numeric, 0), (p_record ->> 'total_band_fund')::numeric,
          coalesce(p_record -> 'shows', '[]'::jsonb), coalesce(p_record -> 'payments', '[]'::jsonb), p_record -> 'report');
end $$;


--
-- Name: core_features_object(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.core_features_object() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_object_agg(s, s = any(coalesce((select core_features from public.platform_settings where id = 1), public.all_sections())))
  from unnest(public.all_sections()) s
$$;


--
-- Name: create_demo_workspace(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_demo_workspace() RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  ws uuid;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select w.id into ws from public.workspaces w
   where w.owner_id = uid and (w.settings ->> 'demo')::boolean is true
   order by w.created_at limit 1;
  if ws is not null then return ws; end if;

  insert into public.workspaces (name, type, owner_id, kind, color, description, settings)
  values ('Demo band', 'band', uid, 'Demo', 'plum', 'A sample band to try Riggly in. Change anything; reset it any time.',
          jsonb_build_object('demo', true, 'features', public.core_features_object()))
  returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role, permissions) values
    (ws, uid, 'owner', '{}'::jsonb),
    (ws, 'd3e00000-0000-4000-8000-000000000001', 'member', '{}'::jsonb),
    (ws, 'd3e00000-0000-4000-8000-000000000002', 'member', '{"treasurer": true}'::jsonb),
    (ws, 'd3e00000-0000-4000-8000-000000000003', 'member', '{}'::jsonb),
    (ws, 'd3e00000-0000-4000-8000-000000000004', 'member', '{"merch_crew": true}'::jsonb);
  perform public.seed_demo_workspace(ws, uid);
  return ws;
end $$;


--
-- Name: create_invite(uuid, text, integer, integer, jsonb, jsonb, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_invite(p_ws uuid, p_role text, p_days integer, p_max integer, p_sections jsonb, p_grants jsonb, p_access_until date) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: create_personal_workspace(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_personal_workspace() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare ws uuid;
begin
  insert into public.workspaces (name, type, owner_id)
  values (coalesce(new.display_name, 'Me') || '''s space', 'personal', new.id) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  return new;
end $$;


--
-- Name: create_workspace(text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_workspace(p_name text, p_type text DEFAULT 'band'::text, p_kind text DEFAULT NULL::text, p_color text DEFAULT 'forest'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  clean text := btrim(coalesce(p_name, ''));
  clean_kind text := nullif(btrim(coalesce(p_kind, '')), '');
  ws uuid;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if char_length(clean) < 1 or char_length(clean) > 60 then raise exception 'Name must be 1-60 characters'; end if;
  if p_type <> 'band' then raise exception 'Unsupported workspace type'; end if;
  if clean_kind is not null and char_length(clean_kind) > 30 then raise exception 'Kind must be 30 characters or fewer'; end if;
  if p_color not in ('forest', 'plum', 'ink', 'ocean', 'amber', 'rose') then raise exception 'Unknown colour'; end if;
  if (select count(*) from public.workspaces w where w.owner_id = uid and w.type <> 'personal') >= 10 then
    raise exception 'You have reached the limit of 10 workspaces';
  end if;
  insert into public.workspaces (name, type, owner_id, kind, color, settings)
  values (clean, p_type, uid, clean_kind, p_color, jsonb_build_object('features', public.core_features_object()))
  returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, uid, 'owner');
  return ws;
end $$;


--
-- Name: delete_merch_order(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_merch_order(p_order uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  cut numeric;
  ft_amount numeric;
  money_removed boolean := false;
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source = 'website' and o.status <> 'cancelled' then
    raise exception 'Cancel this website order first, so the customer is told. Then you can delete it.';
  end if;

  if o.sale_id is not null then select * into s from public.merch_sales where id = o.sale_id for update; end if;

  if s.id is not null then
    if o.status <> 'cancelled' and s.finance_transaction_id is not null then
      -- One Finance entry can hold several sales, so only this order's part comes off.
      cut := coalesce(s.approved_amount, s.cash_amount + s.upi_amount + s.card_amount + s.online_amount);
      select amount into ft_amount from public.finance_transactions where id = s.finance_transaction_id for update;
      if ft_amount is not null and cut > 0 then
        if ft_amount - cut <= 0.004 then
          delete from public.finance_transactions where id = s.finance_transaction_id;
        else
          update public.finance_transactions set amount = round(ft_amount - cut, 2) where id = s.finance_transaction_id;
        end if;
        money_removed := true;
      end if;
    end if;
    -- Cancelling an approved website order brought its units back with moves that only name the order. They go together
    -- with the sale's own moves, so the stock doesn't change.
    if o.source = 'website' then
      delete from public.merch_stock_moves m
       where m.workspace_id = o.workspace_id and m.reason = 'return' and m.sale_id is null and m.order_id is null
         and m.note = 'Website order ' || left(o.website_order_id, 8) || ' cancelled';
    end if;
    delete from public.merch_sales where id = s.id;
  end if;

  -- Giveaway moves, and the returns from cancelling an approved offline order.
  delete from public.merch_stock_moves where order_id = o.id;
  delete from public.merch_online_orders where id = o.id;
  return jsonb_build_object('money_removed', money_removed);
end $$;


--
-- Name: delete_merch_sale(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_merch_sale(p_sale uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.merch_sales%rowtype;
  k public.merch_kits%rowtype;
  taken numeric;
  cut numeric;
  ft_amount numeric;
  split timestamptz;
begin
  select * into s from public.merch_sales where id = p_sale for update;
  if s.id is null then raise exception 'That sale is already gone.'; end if;
  if s.mode in ('online', 'order') then raise exception 'This belongs to an order. Cancel it from Orders instead.'; end if;
  if s.kit_id is not null then select * into k from public.merch_kits where id = s.kit_id for update; end if;

  if not public.merch_approver(s.workspace_id) then
    if s.status <> 'pending' or s.created_by is distinct from auth.uid() or (k.id is not null and k.status <> 'open') then
      raise exception 'Only an admin or someone with the Merch role can delete this sale.';
    end if;
  end if;

  select split_at into split from public.shows where id = coalesce(s.show_id, k.show_id);
  if split is not null and (s.status = 'approved' or k.status = 'approved') then
    raise exception 'This show’s money has already been split. Undo the split before deleting its sales.';
  end if;

  taken := s.cash_amount + s.upi_amount + s.card_amount;

  if k.id is not null and k.status <> 'open' then
    update public.merch_kits set
      cash_in = greatest(coalesce(cash_in, 0) - s.cash_amount, 0),
      upi_in = greatest(coalesce(upi_in, 0) - s.upi_amount, 0),
      card_in = greatest(coalesce(card_in, 0) - s.card_amount, 0)
    where id = k.id;
  end if;

  if s.finance_transaction_id is not null then
    cut := case when s.kit_id is null then coalesce(s.approved_amount, taken) else taken end;
    select amount into ft_amount from public.finance_transactions where id = s.finance_transaction_id for update;
    if ft_amount is not null then
      if ft_amount - cut <= 0.004 then
        delete from public.finance_transactions where id = s.finance_transaction_id;
      else
        update public.finance_transactions set amount = round(ft_amount - cut, 2) where id = s.finance_transaction_id;
      end if;
    end if;
    if k.id is not null then
      update public.merch_kits set approved_amount = greatest(coalesce(approved_amount, 0) - cut, 0) where id = k.id;
    end if;
  end if;

  delete from public.merch_sales where id = s.id;
end;
$$;


--
-- Name: delete_workspace(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_workspace(p_ws uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare ws_type text;
begin
  select type into ws_type from public.workspaces where id = p_ws;
  if ws_type is null then
    raise exception 'workspace not found';
  end if;
  if ws_type = 'personal' then
    raise exception 'a personal space can''t be deleted';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_ws and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  ) then
    raise exception 'only a workspace admin can delete it';
  end if;
  delete from public.workspaces where id = p_ws;
end $$;


--
-- Name: drop_group_memberships(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.drop_group_memberships() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  delete from public.workspace_group_members where workspace_id = old.workspace_id and user_id = old.user_id;
  return old;
end
$$;


--
-- Name: finance_accounts_limit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_accounts_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.archived_at is null then
    perform pg_advisory_xact_lock(hashtext(new.workspace_id::text));
    if (select count(*) from public.finance_accounts a
         where a.workspace_id = new.workspace_id and a.archived_at is null and a.id <> new.id) >= 5 then
      raise exception 'A workspace can have up to 5 accounts. Archive one to add another.';
    end if;
  end if;
  return new;
end
$$;


--
-- Name: finance_approvals_on(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_approvals_on(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select w.settings -> 'finance' -> 'features' ->> 'approvals' = 'true' from public.workspaces w where w.id = ws), false)
$$;


--
-- Name: finance_approver(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_approver(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.workspace_members m
     where m.workspace_id = ws and m.user_id = auth.uid()
       and (m.role in ('owner', 'admin') or m.permissions ->> 'treasurer' = 'true')
  )
$$;


--
-- Name: finance_audit_row(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_audit_row() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
begin
  insert into public.finance_audit (workspace_id, table_name, row_id, action, old_row, new_row)
  values ((r ->> 'workspace_id')::uuid, tg_table_name, (r ->> 'id')::uuid, lower(tg_op), o, n);
  return null;
end $$;


--
-- Name: finance_history(uuid, integer, integer, text, text, text, text, uuid, text, text, uuid, text, text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_history(p_ws uuid, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0, p_order text DEFAULT 'recorded'::text, p_dir text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_member text DEFAULT NULL::text, p_account uuid DEFAULT NULL::uuid, p_category text DEFAULT NULL::text, p_tag text DEFAULT NULL::text, p_project uuid DEFAULT NULL::uuid, p_q text DEFAULT NULL::text, p_q_categories text[] DEFAULT NULL::text[]) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  with running as materialized (
    select t.*,
           sum(case when t.category is distinct from 'reimbursement' and coalesce(t.account_id, t.member_id) is not null then t.amount else 0 end)
             over (order by t.created_at, t.id) as after_total,
           case when coalesce(t.account_id, t.member_id) is not null then
             sum(case when t.category is distinct from 'reimbursement' then t.amount else 0 end)
               over (partition by coalesce(t.account_id, t.member_id) order by t.created_at, t.id) end as after_holder
      from public.finance_transactions t where t.workspace_id = p_ws
  ), hit as materialized (
    select r.* from running r
      left join public.shows s on s.id = r.show_id
     where (p_dir is null or (p_dir = 'in' and r.amount >= 0) or (p_dir = 'out' and r.amount < 0))
       and (p_kind is null or (p_kind = 'show') = (r.show_id is not null))
       and (p_member is null or (p_member = 'none' and r.member_id is null and r.account_id is null) or r.member_id::text = p_member)
       and (p_account is null or r.account_id = p_account)
       and (p_category is null or r.category = p_category)
       and (p_tag is null or p_tag = any(r.tags))
       and (p_project is null or r.project_id = p_project)
       and (coalesce(btrim(p_q), '') = ''
            or position(lower(btrim(p_q)) in lower(r.description || ' ' || coalesce(s.title, '') || ' ' || array_to_string(r.tags, ' '))) > 0
            or coalesce(r.category, '') = any(p_q_categories))
  ), page as (
    select h.*, row_number() over (order by case when p_order = 'date' then h.date end desc nulls last, h.created_at desc, h.id desc) as n
      from hit h
     order by n limit greatest(coalesce(p_limit, 100), 1) offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(page) - 'n' order by n) from page), '[]'::jsonb),
    'count', (select count(*) from hit),
    'money_in', coalesce((select sum(amount) from hit where amount > 0 and coalesce(account_id, member_id) is not null
                           and coalesce(category, '') not in ('reimbursement', 'transfer', 'correction')), 0),
    'money_out', coalesce((select -sum(amount) from hit where amount < 0 and coalesce(account_id, member_id) is not null
                            and coalesce(category, '') not in ('reimbursement', 'transfer', 'correction')), 0)
  )
$$;


--
-- Name: finance_totals(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_totals(p_ws uuid) RETURNS jsonb
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  with t as materialized (
    select member_id, account_id, show_id, project_id, category, amount, tags
      from public.finance_transactions where workspace_id = p_ws
  )
  select jsonb_build_object(
    'count', (select count(*) from t),
    'members', coalesce((select jsonb_agg(x) from (
        select member_id as id,
               coalesce(sum(amount) filter (where category is distinct from 'reimbursement'), 0) as balance,
               coalesce(sum(amount) filter (where category = 'fund'), 0) as fund
          from t where member_id is not null group by member_id) x), '[]'::jsonb),
    'accounts', coalesce((select jsonb_agg(x) from (
        select account_id as id, sum(amount) as balance, count(*) as entries
          from t where account_id is not null group by account_id) x), '[]'::jsonb),
    'shows', coalesce((select jsonb_agg(x) from (
        select show_id as id, sum(amount) as net, coalesce(sum(amount) filter (where amount > 0), 0) as received
          from t where show_id is not null group by show_id) x), '[]'::jsonb),
    'projects', coalesce((select jsonb_agg(x) from (
        select project_id as id, category,
               coalesce(sum(amount) filter (where amount >= 0), 0) as money_in,
               coalesce(-sum(amount) filter (where amount < 0), 0) as money_out,
               count(*) as entries
          from t where project_id is not null group by project_id, category) x), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(distinct category) from t where category is not null), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(distinct tag) from t, unnest(t.tags) tag), '[]'::jsonb)
  )
$$;


--
-- Name: finance_transactions_check_account(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_transactions_check_account() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.account_id is not null and (tg_op = 'INSERT' or new.account_id is distinct from old.account_id) then
    if exists (select 1 from public.finance_accounts a where a.id = new.account_id and a.archived_at is not null) then
      raise exception 'That account is archived.';
    end if;
  end if;
  return new;
end
$$;


--
-- Name: grant_level(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.grant_level(ws uuid, sec text, item uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((
    select case when bool_or(g.level = 'edit') then 'edit' else 'view' end
      from public.access_grants g
     where g.workspace_id = ws and g.user_id = auth.uid() and g.section = sec and g.item_id = item
       and (g.until is null or now() < ((g.until + 1)::timestamp at time zone 'Asia/Kolkata'))
    having count(*) > 0
  ), 'none')
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$;


--
-- Name: in_workspace_group(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.in_workspace_group(g uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.workspace_group_members gm where gm.group_id = g and gm.user_id = auth.uid())
$$;


--
-- Name: invite_access(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invite_access(p_token text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare i public.workspace_invites%rowtype;
begin
  select * into i from public.workspace_invites where token = p_token;
  if i.id is null or i.role = 'admin' then return null; end if;
  return jsonb_build_object(
    'sections', coalesce(i.permissions -> 'sections', '{}'::jsonb)
                || case when i.permissions ->> 'merch_crew' = 'true' then '{"merch":"items"}'::jsonb else '{}'::jsonb end,
    'access_until', i.permissions -> 'access_until',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('section', g ->> 'section', 'title', coalesce(
        case g ->> 'section'
          when 'shows'    then (select s.title from public.shows s where s.id::text = g ->> 'item_id' and s.workspace_id = i.workspace_id)
          when 'setlists' then (select s.title from public.setlists s where s.id::text = g ->> 'item_id' and s.workspace_id = i.workspace_id)
          when 'songs'    then (select s.title from public.songs s where s.id::text = g ->> 'item_id' and s.workspace_id = i.workspace_id)
          when 'tasks'    then (select b.name from public.task_boards b where b.id::text = g ->> 'item_id' and b.workspace_id = i.workspace_id)
          when 'notes'    then (select n.title from public.notes n where n.id::text = g ->> 'item_id' and n.workspace_id = i.workspace_id)
          when 'calendar' then (select e.title from public.calendar_events e where e.id::text = g ->> 'item_id' and e.workspace_id = i.workspace_id)
          when 'agencies' then (select a.name from public.event_management a where a.id::text = g ->> 'item_id' and a.workspace_id = i.workspace_id)
          when 'finance'  then coalesce((select p.name from public.finance_projects p where p.id::text = g ->> 'item_id' and p.workspace_id = i.workspace_id),
                                        (select b.name from public.budgets b where b.id::text = g ->> 'item_id' and b.workspace_id = i.workspace_id))
          when 'recordings' then (select r.title from public.recordings r where r.id::text = g ->> 'item_id' and r.workspace_id = i.workspace_id)
          when 'merch'    then (select coalesce(s.title, 'Merch kit') from public.merch_kits k left join public.shows s on s.id = k.show_id where k.id::text = g ->> 'item_id' and k.workspace_id = i.workspace_id)
        end, '')))
      from jsonb_array_elements(case when jsonb_typeof(i.permissions -> 'grants') = 'array' then i.permissions -> 'grants' else '[]'::jsonb end) g
    ), '[]'::jsonb)
  );
end $$;


--
-- Name: invite_crew(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invite_crew(p_token text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(i.permissions ->> 'merch_crew' = 'true' or i.permissions -> 'sections' ->> 'merch' = 'items', false) and i.role <> 'admin'
    from public.workspace_invites i where i.token = p_token;
$$;


--
-- Name: invite_my_role(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invite_my_role(p_token text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select m.role from public.workspace_invites i
    join public.workspace_members m on m.workspace_id = i.workspace_id and m.user_id = auth.uid()
   where i.token = p_token;
$$;


--
-- Name: invite_preview(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invite_preview(p_token text) RETURNS TABLE(workspace_name text, workspace_type text, state text, workspace_color text, workspace_avatar_url text, invited_by_name text, invite_role text, expires_at timestamp with time zone, member_count integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select w.name, w.type,
    case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      when i.max_uses is not null and i.use_count >= i.max_uses then 'used_up'
      when w.type = 'personal' or public.workspace_access(w.id) <> 'full' then 'unavailable'
      else 'valid'
    end,
    w.color,
    w.avatar_url,
    nullif(btrim(p.display_name), ''),
    i.role,
    i.expires_at,
    (select count(*)::integer from public.workspace_members m where m.workspace_id = w.id)
  from public.workspace_invites i
  join public.workspaces w on w.id = i.workspace_id
  left join public.profiles p on p.id = i.created_by
  where i.token = p_token;
$$;


--
-- Name: invite_sections(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invite_sections(p_token text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when i.role = 'admin' then null else i.permissions -> 'sections' end
    from public.workspace_invites i where i.token = p_token;
$$;


--
-- Name: is_limited_member(text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_limited_member(p_role text, p_permissions jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  select p_role = 'guest' or (p_role not in ('owner', 'admin') and (
    coalesce(p_permissions ->> 'merch_crew', 'false') = 'true'
    or not exists (
      select 1 from unnest(array['shows','setlists','songs','recordings','finance','merch','calendar','tasks','notes','agencies']) k
       where coalesce(p_permissions -> 'sections' ->> k, 'edit') in ('view', 'edit')
    )
  ))
$$;


--
-- Name: is_platform_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_platform_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.platform_admins a where a.user_id = auth.uid())
$$;


--
-- Name: is_workspace_admin(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_workspace_admin(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  )
$$;


--
-- Name: is_workspace_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_workspace_member(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.workspace_members m where m.workspace_id = ws and m.user_id = auth.uid());
$$;


--
-- Name: item_level(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.item_level(ws uuid, sec text, item uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s text := public.section_scope(ws, sec);
begin
  if s in ('view', 'edit') then return s; end if;
  if s <> 'items' or item is null then return 'none'; end if;
  return public.grant_level(ws, sec, item);
end $$;


--
-- Name: join_with_invite(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.join_with_invite(p_token text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
end $_$;


--
-- Name: keep_workspace_features(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.keep_workspace_features() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  k text;
begin
  if public.is_platform_admin() then return new; end if;
  foreach k in array array['features', 'today_off'] loop
    if (new.settings -> k) is distinct from (old.settings -> k) then
      new.settings := (coalesce(new.settings, '{}'::jsonb) - k)
        || case when old.settings ? k then jsonb_build_object(k, old.settings -> k) else '{}'::jsonb end;
    end if;
  end loop;
  return new;
end $$;


--
-- Name: mark_pending_payment_paid(uuid, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.mark_pending_payment_paid(p_id uuid, p_date date DEFAULT CURRENT_DATE, p_ref text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  p public.pending_payments%rowtype;
  txn_id uuid;
  descr text;
begin
  if uid is null then raise exception 'Not signed in'; end if;

  select * into p from public.pending_payments where id = p_id for update;
  if not found or not public.is_workspace_member(p.workspace_id) then
    raise exception 'This payment no longer exists.';
  end if;
  if p.paid_at is not null then raise exception 'Already marked paid.'; end if;
  if public.workspace_access(p.workspace_id) <> 'full' or public.section_level(p.workspace_id, 'finance') <> 'edit' then
    raise exception 'You can''t change money in this workspace.';
  end if;
  if p.from_member is distinct from uid and p.to_member <> uid and not public.finance_approver(p.workspace_id) then
    raise exception 'Only the payer, the person being paid, or a treasurer can mark this paid.';
  end if;

  descr := p.description || case when nullif(btrim(p_ref), '') is not null then ' · ' || left(btrim(p_ref), 80) else '' end;

  insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, show_id, date, recorded_by)
  values (p.workspace_id, p.from_member, p.from_account, -p.amount, descr, p.category, p.show_id, p_date, uid)
  returning id into txn_id;

  if p.category = 'balance_reimbursement' then
    insert into public.finance_transactions (workspace_id, member_id, amount, description, category, show_id, date, recorded_by)
    values (p.workspace_id, p.to_member, p.amount, descr, p.category, null, p_date, uid);
  end if;

  update public.pending_payments
    set paid_at = now(), paid_transaction_id = txn_id, paid_by = uid, paid_ref = nullif(left(btrim(p_ref), 80), '')
    where id = p_id;
  return txn_id;
end $$;


--
-- Name: member_access_ended(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.member_access_ended(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select coalesce((
    select m.role not in ('owner', 'admin')
       and (m.permissions ->> 'access_until') ~ '^\d{4}-\d{2}-\d{2}$'
       and now() >= (((m.permissions ->> 'access_until')::date + 1)::timestamp at time zone 'Asia/Kolkata')
      from public.workspace_members m where m.workspace_id = ws and m.user_id = auth.uid()
  ), false)
$_$;


--
-- Name: merch_approver(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_approver(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.workspace_members m
     where m.workspace_id = ws and m.user_id = auth.uid()
       and (m.role in ('owner', 'admin') or m.permissions ->> 'merch_manager' = 'true')
  )
$$;


--
-- Name: merch_can_edit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_can_edit(ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.merch_scope(ws) = 'full' and public.section_level(ws, 'merch') = 'edit'
$$;


--
-- Name: merch_item_in_my_kit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_item_in_my_kit(p_item uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.merch_variants v
      join public.merch_kit_lines l on l.variant_id = v.id
     where v.item_id = p_item and public.merch_kit_visible(l.kit_id)
  )
$$;


--
-- Name: merch_kit_mine(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_kit_mine(p_kit uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.merch_kits k
     where k.id = p_kit and not public.member_access_ended(k.workspace_id)
       and (k.lead_id = auth.uid() or auth.uid() = any (k.helper_ids) or public.grant_level(k.workspace_id, 'merch', k.id) = 'edit')
  )
$$;


--
-- Name: merch_kit_status(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_kit_status(p_kit uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select status from public.merch_kits where id = p_kit
$$;


--
-- Name: merch_kit_visible(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_kit_visible(p_kit uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1 from public.merch_kits k
     where k.id = p_kit and not public.member_access_ended(k.workspace_id)
       and (k.lead_id = auth.uid() or auth.uid() = any (k.helper_ids) or public.grant_level(k.workspace_id, 'merch', k.id) <> 'none')
  )
$$;


--
-- Name: merch_online_stock(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_online_stock(p_ws uuid) RETURNS TABLE(item_id uuid, item_name text, item_kind text, variant_id uuid, label text, variant_position double precision, stock integer, in_kits integer, available integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with stock as (
    select m.variant_id, sum(m.qty)::integer as n from public.merch_stock_moves m where m.workspace_id = p_ws group by m.variant_id
  ), kit_sold as (
    select m.kit_id, m.variant_id, sum(-m.qty)::integer as n
      from public.merch_stock_moves m
     where m.workspace_id = p_ws and m.kit_id is not null and m.reason = 'sale'
     group by m.kit_id, m.variant_id
  ), held as (
    select l.variant_id, sum(greatest(l.taken - coalesce(ks.n, 0) - coalesce(l.returned, 0), 0))::integer as n
      from public.merch_kit_lines l
      join public.merch_kits k on k.id = l.kit_id and k.status <> 'approved'
      left join kit_sold ks on ks.kit_id = l.kit_id and ks.variant_id = l.variant_id
     where l.workspace_id = p_ws
     group by l.variant_id
  )
  select i.id, i.name, i.kind, v.id, v.label, v.position,
         coalesce(s.n, 0), coalesce(h.n, 0), greatest(coalesce(s.n, 0) - coalesce(h.n, 0), 0)
    from public.merch_items i
    join public.merch_variants v on v.item_id = i.id and v.archived_at is null
    left join stock s on s.variant_id = v.id
    left join held h on h.variant_id = v.id
   where i.workspace_id = p_ws and i.archived_at is null
   order by i.position, i.name, v.position
$$;


--
-- Name: merch_sale_is_mine(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_sale_is_mine(p_sale uuid, p_ws uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
                                                                                                                                 select exists (select 1 from public.merch_sales s where s.id = p_sale and s.workspace_id = p_ws and s.created_by = auth.uid());
                                                                                                                                 $$;


--
-- Name: merch_sale_open(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_sale_open(p_sale uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.merch_sales s where s.id = p_sale and s.status = 'pending')
$$;


--
-- Name: merch_scope(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_scope(ws uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((
    select case
      when not public.workspace_feature_on(ws, 'merch') then 'none'
      when m.role in ('owner', 'admin') then 'full'
      when public.member_access_ended(ws) then 'none'
      when m.permissions ->> 'merch_manager' = 'true' then 'full'
      else case public.section_scope(ws, 'merch') when 'items' then 'crew' when 'none' then 'none' else 'full' end
    end
    from public.workspace_members m where m.workspace_id = ws and m.user_id = auth.uid()
  ), 'none')
$$;


--
-- Name: merch_variant_in_my_kit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merch_variant_in_my_kit(p_variant uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.merch_kit_lines l where l.variant_id = p_variant and public.merch_kit_visible(l.kit_id))
$$;


--
-- Name: merge_songs(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merge_songs(p_keep uuid, p_drop uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  k public.songs%rowtype;
  d public.songs%rowtype;
begin
  if p_keep = p_drop then raise exception 'Pick two different songs'; end if;
  select * into k from public.songs where id = p_keep for update;
  select * into d from public.songs where id = p_drop for update;
  if k.id is null or d.id is null then raise exception 'Song not found'; end if;
  if k.workspace_id <> d.workspace_id then raise exception 'Songs are in different workspaces'; end if;
  if section_level(k.workspace_id, 'songs') <> 'edit' then raise exception 'You can’t edit songs here'; end if;

  delete from public.setlist_songs s
    where s.song_id = p_drop
      and exists (select 1 from public.setlist_songs x where x.setlist_id = s.setlist_id and x.song_id = p_keep);
  update public.setlist_songs set song_id = p_keep where song_id = p_drop;

  update public.notes set song_id = p_keep where song_id = p_drop;
  update public.recordings set song_id = p_keep where song_id = p_drop;
  update public.song_references set song_id = p_keep where song_id = p_drop;

  delete from public.song_group_notes g
    where g.song_id = p_drop
      and exists (select 1 from public.song_group_notes x where x.group_id = g.group_id and x.song_id = p_keep);
  update public.song_group_notes set song_id = p_keep where song_id = p_drop;

  update public.songs set
    artist = coalesce(nullif(trim(k.artist), ''), d.artist),
    song_key = coalesce(nullif(trim(k.song_key), ''), d.song_key),
    bpm = coalesce(k.bpm, d.bpm),
    chord_chart = case when coalesce(trim(k.chord_chart), '') = '' then d.chord_chart else k.chord_chart end,
    notes = case when coalesce(trim(k.notes), '') = '' then d.notes else k.notes end,
    cover_url = coalesce(k.cover_url, d.cover_url)
  where id = p_keep;

  delete from public.songs where id = p_drop;
end;
$$;


--
-- Name: move_money(uuid, uuid, uuid, uuid, uuid, numeric, text, text, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.move_money(p_ws uuid, p_from_account uuid, p_from_member uuid, p_to_account uuid, p_to_member uuid, p_amount numeric, p_from_desc text, p_to_desc text, p_date date DEFAULT CURRENT_DATE) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  tid uuid := gen_random_uuid();
  amt numeric := round(p_amount, 2);
  who uuid := auth.uid();
begin
  if who is null then raise exception 'Not signed in'; end if;
  if not (public.is_workspace_member(p_ws) and public.workspace_access(p_ws) = 'full'
          and public.section_level(p_ws, 'finance') = 'edit') then
    raise exception 'You can only view money in this workspace, not move it.';
  end if;
  if not public.finance_approver(p_ws) then
    raise exception 'Only an admin or treasurer can move money.';
  end if;

  if (p_from_account is null) = (p_from_member is null) or (p_to_account is null) = (p_to_member is null) then
    raise exception 'Choose where the money comes from and where it goes.';
  end if;
  if p_from_account is not distinct from p_to_account and p_from_member is not distinct from p_to_member then
    raise exception 'Choose two different places.';
  end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount above zero.'; end if;
  if coalesce(char_length(btrim(p_from_desc)), 0) not between 1 and 300 or coalesce(char_length(btrim(p_to_desc)), 0) not between 1 and 300 then
    raise exception 'The note is too long.';
  end if;

  if p_from_account is not null and not exists (select 1 from public.finance_accounts a where a.id = p_from_account and a.workspace_id = p_ws and a.archived_at is null) then
    raise exception 'The account you are moving from is archived or missing.';
  end if;
  if p_to_account is not null and not exists (select 1 from public.finance_accounts a where a.id = p_to_account and a.workspace_id = p_ws and a.archived_at is null) then
    raise exception 'The account you are moving to is archived or missing.';
  end if;
  if p_from_member is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = p_from_member) then
    raise exception 'That person is not in this workspace.';
  end if;
  if p_to_member is not null and not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = p_to_member) then
    raise exception 'That person is not in this workspace.';
  end if;

  insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, date, recorded_by, transfer_id)
  values
    (p_ws, p_from_member, p_from_account, -amt, btrim(p_from_desc), 'transfer', coalesce(p_date, current_date), who, tid),
    (p_ws, p_to_member, p_to_account, amt, btrim(p_to_desc), 'transfer', coalesce(p_date, current_date), who, tid);

  return tid;
end $$;


--
-- Name: my_merch_kits(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.my_merch_kits(p_ws uuid) RETURNS TABLE(id uuid, show_id uuid, show_title text, show_date date, venue text, status text, lead_id uuid, helper_ids uuid[], closed_at timestamp with time zone, approved_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select k.id, k.show_id, s.title, s.show_date, s.venue, k.status, k.lead_id, k.helper_ids, k.closed_at, k.approved_at
    from public.merch_kits k left join public.shows s on s.id = k.show_id
   where k.workspace_id = p_ws and public.merch_kit_visible(k.id)
   order by s.show_date desc nulls last, k.created_at desc
$$;


--
-- Name: notes_guard_visibility(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notes_guard_visibility() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.visibility is distinct from old.visibility and auth.uid() is not null and auth.uid() <> old.created_by then
    raise exception 'only the author can change who can see this note';
  end if;
  return new;
end $$;


--
-- Name: pay_offline_order(uuid, text, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pay_offline_order(p_order uuid, p_method text, p_holder uuid DEFAULT NULL::uuid, p_proofs jsonb DEFAULT '[]'::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  holder uuid := coalesce(p_holder, auth.uid());
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders are already paid.'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled.'; end if;
  if o.payment <> 'unpaid' then raise exception 'This order is already sorted. Reload to see it.'; end if;
  if p_method is null or p_method not in ('cash', 'upi', 'card') then raise exception 'Pick how they paid.'; end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = o.workspace_id and m.user_id = holder) then holder := auth.uid(); end if;

  update public.merch_sales
     set status = 'pending', held_by = holder, date = (now() at time zone 'Asia/Kolkata')::date,
         cash_amount = case when p_method = 'cash' then o.total else 0 end,
         upi_amount = case when p_method = 'upi' then o.total else 0 end,
         card_amount = case when p_method = 'card' then o.total else 0 end
   where id = o.sale_id and status = 'unpaid';
  if not found then raise exception 'This order’s sale is missing. Cancel it and add it again.'; end if;
  perform public.add_order_proofs(o.workspace_id, o.sale_id, p_method, p_proofs);
  update public.merch_stock_moves m set unit_price = (l ->> 'price')::numeric
    from jsonb_array_elements(o.lines) l
   where m.order_id = o.id and m.reason = 'sale' and m.variant_id = (l ->> 'variant_id')::uuid;
  update public.merch_online_orders set payment = 'paid', paid_at = now(), updated_at = now() where id = o.id;
end $$;


--
-- Name: read_level(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.read_level(ws uuid, sec text, item uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare l text := public.item_level(ws, sec, item);
begin
  if l <> 'none' or item is null then return l; end if;
  if not public.workspace_feature_on(ws, sec) or public.member_access_ended(ws) then return 'none'; end if;
  if sec = 'setlists' then
    if exists (select 1 from public.setlists s where s.id = item and s.show_id is not null
               and public.read_level(ws, 'shows', s.show_id) <> 'none') then return 'view'; end if;
  elsif sec = 'songs' then
    if exists (select 1 from public.setlist_songs ss where ss.song_id = item and ss.workspace_id = ws
               and public.read_level(ws, 'setlists', ss.setlist_id) <> 'none') then return 'view'; end if;
  elsif sec = 'notes' then
    if exists (select 1 from public.notes n where n.id = item
               and ((n.show_id is not null and public.read_level(ws, 'shows', n.show_id) <> 'none')
                 or (n.song_id is not null and public.read_level(ws, 'songs', n.song_id) <> 'none'))) then return 'view'; end if;
  end if;
  return 'none';
end $$;


--
-- Name: record_kit_sale(uuid, jsonb, numeric, numeric, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_kit_sale(p_kit uuid, p_lines jsonb, p_cash numeric DEFAULT 0, p_upi numeric DEFAULT 0, p_card numeric DEFAULT 0, p_notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  k public.merch_kits%rowtype;
  s_date date;
  new_sale uuid;
  r record;
  left_n integer;
  units integer := 0;
  v_ids uuid[];
  v_qtys integer[];
begin
  select * into k from public.merch_kits where id = p_kit for update;
  if k.id is null then raise exception 'That kit is no longer there.'; end if;
  if not (public.merch_kit_mine(k.id) or public.merch_can_edit(k.workspace_id)) then raise exception 'You aren’t on this kit.'; end if;
  if public.workspace_access(k.workspace_id) <> 'full' then raise exception 'This workspace is read-only.'; end if;
  if k.status <> 'open' then raise exception 'This kit is closed. Ask an admin to reopen it.'; end if;
  if coalesce(p_cash, 0) < 0 or coalesce(p_upi, 0) < 0 or coalesce(p_card, 0) < 0 then raise exception 'Amounts can’t be negative.'; end if;

  -- What's being sold: one entry per item, quantities added up.
  select array_agg(t.vid), array_agg(t.q) into v_ids, v_qtys
    from (
      select (e ->> 'variant_id')::uuid as vid, sum((e ->> 'qty')::integer)::integer as q
        from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) e
       where coalesce((e ->> 'qty')::integer, 0) > 0
       group by 1
    ) t;

  for r in
    select u.vid, u.q, l.taken
      from unnest(coalesce(v_ids, '{}'::uuid[]), coalesce(v_qtys, '{}'::integer[])) as u(vid, q)
      left join public.merch_kit_lines l on l.kit_id = k.id and l.variant_id = u.vid
  loop
    if r.taken is null then raise exception 'One of those items isn’t in this kit.'; end if;
    select r.taken - coalesce(sum(-m.qty), 0) into left_n from public.merch_stock_moves m where m.kit_id = k.id and m.variant_id = r.vid and m.reason = 'sale';
    if r.q > left_n then raise exception 'Only % of one of those items left in the kit.', greatest(left_n, 0); end if;
    units := units + r.q;
  end loop;
  if units = 0 and coalesce(p_cash, 0) + coalesce(p_upi, 0) + coalesce(p_card, 0) = 0 then raise exception 'Add what was sold.'; end if;

  select show_date into s_date from public.shows where id = k.show_id;
  insert into public.merch_sales (workspace_id, show_id, kit_id, date, mode, cash_amount, upi_amount, card_amount, held_by, notes)
  values (k.workspace_id, k.show_id, k.id, coalesce(s_date, current_date), 'stall', coalesce(p_cash, 0), coalesce(p_upi, 0), coalesce(p_card, 0), auth.uid(), left(nullif(btrim(p_notes), ''), 2000))
  returning id into new_sale;

  insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, unit_price, show_id, sale_id, kit_id, date)
  select k.workspace_id, u.vid, -u.q, 'sale', coalesce(l.price, v.price, i.price), k.show_id, new_sale, k.id, coalesce(s_date, current_date)
    from unnest(coalesce(v_ids, '{}'::uuid[]), coalesce(v_qtys, '{}'::integer[])) as u(vid, q)
    join public.merch_kit_lines l on l.kit_id = k.id and l.variant_id = u.vid
    join public.merch_variants v on v.id = u.vid
    join public.merch_items i on i.id = v.item_id;

  return new_sale;
end $$;


--
-- Name: record_offline_order(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_offline_order(p_ws uuid, p_order jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me uuid := auth.uid();
  ext_id text := (p_order ->> 'key')::uuid::text;
  pay text := p_order ->> 'payment';
  method text := coalesce(p_order ->> 'method', '');
  who text := btrim(coalesce(p_order ->> 'customer_name', ''));
  total numeric := round(coalesce((p_order ->> 'total')::numeric, 0), 2);
  holder uuid := coalesce(nullif(p_order ->> 'held_by', '')::uuid, me);
  today date := (now() at time zone 'Asia/Kolkata')::date;
  existing public.merch_online_orders%rowtype;
  order_lines jsonb;
  sale uuid;
  oid uuid;
  short boolean;
  ref text;
begin
  if not public.merch_approver(p_ws) then raise exception 'Only an admin or someone with the Merch role can add orders.'; end if;
  if ext_id is null then raise exception 'Reload and try again.'; end if;
  if pay is null or pay not in ('paid', 'unpaid', 'giveaway') then raise exception 'Say whether it’s paid, not paid yet or a giveaway.'; end if;
  if who = '' then raise exception 'Add the customer’s name.'; end if;
  if pay = 'paid' and method not in ('cash', 'upi', 'card') then raise exception 'Pick how they paid.'; end if;
  if pay = 'giveaway' then total := 0;
  elsif total <= 0 then raise exception 'Add the amount, or make it a giveaway.'; end if;

  perform pg_advisory_xact_lock(hashtext('merch_online_order:' || p_ws::text || ':' || ext_id));
  select * into existing from public.merch_online_orders where workspace_id = p_ws and website_order_id = ext_id;
  if existing.id is not null then
    return jsonb_build_object('order_id', existing.id, 'created', false, 'stock_short', existing.stock_short);
  end if;

  if jsonb_typeof(p_order -> 'lines') is distinct from 'array' or jsonb_array_length(p_order -> 'lines') = 0 then
    raise exception 'Add what they’re getting.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_order -> 'lines') l where coalesce((l ->> 'qty')::integer, 0) not between 1 and 1000) then
    raise exception 'Every item needs a quantity.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_order -> 'lines') l
              where not exists (select 1 from public.merch_variants v join public.merch_items i on i.id = v.item_id
                                 where v.id = (l ->> 'variant_id')::uuid and v.workspace_id = p_ws and v.archived_at is null and i.archived_at is null)) then
    raise exception 'Some of those items are no longer there. Reload and try again.';
  end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = holder) then holder := me; end if;

  select jsonb_agg(jsonb_build_object('variant_id', v.id, 'item', i.name, 'label', v.label, 'qty', w.qty,
                                      'price', case when pay = 'giveaway' then 0 else coalesce(v.price, i.price, 0) end)
                   order by i.position, i.name, v.position)
    into order_lines
    from (select (l ->> 'variant_id')::uuid as variant_id, sum((l ->> 'qty')::integer)::integer as qty
            from jsonb_array_elements(p_order -> 'lines') l group by 1) w
    join public.merch_variants v on v.id = w.variant_id
    join public.merch_items i on i.id = v.item_id;

  select coalesce(bool_or((l ->> 'qty')::integer > coalesce(s.available, 0)), false) into short
    from jsonb_array_elements(order_lines) l
    left join public.merch_online_stock(p_ws) s on s.variant_id = (l ->> 'variant_id')::uuid;

  ref := left(ext_id, 8);
  if pay <> 'giveaway' then
    insert into public.merch_sales (workspace_id, show_id, date, mode, status, cash_amount, upi_amount, card_amount, held_by, notes, created_by)
    values (p_ws, null, today, 'order', case when pay = 'paid' then 'pending' else 'unpaid' end,
            case when pay = 'paid' and method = 'cash' then total else 0 end,
            case when pay = 'paid' and method = 'upi' then total else 0 end,
            case when pay = 'paid' and method = 'card' then total else 0 end,
            case when pay = 'paid' then holder end, left('Order ' || ref || ' · ' || who, 2000), me)
    returning id into sale;
    if pay = 'paid' then perform public.add_order_proofs(p_ws, sale, method, p_order -> 'proofs'); end if;
  end if;

  insert into public.merch_online_orders (workspace_id, website_order_id, source, payment, created_by, sale_id, status, customer_name,
                                          email, phone, address, city, state, pincode, lines, total, paid_at, stock_short)
  values (p_ws, ext_id, 'offline', pay, me, sale, 'paid', left(who, 200),
          left(nullif(btrim(p_order ->> 'email'), ''), 320), left(nullif(btrim(p_order ->> 'phone'), ''), 40),
          left(nullif(btrim(p_order ->> 'address'), ''), 1000), left(nullif(btrim(p_order ->> 'city'), ''), 120),
          left(nullif(btrim(p_order ->> 'state'), ''), 120), left(nullif(btrim(p_order ->> 'pincode'), ''), 20),
          order_lines, total, case when pay = 'paid' then now() end, short)
  returning id into oid;

  insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, unit_price, sale_id, order_id, note, date, created_by)
  select p_ws, (l ->> 'variant_id')::uuid, -((l ->> 'qty')::integer), case when pay = 'giveaway' then 'giveaway' else 'sale' end,
         case when pay = 'paid' then (l ->> 'price')::numeric end, sale, oid, left('Order ' || ref || ' · ' || who, 500), today, me
    from jsonb_array_elements(order_lines) l;

  return jsonb_build_object('order_id', oid, 'created', true, 'stock_short', short);
end $$;


--
-- Name: record_online_order(uuid, jsonb, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_online_order(p_ws uuid, p_order jsonb, p_holder uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ext_id text := btrim(coalesce(p_order ->> 'website_order_id', ''));
  existing public.merch_online_orders%rowtype;
  holder uuid;
  sale uuid;
  order_id uuid;
  total numeric := round(coalesce((p_order ->> 'total')::numeric, 0), 2);
  paid timestamptz := coalesce((p_order ->> 'paid_at')::timestamptz, now());
  sale_day date := (coalesce((p_order ->> 'paid_at')::timestamptz, now()) at time zone 'Asia/Kolkata')::date;
  short boolean := false;
  r record;
begin
  if ext_id = '' then raise exception 'The website order id is missing.'; end if;
  if jsonb_typeof(p_order -> 'lines') <> 'array' or jsonb_array_length(p_order -> 'lines') = 0 then
    raise exception 'The order has no items.';
  end if;

  -- One order at a time, so a retry and the first attempt can't both save it.
  perform pg_advisory_xact_lock(hashtext('merch_online_order:' || p_ws::text || ':' || ext_id));
  select * into existing from public.merch_online_orders where workspace_id = p_ws and website_order_id = ext_id;
  if existing.id is not null then
    return jsonb_build_object('order_id', existing.id, 'sale_id', existing.sale_id, 'created', false, 'stock_short', existing.stock_short);
  end if;

  holder := p_holder;
  if holder is null or not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = holder) then
    select owner_id into holder from public.workspaces where id = p_ws;
  end if;
  if holder is null then raise exception 'No one to hold the money for this workspace.'; end if;

  -- Every line must be a live variant of this workspace, with a whole positive quantity.
  for r in
    select (l ->> 'variant_id')::uuid as variant_id, (l ->> 'qty')::integer as qty
      from jsonb_array_elements(p_order -> 'lines') l
  loop
    if r.qty is null or r.qty <= 0 then raise exception 'Every item needs a quantity.'; end if;
    if not exists (select 1 from public.merch_variants v where v.id = r.variant_id and v.workspace_id = p_ws) then
      raise exception 'An item in the order isn’t in Riggly.';
    end if;
  end loop;

  -- Paid already, so the order is saved even if stock ran out in the meantime; it's flagged for someone to sort out.
  select exists (
    select 1
      from (select (l ->> 'variant_id')::uuid as variant_id, sum((l ->> 'qty')::integer) as qty
              from jsonb_array_elements(p_order -> 'lines') l group by 1) want
      join public.merch_online_stock(p_ws) s on s.variant_id = want.variant_id
     where want.qty > s.available
  ) or exists (
    select 1 from jsonb_array_elements(p_order -> 'lines') l
     where not exists (select 1 from public.merch_online_stock(p_ws) s where s.variant_id = (l ->> 'variant_id')::uuid)
  ) into short;

  insert into public.merch_sales (workspace_id, show_id, date, mode, online_amount, held_by, notes, created_by)
  values (p_ws, null, sale_day, 'online', total, holder,
          left('Website order ' || left(ext_id, 8) || coalesce(' · ' || nullif(btrim(p_order ->> 'customer_name'), ''), ''), 2000),
          holder)
  returning id into sale;

  insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, unit_price, sale_id, note, date, created_by)
  select p_ws, (l ->> 'variant_id')::uuid, -((l ->> 'qty')::integer), 'sale',
         nullif(l ->> 'price', '')::numeric, sale, left('Website order ' || left(ext_id, 8), 500), sale_day, holder
    from jsonb_array_elements(p_order -> 'lines') l;

  insert into public.merch_online_orders (workspace_id, website_order_id, sale_id, status, customer_name, email, phone,
                                          address, city, state, pincode, lines, total, payment_ref, paid_at, stock_short)
  values (p_ws, ext_id, sale, 'paid',
          left(coalesce(nullif(btrim(p_order ->> 'customer_name'), ''), 'Website customer'), 200),
          left(p_order ->> 'email', 320), left(p_order ->> 'phone', 40), left(p_order ->> 'address', 1000),
          left(p_order ->> 'city', 120), left(p_order ->> 'state', 120), left(p_order ->> 'pincode', 20),
          p_order -> 'lines', total, left(p_order ->> 'payment_ref', 200), paid, short)
  returning id into order_id;

  return jsonb_build_object('order_id', order_id, 'sale_id', sale, 'created', true, 'stock_short', short);
end $$;


--
-- Name: remove_member(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.remove_member(p_ws uuid, p_user uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if p_user = auth.uid() then raise exception 'Use “Leave” to remove yourself.'; end if;
  if not public.can_manage_member(p_ws, p_user) then raise exception 'Only admins, or the member who invited this guest, can remove them.'; end if;
  delete from public.access_grants where workspace_id = p_ws and user_id = p_user;
  delete from public.workspace_members where workspace_id = p_ws and user_id = p_user and role <> 'owner';
end $$;


--
-- Name: rename_finance_tag(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rename_finance_tag(p_ws uuid, p_old text, p_new text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare clean text := nullif(btrim(coalesce(p_new, '')), '');
begin
  if clean is null then
    update public.finance_transactions set tags = array_remove(tags, p_old)
     where workspace_id = p_ws and p_old = any(tags);
  else
    update public.finance_transactions
       set tags = (select array_agg(distinct x) from unnest(array_replace(tags, p_old, clean)) as x)
     where workspace_id = p_ws and p_old = any(tags);
  end if;
end $$;


--
-- Name: rename_workspace(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rename_workspace(p_ws uuid, p_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare clean text := btrim(coalesce(p_name, ''));
begin
  if not public.is_workspace_admin(p_ws) then raise exception 'Only an admin can rename this workspace'; end if;
  if (select type from public.workspaces where id = p_ws) = 'personal' then raise exception 'Personal spaces cannot be renamed'; end if;
  if char_length(clean) < 1 or char_length(clean) > 60 then raise exception 'Name must be 1-60 characters'; end if;
  update public.workspaces set name = clean where id = p_ws;
end $$;


--
-- Name: reopen_merch_kit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reopen_merch_kit(p_kit uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare k public.merch_kits%rowtype;
begin
  select * into k from public.merch_kits where id = p_kit for update;
  if k.id is null then raise exception 'That kit is no longer there.'; end if;
  if not public.merch_approver(k.workspace_id) then raise exception 'Only an admin or someone with the Merch role can reopen a kit.'; end if;
  if k.status <> 'closed' then raise exception 'Only a closed kit can be reopened.'; end if;
  delete from public.merch_sales where kit_id = k.id and mode = 'count';
  update public.merch_kit_lines set returned = null, given = 0, lost = 0 where kit_id = k.id;
  update public.merch_kits set status = 'open', cash_in = null, upi_in = null, card_in = null, close_notes = null, closed_by = null, closed_at = null where id = k.id;
end $$;


--
-- Name: reset_demo_workspace(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reset_demo_workspace(p_ws uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not exists (
    select 1 from public.workspaces w
     where w.id = p_ws and w.owner_id = auth.uid() and (w.settings ->> 'demo')::boolean is true
  ) then
    raise exception 'Only your own demo can be reset.';
  end if;
  delete from public.workspaces where id = p_ws;
  return public.create_demo_workspace();
end $$;


--
-- Name: revoke_workspace_invite(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.revoke_workspace_invite(p_invite uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare i public.workspace_invites%rowtype;
begin
  select * into i from public.workspace_invites where id = p_invite;
  if i.id is null or not (public.is_workspace_admin(i.workspace_id) or i.created_by = auth.uid()) then raise exception 'Invite not found'; end if;
  update public.workspace_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end $$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: save_device_push_token(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_device_push_token(p_token text, p_platform text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
end $_$;


--
-- Name: save_push_subscription(text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or char_length(p_endpoint) > 1000 then
    raise exception 'Not a valid push endpoint';
  end if;
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set profile_id = excluded.profile_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;


--
-- Name: section_level(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.section_level(ws uuid, sec text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case public.section_scope(ws, sec) when 'items' then 'none' else public.section_scope(ws, sec) end
$$;


--
-- Name: section_scope(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.section_scope(ws uuid, sec text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: seed_demo_workspace(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.seed_demo_workspace(ws uuid, me uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  arjun constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  meera constant uuid := 'd3e00000-0000-4000-8000-000000000002';
  kabir constant uuid := 'd3e00000-0000-4000-8000-000000000003';
  zoya  constant uuid := 'd3e00000-0000-4000-8000-000000000004';
  d date := current_date;
  ag_soundwave uuid; ag_golden uuid;
  s_fest uuid; s_cafe uuid; s_sangeet uuid; s_corp uuid; s_rooftop uuid; s_nye uuid;
  sl_fest uuid; sl_sangeet uuid;
  songs uuid[] := '{}';
  sid uuid;
  board uuid; b_todo uuid; b_doing uuid; b_done uuid;
  tee uuid; stk uuid; v uuid;
  r record;
  i integer := 0;
begin
  insert into event_management (workspace_id, name, contact_name, contact_phone, base_location, notes, created_by)
  values (ws, 'Soundwave Events', 'Rohit', '+91 98000 11111', 'Bengaluru', 'Books college fests and corporate nights.', me)
  returning id into ag_soundwave;
  insert into event_management (workspace_id, name, contact_name, contact_phone, base_location, notes, created_by)
  values (ws, 'Golden Hour Weddings', 'Priya', '+91 98000 22222', 'Mumbai', 'Wedding planners. Pay 50% advance.', me)
  returning id into ag_golden;

  insert into shows (workspace_id, title, show_date, venue, booking_status, format, fee, fee_received, event_management_id, poc_name, poc_phone, notes, created_by)
  values (ws, 'Spring Beats college fest', d - 40, 'Christ University, Bengaluru', 'Completed', 'College Gig', 60000, true, ag_soundwave, 'Rohit', '+91 98000 11111', '45-minute set, headline slot.', me)
  returning id into s_fest;
  insert into shows (workspace_id, title, show_date, venue, booking_status, format, fee, fee_received, notes, created_by)
  values (ws, 'Friday night at The Humming Tree', d - 12, 'The Humming Tree, Bengaluru', 'Completed', 'Ticketed event', 25000, true, 'Ticketed. Two sets with a break.', me)
  returning id into s_cafe;
  insert into shows (workspace_id, title, show_date, venue, booking_status, format, fee, event_management_id, poc_name, poc_phone, notes, created_by)
  values (ws, 'Mehta sangeet', d + 6, 'Taj West End, Bengaluru', 'Advance Received', 'Wedding/Private event', 120000, ag_golden, 'Priya', '+91 98000 22222', 'Family wants a Bollywood medley for the couple''s entry.', me)
  returning id into s_sangeet;
  insert into shows (workspace_id, title, show_date, venue, booking_status, format, fee, event_management_id, created_by)
  values (ws, 'Acme Tech annual night', d + 18, 'Sheraton Grand, Whitefield', 'Confirmed', 'Corporate events', 80000, ag_soundwave, me)
  returning id into s_corp;
  insert into shows (workspace_id, title, show_date, venue, booking_status, format, fee, notes, created_by)
  values (ws, 'Rooftop session at Skyline', d + 33, 'Skyline Bar, Indiranagar', 'Quotation Shared', 'Mall/Public event', 40000, 'Sent the quote, waiting to hear back.', me)
  returning id into s_rooftop;
  insert into shows (workspace_id, title, show_date, venue, booking_status, notes, created_by)
  values (ws, 'New Year''s Eve party', d + 45, 'Goa (venue to be confirmed)', 'Inquiry', 'They asked for availability and a rough price.', me)
  returning id into s_nye;

  for r in select * from (values
    ('Monsoon Letters', 'Demo band', 'G', 92, '4/4', E'{start_of_part: Intro}\nG D Em C\n{end_of_part}\n\n{start_of_part: Verse}\nG D Em C (x2)\n{end_of_part}\n\n{start_of_part: Chorus}\nC G D Em\nC G D D\n{end_of_part}'),
    ('Highway at Dawn', 'Demo band', 'D', 118, '4/4', E'{start_of_part: Verse}\nD A Bm G\n{end_of_part}\n\n{start_of_part: Chorus}\nG A D Bm\nG A D D\n{end_of_part}\n\nBridge - Em G A A'),
    ('Chai and Static', 'Demo band', 'Am', 84, '4/4', E'{start_of_part: Verse}\nAm F C G\n{end_of_part}\n\n{start_of_part: Chorus}\nF G Am Am\nF G C E\n{end_of_part}'),
    ('Paper Kites', 'Demo band', 'C', 100, '4/4', E'{start_of_part: Verse}\nC Am F G\n{end_of_part}\n\n{start_of_part: Chorus}\nF G Em Am\nF G C C\n{end_of_part}'),
    ('Old City Lights', 'Demo band', 'E', 126, '4/4', E'Intro - E B C#m A\n\n{start_of_part: Verse}\nE B C#m A\n{end_of_part}\n\n{start_of_part: Chorus}\nA B E C#m\nA B E E\n{end_of_part}'),
    ('Saffron Sky', 'Demo band', 'F#m', 76, '6/8', E'{start_of_part: Verse}\nF#m D A E\n{end_of_part}\n\n{start_of_part: Chorus}\nD E F#m F#m\nD E A A\n{end_of_part}'),
    ('Last Train Home', 'Demo band', 'A', 110, '4/4', E'{start_of_part: Verse}\nA E F#m D\n{end_of_part}\n\n{start_of_part: Chorus}\nD E A F#m\nD E A A\n{end_of_part}\n\nOutro - D E A (hold)'),
    ('Small Hours', 'Demo band', 'Dm', 68, '3/4', E'{start_of_part: Verse}\nDm Bb F C\n{end_of_part}\n\n{start_of_part: Chorus}\nBb C Dm Dm\nBb C F A\n{end_of_part}'),
    ('Rickshaw Racer', 'Demo band', 'B', 140, '4/4', E'Riff - B A E B (x4)\n\n{start_of_part: Verse}\nB A E B\n{end_of_part}\n\n{start_of_part: Chorus}\nE F# B G#m\nE F# B B\n{end_of_part}'),
    ('Wedding Lights Medley', 'Demo band', 'G', 104, '4/4', E'Medley for entries and sangeets.\n\nPart 1 - G C D G\nPart 2 - Em C G D\nPart 3 - C D G G (big finish)')
  ) as x(title, artist, song_key, bpm, ts, chart)
  loop
    insert into songs (workspace_id, title, artist, song_key, bpm, time_signature, chord_chart, created_by)
    values (ws, r.title, r.artist, r.song_key, r.bpm, r.ts, r.chart, me)
    returning id into sid;
    songs := songs || sid;
  end loop;

  insert into setlists (workspace_id, title, show_date, venue, show_id, created_by)
  values (ws, 'Spring Beats college fest', d - 40, 'Christ University, Bengaluru', s_fest, me) returning id into sl_fest;
  insert into setlists (workspace_id, title, show_date, venue, show_id, notes, created_by)
  values (ws, 'Mehta sangeet', d + 6, 'Taj West End, Bengaluru', s_sangeet, 'Medley for the couple''s entry, then the main set.', me) returning id into sl_sangeet;
  insert into setlist_songs (workspace_id, setlist_id, song_id, position, section)
  select ws, sl_fest, songs[n], n, 'Main Set' from generate_series(1, 7) n;
  insert into setlist_songs (workspace_id, setlist_id, song_id, position, section) values
    (ws, sl_sangeet, songs[10], 1, 'Entry'),
    (ws, sl_sangeet, songs[1], 2, 'Main Set'), (ws, sl_sangeet, songs[4], 3, 'Main Set'),
    (ws, sl_sangeet, songs[6], 4, 'Main Set'), (ws, sl_sangeet, songs[2], 5, 'Main Set'),
    (ws, sl_sangeet, songs[7], 6, 'Main Set');

  insert into calendar_events (workspace_id, title, start_date, end_date, notes, created_by, visibility) values
    (ws, 'Jam for the sangeet', d + 3, d + 3, 'Run the medley twice.', me, 'details'),
    (ws, 'Studio days', d + 10, d + 11, 'Recording Monsoon Letters.', me, 'details');
  insert into unavailability (workspace_id, member_id, start_date, end_date, reason, visibility)
  values (ws, meera, d + 20, d + 22, 'Family trip', 'details');

  insert into finance_transactions (workspace_id, member_id, amount, description, category, show_id, date, recorded_by) values
    (ws, me,    60000, 'Spring Beats fee', 'show_fee', s_fest, d - 38, me),
    (ws, arjun, -8000, 'Sound engineer', 'sound', s_fest, d - 40, me),
    (ws, kabir, -2400, 'Cabs to the venue', 'travel', s_fest, d - 40, me),
    (ws, me,    25000, 'Humming Tree fee', 'show_fee', s_cafe, d - 10, me),
    (ws, zoya,  -1800, 'Dinner after the gig', 'food', s_cafe, d - 12, me),
    (ws, me,    60000, 'Sangeet advance (50%)', 'show_fee', s_sangeet, d - 5, me),
    (ws, meera, -4500, 'Jam room, three sessions', 'misc', null, d - 7, me),
    (ws, me,    -3200, 'New guitar strings and cables', 'equipment', null, d - 15, me);
  update shows set split_at = now() - interval '30 days' where id = s_fest;

  insert into task_boards (workspace_id, name, labels, created_by) values (ws, 'Band', '[]'::jsonb, me) returning id into board;
  insert into task_buckets (workspace_id, board_id, name, position) values (ws, board, 'To do', 1) returning id into b_todo;
  insert into task_buckets (workspace_id, board_id, name, position) values (ws, board, 'Doing', 2) returning id into b_doing;
  insert into task_buckets (workspace_id, board_id, name, position) values (ws, board, 'Done', 3) returning id into b_done;
  insert into tasks (workspace_id, board_id, bucket_id, title, description, progress, priority, due_date, assignee_ids, checklist, position, created_by) values
    (ws, board, b_todo, 'Send the sangeet setlist to Priya', 'She wants it a week before.', 'not_started', 'urgent', d + 1, array[me], '[]'::jsonb, 1, me),
    (ws, board, b_todo, 'Book cabs for the sangeet', null, 'not_started', 'important', d + 4, array[kabir], '[]'::jsonb, 2, me),
    (ws, board, b_doing, 'Learn the Wedding Lights medley', null, 'in_progress', 'important', d + 3, array[me, arjun, meera, kabir, zoya],
      '[{"id": "c1", "text": "Part 1", "done": true}, {"id": "c2", "text": "Part 2", "done": false}, {"id": "c3", "text": "Big finish", "done": false}]'::jsonb, 1, me),
    (ws, board, b_doing, 'Order more T-shirts in M', 'Running low after the fest.', 'in_progress', 'medium', d + 9, array[zoya], '[]'::jsonb, 2, me),
    (ws, board, b_done, 'Send invoice to Soundwave', null, 'completed', 'medium', d - 35, array[me], '[]'::jsonb, 1, me);
  update tasks set completed_at = now() - interval '35 days' where board_id = board and progress = 'completed';

  insert into notes (workspace_id, title, content, created_by, visibility, show_id, pinned)
  values (ws, 'Sangeet requests', E'Couple''s entry: Wedding Lights medley.\nNo songs after 10:30 pm.\nDJ takes over at 11.', me, 'shared', s_sangeet, true);

  insert into merch_items (workspace_id, name, kind, price, created_by) values (ws, 'Band T-shirt', 'Apparel', 600, me) returning id into tee;
  insert into merch_items (workspace_id, name, kind, price, created_by) values (ws, 'Sticker pack', 'Accessories', 100, me) returning id into stk;
  for r in select * from (values ('S', 15, 1), ('M', 25, 2), ('L', 20, 3)) as x(label, qty, pos) loop
    insert into merch_variants (workspace_id, item_id, label, low_stock_at, position) values (ws, tee, r.label, 5, r.pos) returning id into v;
    insert into merch_stock_moves (workspace_id, variant_id, qty, reason, unit_cost, note, date, created_by)
    values (ws, v, r.qty, 'restock', 250, 'First print run', d - 50, me);
  end loop;
  insert into merch_variants (workspace_id, item_id, label, low_stock_at, position) values (ws, stk, 'One size', 20, 1) returning id into v;
  insert into merch_stock_moves (workspace_id, variant_id, qty, reason, unit_cost, note, date, created_by)
  values (ws, v, 100, 'restock', 20, 'First print run', d - 50, me);
end $$;


--
-- Name: set_finance_settings(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_finance_settings(p_ws uuid, p_settings jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_workspace_admin(p_ws) then raise exception 'Only an admin can change money settings'; end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then raise exception 'Invalid settings'; end if;
  if char_length(p_settings::text) > 50000 then raise exception 'Settings are too large'; end if;

  update public.workspaces w
     set settings = jsonb_set(coalesce(w.settings, '{}'::jsonb), '{finance}', p_settings, true)
   where w.id = p_ws;
end $$;


--
-- Name: set_member_access(uuid, uuid, jsonb, date, jsonb, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_member_access(p_ws uuid, p_user uuid, p_sections jsonb, p_access_until date, p_grants jsonb, p_access_manager boolean DEFAULT NULL::boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


--
-- Name: set_member_role(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_member_role(p_ws uuid, p_user uuid, p_role text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
           when p_role = 'guest' then (coalesce(m.permissions, '{}'::jsonb) - 'sections') || jsonb_build_object('sections', (
             select coalesce(jsonb_object_agg(k, case when m.permissions -> 'sections' ->> k = 'items' then 'items' else 'none' end), '{}'::jsonb)
               from unnest(array['shows','setlists','songs','recordings','finance','merch','calendar','tasks','notes','agencies']) k))
           when t.role = 'guest' and p_role = 'member' then (coalesce(m.permissions, '{}'::jsonb) - 'sections' - 'access_until')
           else coalesce(m.permissions, '{}'::jsonb)
         end
   where m.workspace_id = p_ws and m.user_id = p_user;
end $$;


--
-- Name: set_offline_order_status(uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_offline_order_status(p_order uuid, p_status text, p_tracking text DEFAULT NULL::text, p_reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  refund boolean := false;
begin
  if p_status is null or p_status not in ('shipped', 'cancelled') then raise exception 'Unknown order status.'; end if;
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders ship and cancel through the website.'; end if;
  if o.status = 'cancelled' or o.status = p_status then
    return jsonb_build_object('status', o.status, 'refund_in_finance', o.refund_in_finance, 'changed', false);
  end if;

  if p_status = 'shipped' then
    update public.merch_online_orders
       set status = 'shipped', tracking_number = left(nullif(btrim(p_tracking), ''), 200), shipped_at = now(), updated_at = now()
     where id = o.id;
    return jsonb_build_object('status', 'shipped', 'refund_in_finance', false, 'changed', true);
  end if;

  if nullif(btrim(p_reason), '') is null then raise exception 'Say why it’s being cancelled.'; end if;
  if o.sale_id is not null then select * into s from public.merch_sales where id = o.sale_id for update; end if;
  if s.id is not null and s.status = 'approved' then
    insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, order_id, note, date, created_by)
    select o.workspace_id, m.variant_id, -m.qty, 'return', o.id, left('Order ' || left(o.website_order_id, 8) || ' cancelled', 500),
           (now() at time zone 'Asia/Kolkata')::date, auth.uid()
      from public.merch_stock_moves m where m.sale_id = s.id and m.reason = 'sale';
    refund := true;
  elsif s.id is not null then
    update public.merch_online_orders set sale_id = null where id = o.id;
    delete from public.merch_sales where id = s.id;
  else
    delete from public.merch_stock_moves where order_id = o.id and reason = 'giveaway';
  end if;

  update public.merch_online_orders
     set status = 'cancelled', cancelled_at = now(), cancel_reason = left(btrim(p_reason), 1000), refund_in_finance = refund, updated_at = now()
   where id = o.id;
  return jsonb_build_object('status', 'cancelled', 'refund_in_finance', refund, 'changed', true);
end $$;


--
-- Name: set_online_order_status(uuid, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_online_order_status(p_ws uuid, p_website_order_id text, p_status text, p_tracking text DEFAULT NULL::text, p_reason text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  s public.merch_sales%rowtype;
  refund boolean := false;
begin
  if p_status not in ('shipped', 'cancelled') then raise exception 'Unknown order status.'; end if;
  select * into o from public.merch_online_orders where workspace_id = p_ws and website_order_id = p_website_order_id for update;
  if o.id is null then raise exception 'That order isn’t in Riggly.'; end if;

  if o.status = 'cancelled' then
    return jsonb_build_object('status', o.status, 'refund_in_finance', o.refund_in_finance, 'changed', false);
  end if;

  if p_status = 'shipped' then
    update public.merch_online_orders
       set status = 'shipped', tracking_number = left(nullif(btrim(p_tracking), ''), 200),
           shipped_at = coalesce(shipped_at, now()), updated_at = now()
     where id = o.id;
    return jsonb_build_object('status', 'shipped', 'refund_in_finance', false, 'changed', true);
  end if;

  if o.sale_id is not null then
    select * into s from public.merch_sales where id = o.sale_id for update;
  end if;
  if s.id is not null and s.status = 'pending' then
    -- Not approved yet: the sale and its stock moves go, so stock and pending money are as if it never happened.
    update public.merch_online_orders set sale_id = null where id = o.id;
    delete from public.merch_sales where id = s.id;
  elsif s.id is not null then
    -- Money's already in Finance: the units come back, the refund is taken off in Finance by hand.
    insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, note, date, created_by)
    select p_ws, m.variant_id, -m.qty, 'return', left('Website order ' || left(o.website_order_id, 8) || ' cancelled', 500),
           (now() at time zone 'Asia/Kolkata')::date, s.created_by
      from public.merch_stock_moves m where m.sale_id = s.id and m.reason = 'sale';
    refund := true;
  end if;

  update public.merch_online_orders
     set status = 'cancelled', cancelled_at = now(), cancel_reason = left(nullif(btrim(p_reason), ''), 1000),
         refund_in_finance = refund, updated_at = now()
   where id = o.id;
  return jsonb_build_object('status', 'cancelled', 'refund_in_finance', refund, 'changed', true);
end $$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: shares_workspace_with(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.shares_workspace_with(other uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (
    select 1
    from public.workspace_members a
    join public.workspace_members b on b.workspace_id = a.workspace_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;


--
-- Name: task_check_assignees(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_check_assignees() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if exists (
    select 1 from unnest(new.assignee_ids) as a(user_id)
    where not exists (select 1 from public.workspace_members m where m.workspace_id = new.workspace_id and m.user_id = a.user_id)
  ) then
    raise exception 'assignee is not a member of this workspace';
  end if;
  return new;
end $$;


--
-- Name: task_check_bucket(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_check_bucket() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if not exists (select 1 from public.task_buckets b where b.id = new.bucket_id and b.board_id = new.board_id) then
    raise exception 'bucket does not belong to this board';
  end if;
  return new;
end $$;


--
-- Name: task_set_workspace_from_parent(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_set_workspace_from_parent() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
declare ws uuid;
begin
  execute format('select workspace_id from public.%I where id = $1', tg_argv[0])
    into ws using (to_jsonb(new) ->> tg_argv[1])::uuid;
  new.workspace_id := ws;
  return new;
end $_$;


--
-- Name: task_touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.task_touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;


--
-- Name: today_card_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.today_card_ids() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    AS $$
  select array['next', 'actions', 'jump-to', 'tasks', 'money', 'coming-up', 'tip', 'updates', 'review', 'news', 'start', 'tip2']
$$;


--
-- Name: today_config(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.today_config(p_ws uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ws_off jsonb;
begin
  if not public.is_workspace_member(p_ws) then return null; end if;
  select coalesce(w.settings -> 'today_off', '[]'::jsonb) into ws_off from public.workspaces w where w.id = p_ws;
  return jsonb_build_object(
    'content', coalesce((select s.today from public.platform_settings s where s.id = 1), '{}'::jsonb),
    'workspace_off', coalesce(ws_off, '[]'::jsonb),
    'announcements', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body, 'link_url', a.link_url,
                                          'link_label', a.link_label, 'tone', a.tone) order by a.starts_at desc)
        from public.announcements a
       where a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
         and (a.workspace_ids is null or p_ws = any(a.workspace_ids))
    ), '[]'::jsonb)
  );
end $$;


--
-- Name: transfer_workspace_ownership(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.transfer_workspace_ownership(p_ws uuid, p_new_owner uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  ws_type text;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select type into ws_type from public.workspaces where id = p_ws;
  if ws_type is null then raise exception 'Workspace not found'; end if;
  if ws_type = 'personal' then raise exception 'A personal space cannot be transferred'; end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = uid and m.role = 'owner') then
    raise exception 'Only the owner can transfer this workspace';
  end if;
  if p_new_owner = uid then raise exception 'You already own this workspace'; end if;
  if not exists (select 1 from public.workspace_members m where m.workspace_id = p_ws and m.user_id = p_new_owner) then
    raise exception 'The new owner must already be a member';
  end if;

  update public.workspace_members set role = 'admin' where workspace_id = p_ws and user_id = uid;
  update public.workspace_members set role = 'owner' where workspace_id = p_ws and user_id = p_new_owner;
  update public.workspaces set owner_id = p_new_owner where id = p_ws;
end $$;


--
-- Name: undo_kit_sale(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_kit_sale(p_sale uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s public.merch_sales%rowtype;
begin
  select * into s from public.merch_sales where id = p_sale for update;
  if s.id is null or s.kit_id is null then raise exception 'That sale is no longer there.'; end if;
  if public.merch_kit_status(s.kit_id) <> 'open' or s.status <> 'pending' then raise exception 'This kit is closed. Ask an admin to reopen it.'; end if;
  if not (s.created_by = auth.uid() or public.merch_can_edit(s.workspace_id)) then raise exception 'Only the person who recorded this sale can undo it.'; end if;
  delete from public.merch_sales where id = s.id;
end $$;


--
-- Name: undo_split(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_split(p_run uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  run public.split_runs%rowtype;
  show_ids uuid[];
  who uuid := auth.uid();
begin
  if who is null then raise exception 'Not signed in'; end if;
  select * into run from public.split_runs where id = p_run;
  if not found then raise exception 'That split no longer exists.'; end if;
  if not (public.is_workspace_member(run.workspace_id) and public.workspace_access(run.workspace_id) = 'full'
          and public.section_level(run.workspace_id, 'finance') = 'edit') then
    raise exception 'You can only view money in this workspace, not change it.';
  end if;
  if not public.finance_approver(run.workspace_id) then
    raise exception 'Only an admin or treasurer can undo a split.';
  end if;
  if run.reconstructed then
    raise exception 'This split was rebuilt from old records, so it can’t be undone.';
  end if;

  select coalesce(array_agg((s->>'id')::uuid), '{}') into show_ids
  from jsonb_array_elements(run.shows) s where coalesce(s->>'id', '') <> '';

  if exists (select 1 from public.pending_payments where split_run_id = p_run and paid_at is not null) then
    raise exception 'Some of this split has already been paid. Undo those payments first.';
  end if;
  if exists (
    select 1 from public.split_runs r, jsonb_array_elements(r.shows) s
    where r.workspace_id = run.workspace_id and r.id <> run.id and r.created_at > run.created_at
      and (s->>'id')::uuid = any(show_ids)
  ) then
    raise exception 'A show in this split was split again later. Undo the newer split first.';
  end if;

  delete from public.pending_payments where split_run_id = p_run and paid_at is null;
  delete from public.finance_transactions where split_run_id = p_run and category = 'split';
  update public.shows set split_at = null where id = any(show_ids) and workspace_id = run.workspace_id;
  delete from public.split_runs where id = p_run;
end $$;


--
-- Name: update_kit_sale(uuid, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_kit_sale(p_sale uuid, p_amount numeric, p_method text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s public.merch_sales%rowtype;
begin
  select * into s from public.merch_sales where id = p_sale for update;
  if s.id is null or s.kit_id is null then raise exception 'That sale is no longer there.'; end if;
  if not (public.merch_kit_mine(s.kit_id) or public.merch_can_edit(s.workspace_id)) then raise exception 'You aren’t on this kit.'; end if;
  if public.workspace_access(s.workspace_id) <> 'full' then raise exception 'This workspace is read-only.'; end if;
  if public.merch_kit_status(s.kit_id) <> 'open' or s.status <> 'pending' then raise exception 'This kit is closed. Ask an admin to reopen it.'; end if;
  if s.mode <> 'stall' then raise exception 'Only sales made at the stall can be changed here.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Enter an amount of 0 or more.'; end if;
  if p_method not in ('cash', 'upi', 'card') then raise exception 'Pick cash, UPI or card.'; end if;

  update public.merch_sales
     set cash_amount = case when p_method = 'cash' then round(p_amount, 2) else 0 end,
         upi_amount  = case when p_method = 'upi'  then round(p_amount, 2) else 0 end,
         card_amount = case when p_method = 'card' then round(p_amount, 2) else 0 end
   where id = s.id;
end $$;


--
-- Name: update_offline_order(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_offline_order(p_order uuid, p_details jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  o public.merch_online_orders%rowtype;
  who text := btrim(coalesce(p_details ->> 'customer_name', ''));
begin
  select * into o from public.merch_online_orders where id = p_order for update;
  if o.id is null or not public.merch_approver(o.workspace_id) then raise exception 'That order is no longer there.'; end if;
  if o.source <> 'offline' then raise exception 'Website orders are changed on the website.'; end if;
  if o.status <> 'paid' then raise exception 'Only orders that haven’t shipped can be changed.'; end if;
  if who = '' then raise exception 'Add the customer’s name.'; end if;
  update public.merch_online_orders
     set customer_name = left(who, 200), email = left(nullif(btrim(p_details ->> 'email'), ''), 320),
         phone = left(nullif(btrim(p_details ->> 'phone'), ''), 40), address = left(nullif(btrim(p_details ->> 'address'), ''), 1000),
         city = left(nullif(btrim(p_details ->> 'city'), ''), 120), state = left(nullif(btrim(p_details ->> 'state'), ''), 120),
         pincode = left(nullif(btrim(p_details ->> 'pincode'), ''), 20), updated_at = now()
   where id = o.id;
end $$;


--
-- Name: update_workspace_details(uuid, text, text, text, text, text, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_workspace_details(p_ws uuid, p_name text DEFAULT NULL::text, p_kind text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_color text DEFAULT NULL::text, p_avatar_url text DEFAULT NULL::text, p_clear_avatar boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ws_type text;
  clean_name text := case when p_name is null then null else btrim(p_name) end;
  clean_kind text := case when p_kind is null then null else btrim(p_kind) end;
  clean_desc text := case when p_description is null then null else btrim(p_description) end;
begin
  if not public.is_workspace_admin(p_ws) then raise exception 'Only an admin can change this workspace'; end if;
  select type into ws_type from public.workspaces where id = p_ws;
  if ws_type is null then raise exception 'Workspace not found'; end if;

  if clean_name is not null then
    if ws_type = 'personal' then raise exception 'Personal spaces cannot be renamed'; end if;
    if char_length(clean_name) < 1 or char_length(clean_name) > 60 then raise exception 'Name must be 1-60 characters'; end if;
  end if;
  if clean_kind is not null and char_length(clean_kind) > 30 then raise exception 'Kind must be 30 characters or fewer'; end if;
  if clean_desc is not null and char_length(clean_desc) > 300 then raise exception 'Description must be 300 characters or fewer'; end if;
  if p_color is not null and p_color not in ('forest', 'plum', 'ink', 'ocean', 'amber', 'rose') then raise exception 'Unknown colour'; end if;
  if p_avatar_url is not null and (char_length(p_avatar_url) > 500 or p_avatar_url !~ '^https?://') then raise exception 'Invalid image address'; end if;

  update public.workspaces w set
    name = coalesce(clean_name, w.name),
    kind = case when clean_kind is null then w.kind else nullif(clean_kind, '') end,
    description = case when clean_desc is null then w.description else nullif(clean_desc, '') end,
    color = coalesce(p_color, w.color),
    avatar_url = case when p_clear_avatar then null else coalesce(p_avatar_url, w.avatar_url) end
  where w.id = p_ws;
end $$;


--
-- Name: workspace_access(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.workspace_access(ws uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case
    when w.type = 'personal' then 'full'
    when w.status = 'blocked' or (w.blocked_at is not null and w.blocked_at <= now()) then 'none'
    when w.status = 'read_only' or (w.read_only_until is not null and w.read_only_until <= now()) then 'read_only'
    else 'full'
  end
  from public.workspaces w where w.id = ws;
$$;


--
-- Name: workspace_attention(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.workspace_attention() RETURNS TABLE(workspace_id uuid, member_count integer, next_show_date date, tasks_due integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
  select
    m.workspace_id,
    (select count(*)::int from public.workspace_members x
      where x.workspace_id = m.workspace_id and not public.is_limited_member(x.role, x.permissions)),
    case when public.section_level(m.workspace_id, 'shows') <> 'none' then
      (select min(s.show_date) from public.shows s, today where s.workspace_id = m.workspace_id and s.show_date >= today.d)
    end,
    (select count(*)::int from public.tasks t, today
      where t.workspace_id = m.workspace_id
        and t.progress <> 'completed'
        and auth.uid() = any (t.assignee_ids)
        and t.due_date is not null
        and t.due_date <= today.d + 7
        and public.read_level(t.workspace_id, 'tasks', t.board_id) <> 'none')
  from public.workspace_members m
  where m.user_id = auth.uid();
$$;


--
-- Name: workspace_feature_on(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.workspace_feature_on(ws uuid, sec text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select (w.settings -> 'features' ->> sec)::boolean from public.workspaces w where w.id = ws), true)
$$;


--
-- Name: write_ok(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.write_ok(ws uuid, sec text, item uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s text := public.section_scope(ws, sec);
begin
  if s = 'edit' then return true; end if;
  return s = 'items' and item is not null and public.grant_level(ws, sec, item) = 'edit';
end $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: access_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_grants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    section text NOT NULL,
    item_id uuid NOT NULL,
    level text DEFAULT 'view'::text NOT NULL,
    until date,
    granted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT access_grants_level_check CHECK ((level = ANY (ARRAY['view'::text, 'edit'::text]))),
    CONSTRAINT access_grants_section_check CHECK ((section = ANY (ARRAY['shows'::text, 'setlists'::text, 'songs'::text, 'recordings'::text, 'finance'::text, 'merch'::text, 'calendar'::text, 'tasks'::text, 'notes'::text, 'agencies'::text])))
);


--
-- Name: announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    body text,
    link_url text,
    link_label text,
    tone text DEFAULT 'info'::text NOT NULL,
    workspace_ids uuid[],
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT announcements_body_check CHECK (((body IS NULL) OR (char_length(body) <= 500))),
    CONSTRAINT announcements_check CHECK (((ends_at IS NULL) OR (ends_at > starts_at))),
    CONSTRAINT announcements_link_label_check CHECK (((link_label IS NULL) OR (char_length(link_label) <= 30))),
    CONSTRAINT announcements_link_url_check CHECK (((link_url IS NULL) OR ((char_length(link_url) <= 500) AND (link_url ~ '^(https://|/)'::text)))),
    CONSTRAINT announcements_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 80))),
    CONSTRAINT announcements_tone_check CHECK ((tone = ANY (ARRAY['info'::text, 'good'::text, 'warn'::text])))
);


--
-- Name: budget_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.budget_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    budget_id uuid NOT NULL,
    kind text NOT NULL,
    delta numeric(12,2) DEFAULT 0 NOT NULL,
    note text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT budget_adjustments_kind_check CHECK ((kind = ANY (ARRAY['created'::text, 'top_up'::text, 'reduce'::text, 'closed'::text, 'reopened'::text])))
);


--
-- Name: budgets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.budgets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    allocated_amount numeric(12,2) NOT NULL,
    recurrence text DEFAULT 'none'::text NOT NULL,
    start_date date DEFAULT CURRENT_DATE NOT NULL,
    end_date date,
    status text DEFAULT 'active'::text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid NOT NULL,
    CONSTRAINT budgets_allocated_amount_check CHECK ((allocated_amount >= (0)::numeric)),
    CONSTRAINT budgets_recurrence_check CHECK ((recurrence = ANY (ARRAY['none'::text, 'monthly'::text]))),
    CONSTRAINT budgets_status_check CHECK ((status = ANY (ARRAY['active'::text, 'closed'::text])))
);


--
-- Name: calendar_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.calendar_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    notes text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid NOT NULL,
    visibility text DEFAULT 'busy'::text NOT NULL,
    CONSTRAINT calendar_events_visibility_check CHECK ((visibility = ANY (ARRAY['hidden'::text, 'busy'::text, 'details'::text])))
);


--
-- Name: device_push_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_push_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    token text NOT NULL,
    platform text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT device_push_tokens_platform_check CHECK ((platform = ANY (ARRAY['android'::text, 'ios'::text])))
);


--
-- Name: event_management; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_management (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    contact_name text,
    contact_phone text,
    contact_email text,
    notes text,
    created_by uuid NOT NULL,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    base_location text,
    workspace_id uuid NOT NULL
);


--
-- Name: finance_account_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_account_checks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    account_id uuid NOT NULL,
    checked_on date DEFAULT CURRENT_DATE NOT NULL,
    bank_balance numeric(12,2) NOT NULL,
    recorded_balance numeric(12,2) NOT NULL,
    difference numeric(12,2) NOT NULL,
    note text,
    adjustment_id uuid,
    checked_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT finance_account_checks_note_check CHECK (((note IS NULL) OR (char_length(note) <= 200)))
);


--
-- Name: finance_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'bank'::text NOT NULL,
    held_by uuid,
    upi_id text,
    archived_at timestamp with time zone,
    "position" double precision DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT finance_accounts_kind_check CHECK ((kind = ANY (ARRAY['bank'::text, 'cash'::text]))),
    CONSTRAINT finance_accounts_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40))),
    CONSTRAINT finance_accounts_upi_id_check CHECK (((upi_id IS NULL) OR (char_length(upi_id) <= 80)))
);


--
-- Name: finance_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_audit (
    id bigint NOT NULL,
    workspace_id uuid NOT NULL,
    table_name text NOT NULL,
    row_id uuid NOT NULL,
    action text NOT NULL,
    old_row jsonb,
    new_row jsonb,
    actor uuid DEFAULT auth.uid(),
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT finance_audit_action_check CHECK ((action = ANY (ARRAY['insert'::text, 'update'::text, 'delete'::text])))
);


--
-- Name: finance_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.finance_audit ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.finance_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: finance_projects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    start_date date,
    end_date date,
    budget numeric(12,2),
    archived_at timestamp with time zone,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT finance_projects_budget_check CHECK (((budget IS NULL) OR (budget >= (0)::numeric))),
    CONSTRAINT finance_projects_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 80)))
);


--
-- Name: finance_recurring; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_recurring (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    description text NOT NULL,
    amount numeric(12,2) NOT NULL,
    category text,
    member_id uuid,
    project_id uuid,
    frequency text NOT NULL,
    start_date date NOT NULL,
    end_date date,
    paused boolean DEFAULT false NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT finance_recurring_amount_check CHECK ((amount <> (0)::numeric)),
    CONSTRAINT finance_recurring_description_check CHECK (((char_length(btrim(description)) >= 1) AND (char_length(btrim(description)) <= 200))),
    CONSTRAINT finance_recurring_frequency_check CHECK ((frequency = ANY (ARRAY['weekly'::text, 'monthly'::text, 'yearly'::text])))
);


--
-- Name: finance_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    submitted_by uuid DEFAULT auth.uid() NOT NULL,
    member_id uuid,
    amount numeric(12,2) NOT NULL,
    description text NOT NULL,
    category text,
    show_id uuid,
    budget_id uuid,
    project_id uuid,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    date date DEFAULT CURRENT_DATE NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    account_id uuid,
    CONSTRAINT finance_requests_amount_check CHECK ((amount <> (0)::numeric)),
    CONSTRAINT finance_requests_category_check CHECK (((category IS NULL) OR ((char_length(category) >= 1) AND (char_length(category) <= 40)))),
    CONSTRAINT finance_requests_description_check CHECK (((char_length(description) >= 1) AND (char_length(description) <= 300))),
    CONSTRAINT finance_requests_one_holder CHECK ((NOT ((member_id IS NOT NULL) AND (account_id IS NOT NULL))))
);


--
-- Name: finance_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.finance_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    member_id uuid,
    amount numeric(12,2) NOT NULL,
    description text NOT NULL,
    show_id uuid,
    date date DEFAULT CURRENT_DATE NOT NULL,
    recorded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    category text,
    budget_id uuid,
    workspace_id uuid NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    project_id uuid,
    recurring_id uuid,
    account_id uuid,
    transfer_id uuid,
    split_run_id uuid,
    CONSTRAINT finance_transactions_category_check CHECK (((category IS NULL) OR ((char_length(category) >= 1) AND (char_length(category) <= 40)))),
    CONSTRAINT finance_transactions_one_holder CHECK ((NOT ((member_id IS NOT NULL) AND (account_id IS NOT NULL))))
);


--
-- Name: merch_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    date date DEFAULT CURRENT_DATE NOT NULL,
    supplier text,
    total_cost numeric(12,2) DEFAULT 0 NOT NULL,
    notes text,
    finance_transaction_id uuid,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT merch_batches_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 2000))),
    CONSTRAINT merch_batches_supplier_check CHECK (((supplier IS NULL) OR (char_length(supplier) <= 120))),
    CONSTRAINT merch_batches_total_cost_check CHECK ((total_cost >= (0)::numeric))
);


--
-- Name: merch_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    kind text,
    description text,
    image_url text,
    price numeric(12,2) DEFAULT 0 NOT NULL,
    archived_at timestamp with time zone,
    "position" double precision DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT merch_items_description_check CHECK (((description IS NULL) OR (char_length(description) <= 2000))),
    CONSTRAINT merch_items_image_url_check CHECK (((image_url IS NULL) OR (char_length(image_url) <= 1000))),
    CONSTRAINT merch_items_kind_check CHECK (((kind IS NULL) OR (char_length(kind) <= 40))),
    CONSTRAINT merch_items_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 80))),
    CONSTRAINT merch_items_price_check CHECK ((price >= (0)::numeric))
);


--
-- Name: merch_kit_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_kit_lines (
    kit_id uuid NOT NULL,
    workspace_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    taken integer NOT NULL,
    price numeric(12,2),
    returned integer,
    given integer DEFAULT 0 NOT NULL,
    lost integer DEFAULT 0 NOT NULL,
    CONSTRAINT merch_kit_lines_given_check CHECK ((given >= 0)),
    CONSTRAINT merch_kit_lines_lost_check CHECK ((lost >= 0)),
    CONSTRAINT merch_kit_lines_price_check CHECK (((price IS NULL) OR (price >= (0)::numeric))),
    CONSTRAINT merch_kit_lines_returned_check CHECK (((returned IS NULL) OR (returned >= 0))),
    CONSTRAINT merch_kit_lines_taken_check CHECK ((taken >= 0))
);


--
-- Name: merch_kits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_kits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    show_id uuid,
    lead_id uuid,
    helper_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    notes text,
    cash_in numeric(12,2),
    upi_in numeric(12,2),
    card_in numeric(12,2),
    close_notes text,
    closed_by uuid,
    closed_at timestamp with time zone,
    approved_by uuid,
    approved_at timestamp with time zone,
    finance_transaction_id uuid,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_amount numeric(12,2),
    CONSTRAINT merch_kits_approved_amount_check CHECK (((approved_amount IS NULL) OR (approved_amount >= (0)::numeric))),
    CONSTRAINT merch_kits_card_in_check CHECK (((card_in IS NULL) OR (card_in >= (0)::numeric))),
    CONSTRAINT merch_kits_cash_in_check CHECK (((cash_in IS NULL) OR (cash_in >= (0)::numeric))),
    CONSTRAINT merch_kits_close_notes_check CHECK (((close_notes IS NULL) OR (char_length(close_notes) <= 2000))),
    CONSTRAINT merch_kits_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 2000))),
    CONSTRAINT merch_kits_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text, 'approved'::text]))),
    CONSTRAINT merch_kits_upi_in_check CHECK (((upi_in IS NULL) OR (upi_in >= (0)::numeric)))
);


--
-- Name: merch_online_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_online_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    website_order_id text NOT NULL,
    sale_id uuid,
    status text DEFAULT 'paid'::text NOT NULL,
    customer_name text NOT NULL,
    email text,
    phone text,
    address text,
    city text,
    state text,
    pincode text,
    lines jsonb DEFAULT '[]'::jsonb NOT NULL,
    total numeric(12,2) NOT NULL,
    payment_ref text,
    paid_at timestamp with time zone DEFAULT now(),
    stock_short boolean DEFAULT false NOT NULL,
    tracking_number text,
    shipped_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    cancel_reason text,
    refund_in_finance boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'website'::text NOT NULL,
    payment text DEFAULT 'paid'::text NOT NULL,
    created_by uuid,
    CONSTRAINT merch_online_orders_address_check CHECK (((address IS NULL) OR (char_length(address) <= 1000))),
    CONSTRAINT merch_online_orders_cancel_reason_check CHECK (((cancel_reason IS NULL) OR (char_length(cancel_reason) <= 1000))),
    CONSTRAINT merch_online_orders_city_check CHECK (((city IS NULL) OR (char_length(city) <= 120))),
    CONSTRAINT merch_online_orders_customer_name_check CHECK ((char_length(customer_name) <= 200)),
    CONSTRAINT merch_online_orders_email_check CHECK (((email IS NULL) OR (char_length(email) <= 320))),
    CONSTRAINT merch_online_orders_payment_check CHECK ((payment = ANY (ARRAY['paid'::text, 'unpaid'::text, 'giveaway'::text]))),
    CONSTRAINT merch_online_orders_payment_ref_check CHECK (((payment_ref IS NULL) OR (char_length(payment_ref) <= 200))),
    CONSTRAINT merch_online_orders_phone_check CHECK (((phone IS NULL) OR (char_length(phone) <= 40))),
    CONSTRAINT merch_online_orders_pincode_check CHECK (((pincode IS NULL) OR (char_length(pincode) <= 20))),
    CONSTRAINT merch_online_orders_source_check CHECK ((source = ANY (ARRAY['website'::text, 'offline'::text]))),
    CONSTRAINT merch_online_orders_state_check CHECK (((state IS NULL) OR (char_length(state) <= 120))),
    CONSTRAINT merch_online_orders_status_check CHECK ((status = ANY (ARRAY['paid'::text, 'shipped'::text, 'cancelled'::text]))),
    CONSTRAINT merch_online_orders_total_check CHECK ((total >= (0)::numeric)),
    CONSTRAINT merch_online_orders_tracking_number_check CHECK (((tracking_number IS NULL) OR (char_length(tracking_number) <= 200))),
    CONSTRAINT merch_online_orders_website_order_id_check CHECK (((char_length(website_order_id) >= 1) AND (char_length(website_order_id) <= 100)))
);


--
-- Name: merch_payment_proofs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_payment_proofs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    sale_id uuid NOT NULL,
    file_path text NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: merch_sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    show_id uuid,
    date date DEFAULT CURRENT_DATE NOT NULL,
    mode text DEFAULT 'manual'::text NOT NULL,
    cash_amount numeric(12,2) DEFAULT 0 NOT NULL,
    upi_amount numeric(12,2) DEFAULT 0 NOT NULL,
    card_amount numeric(12,2) DEFAULT 0 NOT NULL,
    held_by uuid,
    account_id uuid,
    finance_transaction_id uuid,
    notes text,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    kit_id uuid,
    approved_amount numeric(12,2),
    online_amount numeric(12,2) DEFAULT 0 NOT NULL,
    CONSTRAINT merch_sales_approved_amount_check CHECK (((approved_amount IS NULL) OR (approved_amount >= (0)::numeric))),
    CONSTRAINT merch_sales_card_amount_check CHECK ((card_amount >= (0)::numeric)),
    CONSTRAINT merch_sales_cash_amount_check CHECK ((cash_amount >= (0)::numeric)),
    CONSTRAINT merch_sales_mode_check CHECK ((mode = ANY (ARRAY['count'::text, 'stall'::text, 'manual'::text, 'online'::text, 'order'::text]))),
    CONSTRAINT merch_sales_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 2000))),
    CONSTRAINT merch_sales_online_amount_check CHECK ((online_amount >= (0)::numeric)),
    CONSTRAINT merch_sales_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'unpaid'::text]))),
    CONSTRAINT merch_sales_upi_amount_check CHECK ((upi_amount >= (0)::numeric))
);


--
-- Name: merch_stock_moves; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_stock_moves (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    variant_id uuid NOT NULL,
    qty integer NOT NULL,
    reason text NOT NULL,
    unit_cost numeric(12,2),
    unit_price numeric(12,2),
    show_id uuid,
    batch_id uuid,
    sale_id uuid,
    note text,
    date date DEFAULT CURRENT_DATE NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kit_id uuid,
    order_id uuid,
    CONSTRAINT merch_stock_moves_check CHECK ((((reason = ANY (ARRAY['restock'::text, 'return'::text])) AND (qty > 0)) OR ((reason = ANY (ARRAY['sale'::text, 'giveaway'::text, 'damaged'::text])) AND (qty < 0)) OR (reason = 'count_fix'::text))),
    CONSTRAINT merch_stock_moves_note_check CHECK (((note IS NULL) OR (char_length(note) <= 500))),
    CONSTRAINT merch_stock_moves_qty_check CHECK ((qty <> 0)),
    CONSTRAINT merch_stock_moves_reason_check CHECK ((reason = ANY (ARRAY['restock'::text, 'sale'::text, 'giveaway'::text, 'damaged'::text, 'return'::text, 'count_fix'::text]))),
    CONSTRAINT merch_stock_moves_sale_needs_sale CHECK (((reason <> 'sale'::text) OR (sale_id IS NOT NULL))),
    CONSTRAINT merch_stock_moves_unit_cost_check CHECK (((unit_cost IS NULL) OR (unit_cost >= (0)::numeric))),
    CONSTRAINT merch_stock_moves_unit_price_check CHECK (((unit_price IS NULL) OR (unit_price >= (0)::numeric)))
);


--
-- Name: merch_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merch_variants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    item_id uuid NOT NULL,
    label text DEFAULT 'One size'::text NOT NULL,
    price numeric(12,2),
    low_stock_at integer,
    archived_at timestamp with time zone,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT merch_variants_label_check CHECK (((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 40))),
    CONSTRAINT merch_variants_low_stock_at_check CHECK (((low_stock_at IS NULL) OR (low_stock_at >= 0))),
    CONSTRAINT merch_variants_price_check CHECK (((price IS NULL) OR (price >= (0)::numeric)))
);


--
-- Name: note_checklist_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.note_checklist_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    note_id uuid NOT NULL,
    text text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    assigned_to uuid
);


--
-- Name: notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    content text,
    created_by uuid NOT NULL,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    assigned_to uuid,
    due_date date,
    completed_at timestamp with time zone,
    remind_days_before integer,
    pinned boolean DEFAULT false NOT NULL,
    archived_at timestamp with time zone,
    color text,
    recurrence text,
    labels text[],
    workspace_id uuid NOT NULL,
    visibility text DEFAULT 'private'::text NOT NULL,
    show_id uuid,
    song_id uuid,
    deleted_at timestamp with time zone,
    drawings jsonb,
    CONSTRAINT notes_visibility_check CHECK ((visibility = ANY (ARRAY['private'::text, 'shared'::text])))
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_id uuid NOT NULL,
    sender_id uuid,
    title text NOT NULL,
    body text,
    link text,
    type text DEFAULT 'custom'::text NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid,
    dedupe_key text
);


--
-- Name: pending_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pending_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    from_member uuid,
    to_member uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    description text NOT NULL,
    category text DEFAULT 'split'::text NOT NULL,
    show_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_at timestamp with time zone,
    paid_transaction_id uuid,
    workspace_id uuid NOT NULL,
    from_account uuid,
    paid_by uuid,
    paid_ref text,
    split_run_id uuid,
    CONSTRAINT pending_payments_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT pending_payments_payer_check CHECK (((from_member IS NULL) <> (from_account IS NULL)))
);


--
-- Name: plan_features; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_features (
    plan text NOT NULL,
    feature text NOT NULL,
    value jsonb DEFAULT 'true'::jsonb NOT NULL
);


--
-- Name: platform_admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_admins (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: platform_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_settings (
    id smallint DEFAULT 1 NOT NULL,
    core_features text[] DEFAULT ARRAY['shows'::text, 'setlists'::text, 'songs'::text, 'calendar'::text, 'tasks'::text] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    today jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT platform_settings_id_check CHECK ((id = 1))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    display_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    avatar_url text,
    CONSTRAINT profiles_avatar_url_check CHECK (((avatar_url IS NULL) OR ((char_length(avatar_url) <= 500) AND (avatar_url ~ '^https?://'::text))))
);


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recordings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recordings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    file_path text NOT NULL,
    duration_seconds integer NOT NULL,
    mime_type text NOT NULL,
    song_id uuid,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid NOT NULL
);


--
-- Name: setlist_songs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.setlist_songs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    setlist_id uuid NOT NULL,
    song_id uuid NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    section text,
    workspace_id uuid NOT NULL,
    needs_work boolean DEFAULT false NOT NULL
);


--
-- Name: setlists; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.setlists (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_by uuid,
    title text NOT NULL,
    show_date date,
    venue text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    show_id uuid,
    workspace_id uuid NOT NULL,
    show_type_id uuid
);


--
-- Name: show_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.show_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    show_id uuid NOT NULL,
    kind text DEFAULT 'quotation'::text NOT NULL,
    file_name text NOT NULL,
    file_path text NOT NULL,
    mime_type text NOT NULL,
    size_bytes integer NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT show_documents_kind_check CHECK ((kind = ANY (ARRAY['quotation'::text, 'invoice'::text, 'other'::text])))
);


--
-- Name: show_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.show_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT show_types_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 60)))
);


--
-- Name: shows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shows (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    show_date date,
    venue text,
    split_at timestamp with time zone,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    fee numeric(12,2),
    fee_received boolean DEFAULT false NOT NULL,
    payment_reference text,
    tds_applicable boolean DEFAULT false NOT NULL,
    tds_amount numeric(12,2),
    tds_filed boolean DEFAULT false NOT NULL,
    tds_certificate_received boolean DEFAULT false NOT NULL,
    notes text,
    booking_status text,
    poc_name text,
    poc_phone text,
    poc_email text,
    event_management_id uuid,
    format text,
    media_url text,
    tds_percentage numeric(5,2),
    workspace_id uuid NOT NULL,
    visibility text DEFAULT 'busy'::text NOT NULL,
    CONSTRAINT shows_booking_status_check CHECK (((booking_status IS NULL) OR (char_length(booking_status) <= 40))),
    CONSTRAINT shows_visibility_check CHECK ((visibility = ANY (ARRAY['hidden'::text, 'busy'::text, 'details'::text])))
);


--
-- Name: song_duplicate_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.song_duplicate_links (
    workspace_id uuid NOT NULL,
    song_a uuid NOT NULL,
    song_b uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT song_duplicate_links_check CHECK ((song_a < song_b))
);


--
-- Name: song_group_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.song_group_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    song_id uuid NOT NULL,
    group_id uuid NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    updated_by uuid DEFAULT auth.uid(),
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT song_group_notes_content_check CHECK ((char_length(content) <= 20000))
);


--
-- Name: song_not_duplicates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.song_not_duplicates (
    workspace_id uuid NOT NULL,
    song_a uuid NOT NULL,
    song_b uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT song_not_duplicates_check CHECK ((song_a < song_b))
);


--
-- Name: song_references; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.song_references (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    song_id uuid NOT NULL,
    source text NOT NULL,
    url text NOT NULL,
    external_id text,
    label text DEFAULT 'Original'::text NOT NULL,
    title text,
    artist text,
    thumbnail_url text,
    duration_ms integer,
    moments jsonb DEFAULT '[]'::jsonb NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT song_references_label_check CHECK (((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 40))),
    CONSTRAINT song_references_moments_check CHECK ((jsonb_typeof(moments) = 'array'::text)),
    CONSTRAINT song_references_source_check CHECK ((source = ANY (ARRAY['spotify'::text, 'youtube'::text, 'apple'::text, 'soundcloud'::text]))),
    CONSTRAINT song_references_url_check CHECK ((char_length(url) <= 600))
);


--
-- Name: songs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.songs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_by uuid,
    title text NOT NULL,
    artist text,
    song_key text,
    bpm smallint,
    time_signature text DEFAULT '4/4'::text,
    chord_chart text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    workspace_id uuid NOT NULL,
    cover_url text,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT songs_bpm_check CHECK (((bpm > 0) AND (bpm < 300)))
);


--
-- Name: split_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.split_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    band_pct numeric,
    total_net numeric(12,2) DEFAULT 0 NOT NULL,
    total_band_fund numeric(12,2),
    shows jsonb DEFAULT '[]'::jsonb NOT NULL,
    payments jsonb DEFAULT '[]'::jsonb NOT NULL,
    report jsonb,
    reconstructed boolean DEFAULT false NOT NULL,
    workspace_id uuid NOT NULL
);


--
-- Name: task_boards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_boards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    labels jsonb DEFAULT '[]'::jsonb NOT NULL,
    archived_at timestamp with time zone,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_general boolean DEFAULT false NOT NULL,
    CONSTRAINT task_boards_labels_check CHECK (((jsonb_typeof(labels) = 'array'::text) AND (jsonb_array_length(labels) <= 50))),
    CONSTRAINT task_boards_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 80)))
);


--
-- Name: task_buckets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_buckets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    board_id uuid NOT NULL,
    name text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_buckets_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 80)))
);


--
-- Name: task_fields; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_fields (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    type text NOT NULL,
    options jsonb DEFAULT '[]'::jsonb NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_fields_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40))),
    CONSTRAINT task_fields_options_check CHECK ((jsonb_typeof(options) = 'array'::text)),
    CONSTRAINT task_fields_type_check CHECK ((type = ANY (ARRAY['checkbox'::text, 'select'::text, 'text'::text, 'number'::text, 'date'::text, 'person'::text])))
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    board_id uuid NOT NULL,
    bucket_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    progress text DEFAULT 'not_started'::text NOT NULL,
    priority text DEFAULT 'medium'::text NOT NULL,
    start_date date,
    due_date date,
    completed_at timestamp with time zone,
    "position" double precision DEFAULT 0 NOT NULL,
    remind_days_before integer,
    recurrence text,
    assignee_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    label_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    checklist jsonb DEFAULT '[]'::jsonb NOT NULL,
    source_note_id uuid,
    created_by uuid NOT NULL,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    custom jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT tasks_assignee_ids_check CHECK ((cardinality(assignee_ids) <= 50)),
    CONSTRAINT tasks_checklist_check CHECK (((jsonb_typeof(checklist) = 'array'::text) AND (jsonb_array_length(checklist) <= 200))),
    CONSTRAINT tasks_label_ids_check CHECK ((cardinality(label_ids) <= 50)),
    CONSTRAINT tasks_priority_check CHECK ((priority = ANY (ARRAY['urgent'::text, 'important'::text, 'medium'::text, 'low'::text]))),
    CONSTRAINT tasks_progress_check CHECK ((progress = ANY (ARRAY['not_started'::text, 'in_progress'::text, 'completed'::text]))),
    CONSTRAINT tasks_recurrence_check CHECK (((recurrence IS NULL) OR (recurrence = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text])))),
    CONSTRAINT tasks_remind_days_before_check CHECK (((remind_days_before IS NULL) OR (remind_days_before >= 0))),
    CONSTRAINT tasks_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 300)))
);


--
-- Name: unavailability; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.unavailability (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    member_id uuid NOT NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    workspace_id uuid NOT NULL,
    visibility text DEFAULT 'busy'::text NOT NULL,
    CONSTRAINT unavailability_visibility_check CHECK ((visibility = ANY (ARRAY['hidden'::text, 'busy'::text, 'details'::text])))
);


--
-- Name: workspace_group_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_group_members (
    group_id uuid NOT NULL,
    user_id uuid NOT NULL,
    workspace_id uuid NOT NULL
);


--
-- Name: workspace_groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    name text NOT NULL,
    color text DEFAULT '#1F5A43'::text NOT NULL,
    sees text DEFAULT 'notes'::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_groups_color_check CHECK ((color ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT workspace_groups_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40))),
    CONSTRAINT workspace_groups_sees_check CHECK ((sees = ANY (ARRAY['chart'::text, 'notes'::text])))
);


--
-- Name: workspace_invite_uses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_invite_uses (
    invite_id uuid NOT NULL,
    user_id uuid NOT NULL,
    used_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: workspace_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    workspace_id uuid NOT NULL,
    token text DEFAULT replace(((gen_random_uuid())::text || (gen_random_uuid())::text), '-'::text, ''::text) NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    permissions jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid DEFAULT auth.uid() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    max_uses integer,
    use_count integer DEFAULT 0 NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT workspace_invites_max_uses_check CHECK (((max_uses IS NULL) OR (max_uses > 0))),
    CONSTRAINT workspace_invites_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text, 'guest'::text])))
);


--
-- Name: workspace_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspace_members (
    workspace_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    permissions jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    invited_by uuid,
    CONSTRAINT workspace_members_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'member'::text, 'guest'::text])))
);


--
-- Name: workspaces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.workspaces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    type text DEFAULT 'band'::text NOT NULL,
    owner_id uuid NOT NULL,
    plan text DEFAULT 'free'::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    trial_ends_at timestamp with time zone,
    past_due_since timestamp with time zone,
    read_only_until timestamp with time zone,
    blocked_at timestamp with time zone,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    color text DEFAULT 'forest'::text NOT NULL,
    kind text,
    description text,
    avatar_url text,
    CONSTRAINT workspaces_avatar_url_check CHECK (((avatar_url IS NULL) OR ((char_length(avatar_url) <= 500) AND (avatar_url ~ '^https?://'::text)))),
    CONSTRAINT workspaces_color_check CHECK ((color = ANY (ARRAY['forest'::text, 'plum'::text, 'ink'::text, 'ocean'::text, 'amber'::text, 'rose'::text]))),
    CONSTRAINT workspaces_description_check CHECK (((description IS NULL) OR (char_length(description) <= 300))),
    CONSTRAINT workspaces_kind_check CHECK (((kind IS NULL) OR (char_length(kind) <= 30))),
    CONSTRAINT workspaces_plan_check CHECK (((char_length(plan) >= 1) AND (char_length(plan) <= 30))),
    CONSTRAINT workspaces_status_check CHECK ((status = ANY (ARRAY['active'::text, 'read_only'::text, 'blocked'::text]))),
    CONSTRAINT workspaces_type_check CHECK ((type = ANY (ARRAY['band'::text, 'personal'::text])))
);


--
-- Name: access_grants access_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_grants
    ADD CONSTRAINT access_grants_pkey PRIMARY KEY (id);


--
-- Name: access_grants access_grants_workspace_id_user_id_section_item_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_grants
    ADD CONSTRAINT access_grants_workspace_id_user_id_section_item_id_key UNIQUE (workspace_id, user_id, section, item_id);


--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);


--
-- Name: budget_adjustments budget_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_adjustments
    ADD CONSTRAINT budget_adjustments_pkey PRIMARY KEY (id);


--
-- Name: budgets budgets_id_ws_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_id_ws_key UNIQUE (id, workspace_id);


--
-- Name: budgets budgets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_pkey PRIMARY KEY (id);


--
-- Name: calendar_events calendar_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_events
    ADD CONSTRAINT calendar_events_pkey PRIMARY KEY (id);


--
-- Name: device_push_tokens device_push_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_push_tokens
    ADD CONSTRAINT device_push_tokens_pkey PRIMARY KEY (id);


--
-- Name: device_push_tokens device_push_tokens_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_push_tokens
    ADD CONSTRAINT device_push_tokens_token_key UNIQUE (token);


--
-- Name: event_management event_management_id_ws_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_management
    ADD CONSTRAINT event_management_id_ws_key UNIQUE (id, workspace_id);


--
-- Name: event_management event_management_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_management
    ADD CONSTRAINT event_management_pkey PRIMARY KEY (id);


--
-- Name: finance_account_checks finance_account_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_account_checks
    ADD CONSTRAINT finance_account_checks_pkey PRIMARY KEY (id);


--
-- Name: finance_accounts finance_accounts_id_workspace_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_accounts
    ADD CONSTRAINT finance_accounts_id_workspace_id_key UNIQUE (id, workspace_id);


--
-- Name: finance_accounts finance_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_accounts
    ADD CONSTRAINT finance_accounts_pkey PRIMARY KEY (id);


--
-- Name: finance_audit finance_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_audit
    ADD CONSTRAINT finance_audit_pkey PRIMARY KEY (id);


--
-- Name: finance_projects finance_projects_id_ws_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_projects
    ADD CONSTRAINT finance_projects_id_ws_key UNIQUE (id, workspace_id);


--
-- Name: finance_projects finance_projects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_projects
    ADD CONSTRAINT finance_projects_pkey PRIMARY KEY (id);


--
-- Name: finance_recurring finance_recurring_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_recurring
    ADD CONSTRAINT finance_recurring_pkey PRIMARY KEY (id);


--
-- Name: finance_requests finance_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_requests
    ADD CONSTRAINT finance_requests_pkey PRIMARY KEY (id);


--
-- Name: shows finance_shows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shows
    ADD CONSTRAINT finance_shows_pkey PRIMARY KEY (id);


--
-- Name: finance_transactions finance_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_pkey PRIMARY KEY (id);


--
-- Name: finance_transactions finance_transactions_recurring_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_recurring_date_key UNIQUE (recurring_id, date);


--
-- Name: merch_batches merch_batches_id_workspace_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_batches
    ADD CONSTRAINT merch_batches_id_workspace_id_key UNIQUE (id, workspace_id);


--
-- Name: merch_batches merch_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_batches
    ADD CONSTRAINT merch_batches_pkey PRIMARY KEY (id);


--
-- Name: merch_items merch_items_id_workspace_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_items
    ADD CONSTRAINT merch_items_id_workspace_id_key UNIQUE (id, workspace_id);


--
-- Name: merch_items merch_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_items
    ADD CONSTRAINT merch_items_pkey PRIMARY KEY (id);


--
-- Name: merch_kit_lines merch_kit_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kit_lines
    ADD CONSTRAINT merch_kit_lines_pkey PRIMARY KEY (kit_id, variant_id);


--
-- Name: merch_kits merch_kits_id_workspace_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_id_workspace_id_key UNIQUE (id, workspace_id);


--
-- Name: merch_kits merch_kits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_pkey PRIMARY KEY (id);


--
-- Name: merch_kits merch_kits_show_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_show_id_key UNIQUE (show_id);


--
-- Name: merch_online_orders merch_online_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_online_orders
    ADD CONSTRAINT merch_online_orders_pkey PRIMARY KEY (id);


--
-- Name: merch_online_orders merch_online_orders_workspace_id_website_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_online_orders
    ADD CONSTRAINT merch_online_orders_workspace_id_website_order_id_key UNIQUE (workspace_id, website_order_id);


--
-- Name: merch_payment_proofs merch_payment_proofs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_payment_proofs
    ADD CONSTRAINT merch_payment_proofs_pkey PRIMARY KEY (id);


--
-- Name: merch_sales merch_sales_id_workspace_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_id_workspace_id_key UNIQUE (id, workspace_id);


--
-- Name: merch_sales merch_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_pkey PRIMARY KEY (id);


--
-- Name: merch_stock_moves merch_stock_moves_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_pkey PRIMARY KEY (id);


--
-- Name: merch_variants merch_variants_id_workspace_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_variants
    ADD CONSTRAINT merch_variants_id_workspace_id_key UNIQUE (id, workspace_id);


--
-- Name: merch_variants merch_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_variants
    ADD CONSTRAINT merch_variants_pkey PRIMARY KEY (id);


--
-- Name: note_checklist_items note_checklist_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.note_checklist_items
    ADD CONSTRAINT note_checklist_items_pkey PRIMARY KEY (id);


--
-- Name: notes notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: pending_payments pending_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_pkey PRIMARY KEY (id);


--
-- Name: plan_features plan_features_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_features
    ADD CONSTRAINT plan_features_pkey PRIMARY KEY (plan, feature);


--
-- Name: platform_admins platform_admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id);


--
-- Name: platform_settings platform_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_settings
    ADD CONSTRAINT platform_settings_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: push_subscriptions push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: recordings recordings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings
    ADD CONSTRAINT recordings_pkey PRIMARY KEY (id);


--
-- Name: setlist_songs setlist_songs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlist_songs
    ADD CONSTRAINT setlist_songs_pkey PRIMARY KEY (id);


--
-- Name: setlist_songs setlist_songs_setlist_id_song_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlist_songs
    ADD CONSTRAINT setlist_songs_setlist_id_song_id_key UNIQUE (setlist_id, song_id);


--
-- Name: setlists setlists_id_ws_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_id_ws_key UNIQUE (id, workspace_id);


--
-- Name: setlists setlists_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_pkey PRIMARY KEY (id);


--
-- Name: show_documents show_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.show_documents
    ADD CONSTRAINT show_documents_pkey PRIMARY KEY (id);


--
-- Name: show_types show_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.show_types
    ADD CONSTRAINT show_types_pkey PRIMARY KEY (id);


--
-- Name: shows shows_id_ws_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shows
    ADD CONSTRAINT shows_id_ws_key UNIQUE (id, workspace_id);


--
-- Name: song_duplicate_links song_duplicate_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_duplicate_links
    ADD CONSTRAINT song_duplicate_links_pkey PRIMARY KEY (song_a, song_b);


--
-- Name: song_group_notes song_group_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_group_notes
    ADD CONSTRAINT song_group_notes_pkey PRIMARY KEY (id);


--
-- Name: song_group_notes song_group_notes_song_id_group_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_group_notes
    ADD CONSTRAINT song_group_notes_song_id_group_id_key UNIQUE (song_id, group_id);


--
-- Name: song_not_duplicates song_not_duplicates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_not_duplicates
    ADD CONSTRAINT song_not_duplicates_pkey PRIMARY KEY (song_a, song_b);


--
-- Name: song_references song_references_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_references
    ADD CONSTRAINT song_references_pkey PRIMARY KEY (id);


--
-- Name: songs songs_id_ws_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.songs
    ADD CONSTRAINT songs_id_ws_key UNIQUE (id, workspace_id);


--
-- Name: songs songs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.songs
    ADD CONSTRAINT songs_pkey PRIMARY KEY (id);


--
-- Name: split_runs split_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.split_runs
    ADD CONSTRAINT split_runs_pkey PRIMARY KEY (id);


--
-- Name: task_boards task_boards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_boards
    ADD CONSTRAINT task_boards_pkey PRIMARY KEY (id);


--
-- Name: task_buckets task_buckets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_buckets
    ADD CONSTRAINT task_buckets_pkey PRIMARY KEY (id);


--
-- Name: task_fields task_fields_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_fields
    ADD CONSTRAINT task_fields_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_source_note_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_source_note_id_key UNIQUE (source_note_id);


--
-- Name: unavailability unavailability_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unavailability
    ADD CONSTRAINT unavailability_pkey PRIMARY KEY (id);


--
-- Name: workspace_group_members workspace_group_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_group_members
    ADD CONSTRAINT workspace_group_members_pkey PRIMARY KEY (group_id, user_id);


--
-- Name: workspace_groups workspace_groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_groups
    ADD CONSTRAINT workspace_groups_pkey PRIMARY KEY (id);


--
-- Name: workspace_invite_uses workspace_invite_uses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invite_uses
    ADD CONSTRAINT workspace_invite_uses_pkey PRIMARY KEY (invite_id, user_id);


--
-- Name: workspace_invites workspace_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invites
    ADD CONSTRAINT workspace_invites_pkey PRIMARY KEY (id);


--
-- Name: workspace_invites workspace_invites_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invites
    ADD CONSTRAINT workspace_invites_token_key UNIQUE (token);


--
-- Name: workspace_members workspace_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_members
    ADD CONSTRAINT workspace_members_pkey PRIMARY KEY (workspace_id, user_id);


--
-- Name: workspaces workspaces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspaces
    ADD CONSTRAINT workspaces_pkey PRIMARY KEY (id);


--
-- Name: access_grants_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX access_grants_item ON public.access_grants USING btree (workspace_id, section, item_id);


--
-- Name: budget_adjustments_budget_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX budget_adjustments_budget_idx ON public.budget_adjustments USING btree (budget_id);


--
-- Name: budgets_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX budgets_workspace_id_idx ON public.budgets USING btree (workspace_id);


--
-- Name: calendar_events_dates_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX calendar_events_dates_idx ON public.calendar_events USING btree (start_date, end_date);


--
-- Name: calendar_events_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX calendar_events_workspace_id_idx ON public.calendar_events USING btree (workspace_id);


--
-- Name: device_push_tokens_profile_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX device_push_tokens_profile_idx ON public.device_push_tokens USING btree (profile_id);


--
-- Name: event_management_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_management_workspace_id_idx ON public.event_management USING btree (workspace_id);


--
-- Name: finance_account_checks_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_account_checks_idx ON public.finance_account_checks USING btree (account_id, created_at DESC);


--
-- Name: finance_accounts_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX finance_accounts_name_idx ON public.finance_accounts USING btree (workspace_id, lower(btrim(name))) WHERE (archived_at IS NULL);


--
-- Name: finance_accounts_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_accounts_ws_idx ON public.finance_accounts USING btree (workspace_id);


--
-- Name: finance_audit_row_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_audit_row_idx ON public.finance_audit USING btree (row_id);


--
-- Name: finance_audit_ws_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_audit_ws_at_idx ON public.finance_audit USING btree (workspace_id, at DESC);


--
-- Name: finance_projects_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_projects_ws_idx ON public.finance_projects USING btree (workspace_id);


--
-- Name: finance_recurring_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_recurring_ws_idx ON public.finance_recurring USING btree (workspace_id);


--
-- Name: finance_requests_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_requests_show_idx ON public.finance_requests USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: finance_requests_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_requests_ws_idx ON public.finance_requests USING btree (workspace_id);


--
-- Name: finance_transactions_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_account_idx ON public.finance_transactions USING btree (account_id) WHERE (account_id IS NOT NULL);


--
-- Name: finance_transactions_budget_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_budget_id_idx ON public.finance_transactions USING btree (budget_id);


--
-- Name: finance_transactions_project_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_project_idx ON public.finance_transactions USING btree (project_id) WHERE (project_id IS NOT NULL);


--
-- Name: finance_transactions_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_show_idx ON public.finance_transactions USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: finance_transactions_split_run_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_split_run_idx ON public.finance_transactions USING btree (split_run_id) WHERE (split_run_id IS NOT NULL);


--
-- Name: finance_transactions_tags_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_tags_idx ON public.finance_transactions USING gin (tags);


--
-- Name: finance_transactions_transfer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_transfer_idx ON public.finance_transactions USING btree (transfer_id) WHERE (transfer_id IS NOT NULL);


--
-- Name: finance_transactions_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_workspace_id_idx ON public.finance_transactions USING btree (workspace_id);


--
-- Name: finance_transactions_ws_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_ws_created_idx ON public.finance_transactions USING btree (workspace_id, created_at DESC, id DESC);


--
-- Name: finance_transactions_ws_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX finance_transactions_ws_date_idx ON public.finance_transactions USING btree (workspace_id, date DESC, created_at DESC, id DESC);


--
-- Name: merch_batches_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_batches_ws_idx ON public.merch_batches USING btree (workspace_id, date DESC);


--
-- Name: merch_items_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX merch_items_name_idx ON public.merch_items USING btree (workspace_id, lower(btrim(name))) WHERE (archived_at IS NULL);


--
-- Name: merch_items_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_items_ws_idx ON public.merch_items USING btree (workspace_id);


--
-- Name: merch_kit_lines_variant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_kit_lines_variant_idx ON public.merch_kit_lines USING btree (variant_id);


--
-- Name: merch_kit_lines_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_kit_lines_ws_idx ON public.merch_kit_lines USING btree (workspace_id);


--
-- Name: merch_kits_lead_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_kits_lead_idx ON public.merch_kits USING btree (lead_id);


--
-- Name: merch_kits_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_kits_ws_idx ON public.merch_kits USING btree (workspace_id, status);


--
-- Name: merch_online_orders_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_online_orders_ws_idx ON public.merch_online_orders USING btree (workspace_id, paid_at DESC);


--
-- Name: merch_payment_proofs_sale_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_payment_proofs_sale_idx ON public.merch_payment_proofs USING btree (sale_id);


--
-- Name: merch_payment_proofs_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_payment_proofs_ws_idx ON public.merch_payment_proofs USING btree (workspace_id);


--
-- Name: merch_sales_kit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_sales_kit_idx ON public.merch_sales USING btree (kit_id) WHERE (kit_id IS NOT NULL);


--
-- Name: merch_sales_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_sales_pending_idx ON public.merch_sales USING btree (workspace_id) WHERE (status = 'pending'::text);


--
-- Name: merch_sales_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_sales_show_idx ON public.merch_sales USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: merch_sales_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_sales_ws_idx ON public.merch_sales USING btree (workspace_id, date DESC);


--
-- Name: merch_stock_moves_batch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_batch_idx ON public.merch_stock_moves USING btree (batch_id) WHERE (batch_id IS NOT NULL);


--
-- Name: merch_stock_moves_kit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_kit_idx ON public.merch_stock_moves USING btree (kit_id) WHERE (kit_id IS NOT NULL);


--
-- Name: merch_stock_moves_order_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_order_idx ON public.merch_stock_moves USING btree (order_id) WHERE (order_id IS NOT NULL);


--
-- Name: merch_stock_moves_sale_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_sale_idx ON public.merch_stock_moves USING btree (sale_id) WHERE (sale_id IS NOT NULL);


--
-- Name: merch_stock_moves_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_show_idx ON public.merch_stock_moves USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: merch_stock_moves_variant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_variant_idx ON public.merch_stock_moves USING btree (variant_id);


--
-- Name: merch_stock_moves_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_stock_moves_ws_idx ON public.merch_stock_moves USING btree (workspace_id, date DESC);


--
-- Name: merch_variants_label_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX merch_variants_label_idx ON public.merch_variants USING btree (item_id, lower(btrim(label))) WHERE (archived_at IS NULL);


--
-- Name: merch_variants_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merch_variants_ws_idx ON public.merch_variants USING btree (workspace_id);


--
-- Name: note_checklist_items_note_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX note_checklist_items_note_idx ON public.note_checklist_items USING btree (note_id, "position");


--
-- Name: notes_due_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notes_due_date_idx ON public.notes USING btree (due_date) WHERE ((due_date IS NOT NULL) AND (completed_at IS NULL));


--
-- Name: notes_labels_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notes_labels_idx ON public.notes USING gin (labels);


--
-- Name: notes_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notes_show_idx ON public.notes USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: notes_song_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notes_song_idx ON public.notes USING btree (song_id) WHERE (song_id IS NOT NULL);


--
-- Name: notes_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notes_workspace_id_idx ON public.notes USING btree (workspace_id);


--
-- Name: notes_ws_deleted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notes_ws_deleted_idx ON public.notes USING btree (workspace_id, deleted_at);


--
-- Name: notifications_dedupe_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX notifications_dedupe_key ON public.notifications USING btree (dedupe_key);


--
-- Name: notifications_recipient_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_recipient_idx ON public.notifications USING btree (recipient_id, created_at DESC);


--
-- Name: notifications_unread_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_unread_idx ON public.notifications USING btree (recipient_id) WHERE (read_at IS NULL);


--
-- Name: notifications_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_workspace_id_idx ON public.notifications USING btree (workspace_id);


--
-- Name: pending_payments_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pending_payments_show_idx ON public.pending_payments USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: pending_payments_split_run_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pending_payments_split_run_idx ON public.pending_payments USING btree (split_run_id) WHERE (split_run_id IS NOT NULL);


--
-- Name: pending_payments_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pending_payments_workspace_id_idx ON public.pending_payments USING btree (workspace_id);


--
-- Name: push_subscriptions_profile_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX push_subscriptions_profile_idx ON public.push_subscriptions USING btree (profile_id);


--
-- Name: recordings_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recordings_created_at_idx ON public.recordings USING btree (created_at DESC);


--
-- Name: recordings_song_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recordings_song_id_idx ON public.recordings USING btree (song_id) WHERE (song_id IS NOT NULL);


--
-- Name: recordings_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recordings_workspace_id_idx ON public.recordings USING btree (workspace_id);


--
-- Name: setlist_songs_setlist_id_position_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX setlist_songs_setlist_id_position_idx ON public.setlist_songs USING btree (setlist_id, "position");


--
-- Name: setlist_songs_song_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX setlist_songs_song_idx ON public.setlist_songs USING btree (song_id);


--
-- Name: setlist_songs_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX setlist_songs_ws_idx ON public.setlist_songs USING btree (workspace_id);


--
-- Name: setlists_one_per_show; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX setlists_one_per_show ON public.setlists USING btree (show_id) WHERE (show_id IS NOT NULL);


--
-- Name: setlists_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX setlists_workspace_id_idx ON public.setlists USING btree (workspace_id);


--
-- Name: show_documents_show_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX show_documents_show_idx ON public.show_documents USING btree (show_id);


--
-- Name: show_documents_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX show_documents_ws_idx ON public.show_documents USING btree (workspace_id);


--
-- Name: show_types_ws_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX show_types_ws_name_idx ON public.show_types USING btree (workspace_id, lower(name));


--
-- Name: shows_event_management_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX shows_event_management_idx ON public.shows USING btree (event_management_id) WHERE (event_management_id IS NOT NULL);


--
-- Name: shows_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX shows_workspace_id_idx ON public.shows USING btree (workspace_id);


--
-- Name: song_duplicate_links_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX song_duplicate_links_ws_idx ON public.song_duplicate_links USING btree (workspace_id);


--
-- Name: song_group_notes_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX song_group_notes_ws_idx ON public.song_group_notes USING btree (workspace_id);


--
-- Name: song_not_duplicates_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX song_not_duplicates_ws_idx ON public.song_not_duplicates USING btree (workspace_id);


--
-- Name: song_references_song_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX song_references_song_idx ON public.song_references USING btree (song_id, "position");


--
-- Name: song_references_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX song_references_ws_idx ON public.song_references USING btree (workspace_id);


--
-- Name: songs_tags_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX songs_tags_idx ON public.songs USING gin (tags);


--
-- Name: songs_title_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX songs_title_idx ON public.songs USING btree (title);


--
-- Name: songs_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX songs_workspace_id_idx ON public.songs USING btree (workspace_id);


--
-- Name: split_runs_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX split_runs_workspace_id_idx ON public.split_runs USING btree (workspace_id);


--
-- Name: task_boards_one_general; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX task_boards_one_general ON public.task_boards USING btree (workspace_id) WHERE is_general;


--
-- Name: task_boards_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_boards_ws_idx ON public.task_boards USING btree (workspace_id);


--
-- Name: task_buckets_board_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_buckets_board_idx ON public.task_buckets USING btree (board_id, "position");


--
-- Name: task_buckets_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_buckets_ws_idx ON public.task_buckets USING btree (workspace_id);


--
-- Name: task_fields_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX task_fields_ws_idx ON public.task_fields USING btree (workspace_id);


--
-- Name: tasks_assignees_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_assignees_idx ON public.tasks USING gin (assignee_ids);


--
-- Name: tasks_board_bucket_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_board_bucket_idx ON public.tasks USING btree (board_id, bucket_id, "position");


--
-- Name: tasks_bucket_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_bucket_idx ON public.tasks USING btree (bucket_id);


--
-- Name: tasks_ws_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tasks_ws_due_idx ON public.tasks USING btree (workspace_id, due_date);


--
-- Name: unavailability_dates_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unavailability_dates_idx ON public.unavailability USING btree (start_date, end_date);


--
-- Name: unavailability_member_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unavailability_member_idx ON public.unavailability USING btree (member_id);


--
-- Name: unavailability_workspace_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX unavailability_workspace_id_idx ON public.unavailability USING btree (workspace_id);


--
-- Name: workspace_group_members_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workspace_group_members_user_idx ON public.workspace_group_members USING btree (user_id);


--
-- Name: workspace_group_members_ws_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workspace_group_members_ws_idx ON public.workspace_group_members USING btree (workspace_id);


--
-- Name: workspace_groups_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX workspace_groups_name_idx ON public.workspace_groups USING btree (workspace_id, lower(btrim(name)));


--
-- Name: workspace_invite_uses_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workspace_invite_uses_user_idx ON public.workspace_invite_uses USING btree (user_id);


--
-- Name: workspace_invites_workspace_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workspace_invites_workspace_idx ON public.workspace_invites USING btree (workspace_id);


--
-- Name: workspace_members_one_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX workspace_members_one_owner ON public.workspace_members USING btree (workspace_id) WHERE (role = 'owner'::text);


--
-- Name: workspace_members_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX workspace_members_user_idx ON public.workspace_members USING btree (user_id);


--
-- Name: finance_accounts finance_accounts_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER finance_accounts_audit AFTER INSERT OR DELETE OR UPDATE ON public.finance_accounts FOR EACH ROW EXECUTE FUNCTION public.finance_audit_row();


--
-- Name: finance_accounts finance_accounts_limit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER finance_accounts_limit BEFORE INSERT OR UPDATE OF archived_at ON public.finance_accounts FOR EACH ROW EXECUTE FUNCTION public.finance_accounts_limit();


--
-- Name: finance_transactions finance_transactions_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER finance_transactions_audit AFTER INSERT OR DELETE OR UPDATE ON public.finance_transactions FOR EACH ROW EXECUTE FUNCTION public.finance_audit_row();


--
-- Name: finance_transactions finance_transactions_check_account; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER finance_transactions_check_account BEFORE INSERT OR UPDATE OF account_id ON public.finance_transactions FOR EACH ROW EXECUTE FUNCTION public.finance_transactions_check_account();


--
-- Name: workspaces keep_workspace_features; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER keep_workspace_features BEFORE UPDATE OF settings ON public.workspaces FOR EACH ROW EXECUTE FUNCTION public.keep_workspace_features();


--
-- Name: notes notes_guard_visibility; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER notes_guard_visibility BEFORE UPDATE OF visibility ON public.notes FOR EACH ROW EXECUTE FUNCTION public.notes_guard_visibility();


--
-- Name: notes notes_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER notes_set_updated_at BEFORE UPDATE ON public.notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: pending_payments pending_payments_audit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pending_payments_audit AFTER INSERT OR DELETE OR UPDATE ON public.pending_payments FOR EACH ROW EXECUTE FUNCTION public.finance_audit_row();


--
-- Name: profiles profiles_create_personal_workspace; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_create_personal_workspace AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.create_personal_workspace();


--
-- Name: event_management set_event_management_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_event_management_updated_at BEFORE UPDATE ON public.event_management FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: setlist_songs setlist_songs_ws; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER setlist_songs_ws BEFORE INSERT OR UPDATE OF setlist_id ON public.setlist_songs FOR EACH ROW EXECUTE FUNCTION public.task_set_workspace_from_parent('setlists', 'setlist_id');


--
-- Name: setlists setlists_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER setlists_updated_at BEFORE UPDATE ON public.setlists FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: shows shows_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER shows_set_updated_at BEFORE UPDATE ON public.shows FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: songs songs_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER songs_updated_at BEFORE UPDATE ON public.songs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: task_buckets task_buckets_ws; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER task_buckets_ws BEFORE INSERT OR UPDATE OF board_id ON public.task_buckets FOR EACH ROW EXECUTE FUNCTION public.task_set_workspace_from_parent('task_boards', 'board_id');


--
-- Name: tasks tasks_1_ws; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_1_ws BEFORE INSERT OR UPDATE OF board_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_set_workspace_from_parent('task_boards', 'board_id');


--
-- Name: tasks tasks_2_check_bucket; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_2_check_bucket BEFORE INSERT OR UPDATE OF board_id, bucket_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_check_bucket();


--
-- Name: tasks tasks_3_check_assignees; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_3_check_assignees BEFORE INSERT OR UPDATE OF assignee_ids, workspace_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_check_assignees();


--
-- Name: tasks tasks_4_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tasks_4_touch BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_touch_updated_at();


--
-- Name: workspace_members workspace_members_drop_groups; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER workspace_members_drop_groups AFTER DELETE ON public.workspace_members FOR EACH ROW EXECUTE FUNCTION public.drop_group_memberships();


--
-- Name: access_grants access_grants_workspace_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_grants
    ADD CONSTRAINT access_grants_workspace_id_user_id_fkey FOREIGN KEY (workspace_id, user_id) REFERENCES public.workspace_members(workspace_id, user_id) ON DELETE CASCADE;


--
-- Name: announcements announcements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: budget_adjustments budget_adjustments_budget_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_adjustments
    ADD CONSTRAINT budget_adjustments_budget_id_fkey FOREIGN KEY (budget_id) REFERENCES public.budgets(id) ON DELETE CASCADE;


--
-- Name: budgets budgets_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: calendar_events calendar_events_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_events
    ADD CONSTRAINT calendar_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: calendar_events calendar_events_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.calendar_events
    ADD CONSTRAINT calendar_events_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: device_push_tokens device_push_tokens_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_push_tokens
    ADD CONSTRAINT device_push_tokens_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: event_management event_management_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_management
    ADD CONSTRAINT event_management_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: event_management event_management_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_management
    ADD CONSTRAINT event_management_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);


--
-- Name: event_management event_management_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_management
    ADD CONSTRAINT event_management_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: finance_account_checks finance_account_checks_account_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_account_checks
    ADD CONSTRAINT finance_account_checks_account_id_workspace_id_fkey FOREIGN KEY (account_id, workspace_id) REFERENCES public.finance_accounts(id, workspace_id) ON DELETE CASCADE;


--
-- Name: finance_account_checks finance_account_checks_adjustment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_account_checks
    ADD CONSTRAINT finance_account_checks_adjustment_id_fkey FOREIGN KEY (adjustment_id) REFERENCES public.finance_transactions(id) ON DELETE SET NULL;


--
-- Name: finance_account_checks finance_account_checks_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_account_checks
    ADD CONSTRAINT finance_account_checks_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: finance_accounts finance_accounts_held_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_accounts
    ADD CONSTRAINT finance_accounts_held_by_fkey FOREIGN KEY (held_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: finance_accounts finance_accounts_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_accounts
    ADD CONSTRAINT finance_accounts_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: finance_projects finance_projects_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_projects
    ADD CONSTRAINT finance_projects_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: finance_recurring finance_recurring_project_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_recurring
    ADD CONSTRAINT finance_recurring_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.finance_projects(id) ON DELETE SET NULL;


--
-- Name: finance_recurring finance_recurring_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_recurring
    ADD CONSTRAINT finance_recurring_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: finance_requests finance_requests_account_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_requests
    ADD CONSTRAINT finance_requests_account_fkey FOREIGN KEY (account_id, workspace_id) REFERENCES public.finance_accounts(id, workspace_id) ON DELETE CASCADE;


--
-- Name: finance_requests finance_requests_budget_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_requests
    ADD CONSTRAINT finance_requests_budget_id_ws_fkey FOREIGN KEY (budget_id, workspace_id) REFERENCES public.budgets(id, workspace_id) ON DELETE SET NULL (budget_id);


--
-- Name: finance_requests finance_requests_project_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_requests
    ADD CONSTRAINT finance_requests_project_id_ws_fkey FOREIGN KEY (project_id, workspace_id) REFERENCES public.finance_projects(id, workspace_id) ON DELETE SET NULL (project_id);


--
-- Name: finance_requests finance_requests_show_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_requests
    ADD CONSTRAINT finance_requests_show_id_ws_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE CASCADE;


--
-- Name: finance_requests finance_requests_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_requests
    ADD CONSTRAINT finance_requests_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: shows finance_shows_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shows
    ADD CONSTRAINT finance_shows_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);


--
-- Name: finance_transactions finance_transactions_account_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_account_fkey FOREIGN KEY (account_id, workspace_id) REFERENCES public.finance_accounts(id, workspace_id);


--
-- Name: finance_transactions finance_transactions_budget_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_budget_id_ws_fkey FOREIGN KEY (budget_id, workspace_id) REFERENCES public.budgets(id, workspace_id) ON DELETE SET NULL (budget_id);


--
-- Name: finance_transactions finance_transactions_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_member_id_fkey FOREIGN KEY (member_id) REFERENCES auth.users(id);


--
-- Name: finance_transactions finance_transactions_project_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_project_id_ws_fkey FOREIGN KEY (project_id, workspace_id) REFERENCES public.finance_projects(id, workspace_id) ON DELETE SET NULL (project_id);


--
-- Name: finance_transactions finance_transactions_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES auth.users(id);


--
-- Name: finance_transactions finance_transactions_recurring_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_recurring_id_fkey FOREIGN KEY (recurring_id) REFERENCES public.finance_recurring(id) ON DELETE SET NULL;


--
-- Name: finance_transactions finance_transactions_show_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_show_id_ws_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE SET NULL (show_id);


--
-- Name: finance_transactions finance_transactions_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.finance_transactions
    ADD CONSTRAINT finance_transactions_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_batches merch_batches_finance_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_batches
    ADD CONSTRAINT merch_batches_finance_transaction_id_fkey FOREIGN KEY (finance_transaction_id) REFERENCES public.finance_transactions(id) ON DELETE SET NULL;


--
-- Name: merch_batches merch_batches_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_batches
    ADD CONSTRAINT merch_batches_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_items merch_items_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_items
    ADD CONSTRAINT merch_items_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_kit_lines merch_kit_lines_kit_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kit_lines
    ADD CONSTRAINT merch_kit_lines_kit_id_workspace_id_fkey FOREIGN KEY (kit_id, workspace_id) REFERENCES public.merch_kits(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_kit_lines merch_kit_lines_variant_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kit_lines
    ADD CONSTRAINT merch_kit_lines_variant_id_workspace_id_fkey FOREIGN KEY (variant_id, workspace_id) REFERENCES public.merch_variants(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_kit_lines merch_kit_lines_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kit_lines
    ADD CONSTRAINT merch_kit_lines_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_kits merch_kits_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: merch_kits merch_kits_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: merch_kits merch_kits_finance_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_finance_transaction_id_fkey FOREIGN KEY (finance_transaction_id) REFERENCES public.finance_transactions(id) ON DELETE SET NULL;


--
-- Name: merch_kits merch_kits_lead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: merch_kits merch_kits_show_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_show_id_workspace_id_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE SET NULL (show_id);


--
-- Name: merch_kits merch_kits_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_kits
    ADD CONSTRAINT merch_kits_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_online_orders merch_online_orders_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_online_orders
    ADD CONSTRAINT merch_online_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: merch_online_orders merch_online_orders_sale_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_online_orders
    ADD CONSTRAINT merch_online_orders_sale_id_workspace_id_fkey FOREIGN KEY (sale_id, workspace_id) REFERENCES public.merch_sales(id, workspace_id) ON DELETE SET NULL (sale_id);


--
-- Name: merch_online_orders merch_online_orders_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_online_orders
    ADD CONSTRAINT merch_online_orders_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_payment_proofs merch_payment_proofs_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_payment_proofs
    ADD CONSTRAINT merch_payment_proofs_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: merch_payment_proofs merch_payment_proofs_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_payment_proofs
    ADD CONSTRAINT merch_payment_proofs_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.merch_sales(id) ON DELETE CASCADE;


--
-- Name: merch_payment_proofs merch_payment_proofs_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_payment_proofs
    ADD CONSTRAINT merch_payment_proofs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_sales merch_sales_account_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_account_id_workspace_id_fkey FOREIGN KEY (account_id, workspace_id) REFERENCES public.finance_accounts(id, workspace_id);


--
-- Name: merch_sales merch_sales_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: merch_sales merch_sales_finance_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_finance_transaction_id_fkey FOREIGN KEY (finance_transaction_id) REFERENCES public.finance_transactions(id) ON DELETE SET NULL;


--
-- Name: merch_sales merch_sales_held_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_held_by_fkey FOREIGN KEY (held_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: merch_sales merch_sales_kit_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_kit_fkey FOREIGN KEY (kit_id, workspace_id) REFERENCES public.merch_kits(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_sales merch_sales_show_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_show_id_fkey FOREIGN KEY (show_id) REFERENCES public.shows(id) ON DELETE SET NULL;


--
-- Name: merch_sales merch_sales_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_sales
    ADD CONSTRAINT merch_sales_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_stock_moves merch_stock_moves_batch_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_batch_id_workspace_id_fkey FOREIGN KEY (batch_id, workspace_id) REFERENCES public.merch_batches(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_stock_moves merch_stock_moves_kit_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_kit_fkey FOREIGN KEY (kit_id, workspace_id) REFERENCES public.merch_kits(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_stock_moves merch_stock_moves_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.merch_online_orders(id) ON DELETE SET NULL;


--
-- Name: merch_stock_moves merch_stock_moves_sale_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_sale_id_workspace_id_fkey FOREIGN KEY (sale_id, workspace_id) REFERENCES public.merch_sales(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_stock_moves merch_stock_moves_show_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_show_id_fkey FOREIGN KEY (show_id) REFERENCES public.shows(id) ON DELETE SET NULL;


--
-- Name: merch_stock_moves merch_stock_moves_variant_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_variant_id_workspace_id_fkey FOREIGN KEY (variant_id, workspace_id) REFERENCES public.merch_variants(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_stock_moves merch_stock_moves_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_stock_moves
    ADD CONSTRAINT merch_stock_moves_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: merch_variants merch_variants_item_id_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_variants
    ADD CONSTRAINT merch_variants_item_id_workspace_id_fkey FOREIGN KEY (item_id, workspace_id) REFERENCES public.merch_items(id, workspace_id) ON DELETE CASCADE;


--
-- Name: merch_variants merch_variants_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merch_variants
    ADD CONSTRAINT merch_variants_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: note_checklist_items note_checklist_items_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.note_checklist_items
    ADD CONSTRAINT note_checklist_items_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: note_checklist_items note_checklist_items_note_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.note_checklist_items
    ADD CONSTRAINT note_checklist_items_note_id_fkey FOREIGN KEY (note_id) REFERENCES public.notes(id) ON DELETE CASCADE;


--
-- Name: notes notes_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: notes notes_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: notes notes_show_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_show_id_ws_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE SET NULL (show_id);


--
-- Name: notes notes_song_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_song_id_ws_fkey FOREIGN KEY (song_id, workspace_id) REFERENCES public.songs(id, workspace_id) ON DELETE SET NULL (song_id);


--
-- Name: notes notes_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id);


--
-- Name: notes notes_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notes
    ADD CONSTRAINT notes_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_recipient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_sender_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: notifications notifications_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: pending_payments pending_payments_from_account_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_from_account_fkey FOREIGN KEY (from_account, workspace_id) REFERENCES public.finance_accounts(id, workspace_id);


--
-- Name: pending_payments pending_payments_from_member_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_from_member_fkey FOREIGN KEY (from_member) REFERENCES public.profiles(id);


--
-- Name: pending_payments pending_payments_paid_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES public.profiles(id);


--
-- Name: pending_payments pending_payments_paid_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_paid_transaction_id_fkey FOREIGN KEY (paid_transaction_id) REFERENCES public.finance_transactions(id) ON DELETE SET NULL;


--
-- Name: pending_payments pending_payments_show_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_show_id_ws_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE SET NULL (show_id);


--
-- Name: pending_payments pending_payments_to_member_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_to_member_fkey FOREIGN KEY (to_member) REFERENCES public.profiles(id);


--
-- Name: pending_payments pending_payments_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pending_payments
    ADD CONSTRAINT pending_payments_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: platform_admins platform_admins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: platform_settings platform_settings_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_settings
    ADD CONSTRAINT platform_settings_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: push_subscriptions push_subscriptions_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: recordings recordings_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings
    ADD CONSTRAINT recordings_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: recordings recordings_song_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings
    ADD CONSTRAINT recordings_song_id_ws_fkey FOREIGN KEY (song_id, workspace_id) REFERENCES public.songs(id, workspace_id) ON DELETE SET NULL (song_id);


--
-- Name: recordings recordings_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recordings
    ADD CONSTRAINT recordings_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: setlist_songs setlist_songs_setlist_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlist_songs
    ADD CONSTRAINT setlist_songs_setlist_id_ws_fkey FOREIGN KEY (setlist_id, workspace_id) REFERENCES public.setlists(id, workspace_id) ON DELETE CASCADE;


--
-- Name: setlist_songs setlist_songs_song_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlist_songs
    ADD CONSTRAINT setlist_songs_song_id_ws_fkey FOREIGN KEY (song_id, workspace_id) REFERENCES public.songs(id, workspace_id) ON DELETE CASCADE;


--
-- Name: setlists setlists_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: setlists setlists_show_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_show_id_ws_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE SET NULL (show_id);


--
-- Name: setlists setlists_show_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_show_type_id_fkey FOREIGN KEY (show_type_id) REFERENCES public.show_types(id) ON DELETE SET NULL;


--
-- Name: setlists setlists_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);


--
-- Name: setlists setlists_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.setlists
    ADD CONSTRAINT setlists_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: show_documents show_documents_show_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.show_documents
    ADD CONSTRAINT show_documents_show_id_ws_fkey FOREIGN KEY (show_id, workspace_id) REFERENCES public.shows(id, workspace_id) ON DELETE CASCADE;


--
-- Name: show_documents show_documents_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.show_documents
    ADD CONSTRAINT show_documents_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: show_types show_types_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.show_types
    ADD CONSTRAINT show_types_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: show_types show_types_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.show_types
    ADD CONSTRAINT show_types_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: shows shows_event_management_id_ws_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shows
    ADD CONSTRAINT shows_event_management_id_ws_fkey FOREIGN KEY (event_management_id, workspace_id) REFERENCES public.event_management(id, workspace_id) ON DELETE SET NULL (event_management_id);


--
-- Name: shows shows_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shows
    ADD CONSTRAINT shows_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id);


--
-- Name: shows shows_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shows
    ADD CONSTRAINT shows_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: song_duplicate_links song_duplicate_links_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_duplicate_links
    ADD CONSTRAINT song_duplicate_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: song_duplicate_links song_duplicate_links_song_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_duplicate_links
    ADD CONSTRAINT song_duplicate_links_song_a_fkey FOREIGN KEY (song_a) REFERENCES public.songs(id) ON DELETE CASCADE;


--
-- Name: song_duplicate_links song_duplicate_links_song_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_duplicate_links
    ADD CONSTRAINT song_duplicate_links_song_b_fkey FOREIGN KEY (song_b) REFERENCES public.songs(id) ON DELETE CASCADE;


--
-- Name: song_duplicate_links song_duplicate_links_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_duplicate_links
    ADD CONSTRAINT song_duplicate_links_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: song_group_notes song_group_notes_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_group_notes
    ADD CONSTRAINT song_group_notes_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.workspace_groups(id) ON DELETE CASCADE;


--
-- Name: song_group_notes song_group_notes_song_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_group_notes
    ADD CONSTRAINT song_group_notes_song_id_fkey FOREIGN KEY (song_id) REFERENCES public.songs(id) ON DELETE CASCADE;


--
-- Name: song_group_notes song_group_notes_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_group_notes
    ADD CONSTRAINT song_group_notes_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: song_not_duplicates song_not_duplicates_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_not_duplicates
    ADD CONSTRAINT song_not_duplicates_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: song_not_duplicates song_not_duplicates_song_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_not_duplicates
    ADD CONSTRAINT song_not_duplicates_song_a_fkey FOREIGN KEY (song_a) REFERENCES public.songs(id) ON DELETE CASCADE;


--
-- Name: song_not_duplicates song_not_duplicates_song_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_not_duplicates
    ADD CONSTRAINT song_not_duplicates_song_b_fkey FOREIGN KEY (song_b) REFERENCES public.songs(id) ON DELETE CASCADE;


--
-- Name: song_not_duplicates song_not_duplicates_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_not_duplicates
    ADD CONSTRAINT song_not_duplicates_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: song_references song_references_song_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_references
    ADD CONSTRAINT song_references_song_id_fkey FOREIGN KEY (song_id) REFERENCES public.songs(id) ON DELETE CASCADE;


--
-- Name: song_references song_references_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.song_references
    ADD CONSTRAINT song_references_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: songs songs_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.songs
    ADD CONSTRAINT songs_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: songs songs_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.songs
    ADD CONSTRAINT songs_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id);


--
-- Name: songs songs_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.songs
    ADD CONSTRAINT songs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: split_runs split_runs_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.split_runs
    ADD CONSTRAINT split_runs_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: task_boards task_boards_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_boards
    ADD CONSTRAINT task_boards_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: task_buckets task_buckets_board_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_buckets
    ADD CONSTRAINT task_buckets_board_id_fkey FOREIGN KEY (board_id) REFERENCES public.task_boards(id) ON DELETE CASCADE;


--
-- Name: task_buckets task_buckets_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_buckets
    ADD CONSTRAINT task_buckets_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: task_fields task_fields_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_fields
    ADD CONSTRAINT task_fields_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_board_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_board_id_fkey FOREIGN KEY (board_id) REFERENCES public.task_boards(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_bucket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES public.task_buckets(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: unavailability unavailability_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unavailability
    ADD CONSTRAINT unavailability_member_id_fkey FOREIGN KEY (member_id) REFERENCES public.profiles(id) ON DELETE CASCADE;


--
-- Name: unavailability unavailability_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unavailability
    ADD CONSTRAINT unavailability_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: workspace_group_members workspace_group_members_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_group_members
    ADD CONSTRAINT workspace_group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.workspace_groups(id) ON DELETE CASCADE;


--
-- Name: workspace_group_members workspace_group_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_group_members
    ADD CONSTRAINT workspace_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: workspace_group_members workspace_group_members_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_group_members
    ADD CONSTRAINT workspace_group_members_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: workspace_groups workspace_groups_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_groups
    ADD CONSTRAINT workspace_groups_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: workspace_invite_uses workspace_invite_uses_invite_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invite_uses
    ADD CONSTRAINT workspace_invite_uses_invite_id_fkey FOREIGN KEY (invite_id) REFERENCES public.workspace_invites(id) ON DELETE CASCADE;


--
-- Name: workspace_invite_uses workspace_invite_uses_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invite_uses
    ADD CONSTRAINT workspace_invite_uses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: workspace_invites workspace_invites_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_invites
    ADD CONSTRAINT workspace_invites_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: workspace_members workspace_members_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_members
    ADD CONSTRAINT workspace_members_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: workspace_members workspace_members_workspace_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.workspace_members
    ADD CONSTRAINT workspace_members_workspace_id_fkey FOREIGN KEY (workspace_id) REFERENCES public.workspaces(id) ON DELETE CASCADE;


--
-- Name: profiles Users can update own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = id)) WITH CHECK ((( SELECT auth.uid() AS uid) = id));


--
-- Name: access_grants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.access_grants ENABLE ROW LEVEL SECURITY;

--
-- Name: access_grants access_grants_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY access_grants_read ON public.access_grants FOR SELECT USING (((user_id = auth.uid()) OR public.can_manage_member(workspace_id, user_id)));


--
-- Name: announcements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

--
-- Name: announcements announcements_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY announcements_admin ON public.announcements TO authenticated USING (public.is_platform_admin()) WITH CHECK (public.is_platform_admin());


--
-- Name: budget_adjustments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.budget_adjustments ENABLE ROW LEVEL SECURITY;

--
-- Name: budgets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;

--
-- Name: calendar_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

--
-- Name: device_push_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: device_push_tokens dpt_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dpt_delete ON public.device_push_tokens FOR DELETE TO authenticated USING ((profile_id = ( SELECT auth.uid() AS uid)));


--
-- Name: device_push_tokens dpt_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dpt_select ON public.device_push_tokens FOR SELECT TO authenticated USING ((profile_id = ( SELECT auth.uid() AS uid)));


--
-- Name: event_management; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_management ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_audit fa_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fa_select ON public.finance_audit FOR SELECT TO authenticated USING (public.finance_approver(workspace_id));


--
-- Name: finance_account_checks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_account_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_projects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_projects ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_recurring; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_recurring ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: finance_requests fr_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fr_delete ON public.finance_requests FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND ((submitted_by = ( SELECT auth.uid() AS uid)) OR public.finance_approver(workspace_id))));


--
-- Name: finance_requests fr_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fr_insert ON public.finance_requests FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text) AND (public.section_level(workspace_id, 'finance'::text) = 'edit'::text) AND (submitted_by = ( SELECT auth.uid() AS uid))));


--
-- Name: finance_requests fr_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fr_select ON public.finance_requests FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND ((submitted_by = ( SELECT auth.uid() AS uid)) OR public.finance_approver(workspace_id))));


--
-- Name: finance_requests fr_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fr_update ON public.finance_requests FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (submitted_by = ( SELECT auth.uid() AS uid)))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (submitted_by = ( SELECT auth.uid() AS uid))));


--
-- Name: workspace_invites invites_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invites_insert ON public.workspace_invites FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_admin(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text) AND (created_by = ( SELECT auth.uid() AS uid)) AND (use_count = 0) AND (revoked_at IS NULL) AND (expires_at <= (now() + '31 days'::interval)) AND (( SELECT w.type
   FROM public.workspaces w
  WHERE (w.id = workspace_invites.workspace_id)) <> 'personal'::text)));


--
-- Name: workspace_invites invites_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY invites_select ON public.workspace_invites FOR SELECT USING ((public.is_workspace_admin(workspace_id) OR (created_by = auth.uid())));


--
-- Name: workspace_members members_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_delete ON public.workspace_members FOR DELETE TO authenticated USING (((role <> 'owner'::text) AND (public.is_workspace_admin(workspace_id) OR (user_id = ( SELECT auth.uid() AS uid))) AND (( SELECT w.type
   FROM public.workspaces w
  WHERE (w.id = workspace_members.workspace_id)) <> 'personal'::text)));


--
-- Name: workspace_members members_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_select ON public.workspace_members FOR SELECT TO authenticated USING (public.is_workspace_member(workspace_id));


--
-- Name: workspace_members members_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY members_update ON public.workspace_members FOR UPDATE USING ((public.is_workspace_admin(workspace_id) AND (role <> 'owner'::text))) WITH CHECK ((public.is_workspace_admin(workspace_id) AND (role = ANY (ARRAY['admin'::text, 'member'::text, 'guest'::text]))));


--
-- Name: merch_batches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_batches ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_items ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_kit_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_kit_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_kits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_kits ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_online_orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_online_orders ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_payment_proofs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_payment_proofs ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_sales ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_stock_moves; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_stock_moves ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_variants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.merch_variants ENABLE ROW LEVEL SECURITY;

--
-- Name: merch_kits mk_pack_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mk_pack_delete ON public.merch_kits AS RESTRICTIVE FOR DELETE TO authenticated USING ((public.merch_approver(workspace_id) AND (status <> 'approved'::text)));


--
-- Name: merch_kits mk_pack_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mk_pack_insert ON public.merch_kits AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((public.merch_approver(workspace_id) AND (status = 'open'::text) AND (approved_by IS NULL) AND (finance_transaction_id IS NULL) AND (closed_at IS NULL)));


--
-- Name: merch_kits mk_pack_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mk_pack_update ON public.merch_kits AS RESTRICTIVE FOR UPDATE TO authenticated USING ((public.merch_approver(workspace_id) AND (status = 'open'::text))) WITH CHECK ((public.merch_approver(workspace_id) AND (status = 'open'::text) AND (approved_by IS NULL) AND (finance_transaction_id IS NULL) AND (closed_at IS NULL)));


--
-- Name: merch_kit_lines mkl_pack_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mkl_pack_delete ON public.merch_kit_lines AS RESTRICTIVE FOR DELETE TO authenticated USING ((public.merch_approver(workspace_id) AND (public.merch_kit_status(kit_id) = 'open'::text)));


--
-- Name: merch_kit_lines mkl_pack_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mkl_pack_insert ON public.merch_kit_lines AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((public.merch_approver(workspace_id) AND (public.merch_kit_status(kit_id) = 'open'::text) AND (returned IS NULL) AND (given = 0) AND (lost = 0)));


--
-- Name: merch_kit_lines mkl_pack_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mkl_pack_update ON public.merch_kit_lines AS RESTRICTIVE FOR UPDATE TO authenticated USING ((public.merch_approver(workspace_id) AND (public.merch_kit_status(kit_id) = 'open'::text))) WITH CHECK ((public.merch_approver(workspace_id) AND (public.merch_kit_status(kit_id) = 'open'::text) AND (returned IS NULL) AND (given = 0) AND (lost = 0)));


--
-- Name: merch_online_orders moo_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY moo_select ON public.merch_online_orders FOR SELECT TO authenticated USING (public.merch_approver(workspace_id));


--
-- Name: merch_sales ms_locked_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_locked_delete ON public.merch_sales AS RESTRICTIVE FOR DELETE TO authenticated USING (((status = 'pending'::text) OR public.merch_approver(workspace_id)));


--
-- Name: merch_sales ms_no_kit_writes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_kit_writes ON public.merch_sales AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((kit_id IS NULL));


--
-- Name: merch_sales ms_no_online_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_online_delete ON public.merch_sales AS RESTRICTIVE FOR DELETE TO authenticated USING ((mode <> 'online'::text));


--
-- Name: merch_sales ms_no_online_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_online_insert ON public.merch_sales AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((mode <> 'online'::text) AND (online_amount = (0)::numeric)));


--
-- Name: merch_sales ms_no_online_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_online_update ON public.merch_sales AS RESTRICTIVE FOR UPDATE TO authenticated USING ((mode <> 'online'::text)) WITH CHECK (((mode <> 'online'::text) AND (online_amount = (0)::numeric)));


--
-- Name: merch_sales ms_no_order_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_order_delete ON public.merch_sales AS RESTRICTIVE FOR DELETE TO authenticated USING ((mode <> 'order'::text));


--
-- Name: merch_sales ms_no_order_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_order_insert ON public.merch_sales AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((mode <> 'order'::text));


--
-- Name: merch_sales ms_no_order_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_no_order_update ON public.merch_sales AS RESTRICTIVE FOR UPDATE TO authenticated USING ((mode <> 'order'::text)) WITH CHECK ((mode <> 'order'::text));


--
-- Name: merch_sales ms_pending_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_pending_insert ON public.merch_sales AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((status = 'pending'::text) AND (approved_by IS NULL) AND (approved_at IS NULL) AND (finance_transaction_id IS NULL)));


--
-- Name: merch_sales ms_pending_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ms_pending_update ON public.merch_sales AS RESTRICTIVE FOR UPDATE TO authenticated USING ((status = 'pending'::text)) WITH CHECK (((status = 'pending'::text) AND (approved_by IS NULL) AND (approved_at IS NULL) AND (finance_transaction_id IS NULL)));


--
-- Name: merch_stock_moves msm_no_kit_writes; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_no_kit_writes ON public.merch_stock_moves AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((kit_id IS NULL));


--
-- Name: merch_stock_moves msm_no_order_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_no_order_delete ON public.merch_stock_moves AS RESTRICTIVE FOR DELETE TO authenticated USING ((order_id IS NULL));


--
-- Name: merch_stock_moves msm_no_order_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_no_order_insert ON public.merch_stock_moves AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((order_id IS NULL));


--
-- Name: merch_stock_moves msm_no_order_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_no_order_update ON public.merch_stock_moves AS RESTRICTIVE FOR UPDATE TO authenticated USING ((order_id IS NULL)) WITH CHECK ((order_id IS NULL));


--
-- Name: merch_stock_moves msm_sale_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_sale_delete ON public.merch_stock_moves AS RESTRICTIVE FOR DELETE TO authenticated USING (((sale_id IS NULL) OR public.merch_sale_open(sale_id) OR public.merch_approver(workspace_id)));


--
-- Name: merch_stock_moves msm_sale_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_sale_insert ON public.merch_stock_moves AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((sale_id IS NULL) OR public.merch_sale_open(sale_id)));


--
-- Name: merch_stock_moves msm_sale_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY msm_sale_update ON public.merch_stock_moves AS RESTRICTIVE FOR UPDATE TO authenticated USING (((sale_id IS NULL) OR public.merch_sale_open(sale_id))) WITH CHECK (((sale_id IS NULL) OR public.merch_sale_open(sale_id)));


--
-- Name: notifications n_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY n_insert ON public.notifications FOR INSERT TO authenticated WITH CHECK (((sender_id = ( SELECT auth.uid() AS uid)) AND public.is_workspace_member(workspace_id) AND (EXISTS ( SELECT 1
   FROM public.workspace_members m
  WHERE ((m.workspace_id = notifications.workspace_id) AND (m.user_id = notifications.recipient_id))))));


--
-- Name: notifications n_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY n_select ON public.notifications FOR SELECT TO authenticated USING ((recipient_id = ( SELECT auth.uid() AS uid)));


--
-- Name: notifications n_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY n_update ON public.notifications FOR UPDATE TO authenticated USING ((recipient_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((recipient_id = ( SELECT auth.uid() AS uid)));


--
-- Name: note_checklist_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.note_checklist_items ENABLE ROW LEVEL SECURITY;

--
-- Name: notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: pending_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pending_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: plan_features; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.plan_features ENABLE ROW LEVEL SECURITY;

--
-- Name: plan_features plan_features_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY plan_features_read ON public.plan_features FOR SELECT TO authenticated USING (true);


--
-- Name: platform_admins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_admins platform_admins_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY platform_admins_self ON public.platform_admins FOR SELECT TO authenticated USING ((user_id = auth.uid()));


--
-- Name: platform_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_settings platform_settings_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY platform_settings_admin ON public.platform_settings FOR SELECT TO authenticated USING (public.is_platform_admin());


--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY profiles_insert_own ON public.profiles FOR INSERT TO authenticated WITH CHECK ((id = ( SELECT auth.uid() AS uid)));


--
-- Name: merch_payment_proofs proof_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proof_delete ON public.merch_payment_proofs FOR DELETE USING (((created_by = auth.uid()) OR public.merch_approver(workspace_id)));


--
-- Name: merch_payment_proofs proof_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proof_insert ON public.merch_payment_proofs FOR INSERT WITH CHECK (((created_by = auth.uid()) AND (file_path ~~ ((((workspace_id)::text || '/'::text) || (auth.uid())::text) || '/%'::text)) AND public.merch_sale_is_mine(sale_id, workspace_id)));


--
-- Name: merch_payment_proofs proof_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY proof_read ON public.merch_payment_proofs FOR SELECT USING (((created_by = auth.uid()) OR public.merch_approver(workspace_id)));


--
-- Name: push_subscriptions ps_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ps_delete ON public.push_subscriptions FOR DELETE TO authenticated USING ((profile_id = ( SELECT auth.uid() AS uid)));


--
-- Name: profiles ps_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ps_select ON public.profiles FOR SELECT TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR public.shares_workspace_with(id)));


--
-- Name: push_subscriptions ps_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ps_select ON public.push_subscriptions FOR SELECT TO authenticated USING ((profile_id = ( SELECT auth.uid() AS uid)));


--
-- Name: push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: recordings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recordings ENABLE ROW LEVEL SECURITY;

--
-- Name: setlist_songs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.setlist_songs ENABLE ROW LEVEL SECURITY;

--
-- Name: setlists; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.setlists ENABLE ROW LEVEL SECURITY;

--
-- Name: show_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.show_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: show_types; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.show_types ENABLE ROW LEVEL SECURITY;

--
-- Name: shows; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.shows ENABLE ROW LEVEL SECURITY;

--
-- Name: song_duplicate_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.song_duplicate_links ENABLE ROW LEVEL SECURITY;

--
-- Name: song_group_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.song_group_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: song_not_duplicates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.song_not_duplicates ENABLE ROW LEVEL SECURITY;

--
-- Name: song_references; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.song_references ENABLE ROW LEVEL SECURITY;

--
-- Name: songs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;

--
-- Name: split_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.split_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: task_boards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_boards ENABLE ROW LEVEL SECURITY;

--
-- Name: task_buckets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_buckets ENABLE ROW LEVEL SECURITY;

--
-- Name: task_fields; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_fields ENABLE ROW LEVEL SECURITY;

--
-- Name: tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: unavailability; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.unavailability ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_group_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_group_members ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_groups; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_groups ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_invite_uses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_invite_uses ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_invites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: workspace_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;

--
-- Name: workspaces; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

--
-- Name: workspaces workspaces_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY workspaces_select ON public.workspaces FOR SELECT TO authenticated USING (public.is_workspace_member(id));


--
-- Name: finance_transactions ws_account_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_account_delete ON public.finance_transactions AS RESTRICTIVE FOR DELETE TO authenticated USING ((((account_id IS NULL) AND (transfer_id IS NULL)) OR public.finance_approver(workspace_id)));


--
-- Name: finance_transactions ws_account_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_account_insert ON public.finance_transactions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((account_id IS NULL) OR public.finance_approver(workspace_id)));


--
-- Name: pending_payments ws_account_payer; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_account_payer ON public.pending_payments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((from_account IS NULL) OR public.finance_approver(workspace_id)));


--
-- Name: finance_transactions ws_account_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_account_update ON public.finance_transactions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((((account_id IS NULL) AND (transfer_id IS NULL)) OR public.finance_approver(workspace_id))) WITH CHECK ((((account_id IS NULL) AND (transfer_id IS NULL)) OR public.finance_approver(workspace_id)));


--
-- Name: finance_accounts ws_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_admin_write ON public.finance_accounts TO authenticated USING (public.is_workspace_admin(workspace_id)) WITH CHECK (public.is_workspace_admin(workspace_id));


--
-- Name: workspace_group_members ws_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_admin_write ON public.workspace_group_members TO authenticated USING (public.is_workspace_admin(workspace_id)) WITH CHECK ((public.is_workspace_admin(workspace_id) AND (EXISTS ( SELECT 1
   FROM public.workspace_groups g
  WHERE ((g.id = workspace_group_members.group_id) AND (g.workspace_id = workspace_group_members.workspace_id)))) AND (EXISTS ( SELECT 1
   FROM public.workspace_members m
  WHERE ((m.workspace_id = workspace_group_members.workspace_id) AND (m.user_id = workspace_group_members.user_id))))));


--
-- Name: workspace_groups ws_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_admin_write ON public.workspace_groups TO authenticated USING (public.is_workspace_admin(workspace_id)) WITH CHECK (public.is_workspace_admin(workspace_id));


--
-- Name: finance_transactions ws_approval_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_approval_delete ON public.finance_transactions AS RESTRICTIVE FOR DELETE TO authenticated USING (((NOT public.finance_approvals_on(workspace_id)) OR public.finance_approver(workspace_id)));


--
-- Name: finance_transactions ws_approval_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_approval_insert ON public.finance_transactions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (((NOT public.finance_approvals_on(workspace_id)) OR public.finance_approver(workspace_id)));


--
-- Name: finance_transactions ws_approval_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_approval_update ON public.finance_transactions AS RESTRICTIVE FOR UPDATE TO authenticated USING (((NOT public.finance_approvals_on(workspace_id)) OR public.finance_approver(workspace_id)));


--
-- Name: budget_adjustments ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.budget_adjustments FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text)))));


--
-- Name: budgets ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.budgets FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: calendar_events ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.calendar_events FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: event_management ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.event_management FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_projects ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.finance_projects FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_recurring ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.finance_recurring FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_transactions ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.finance_transactions FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_batches ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_batches FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_items ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_items FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_kit_lines ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_kit_lines FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_kits ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_kits FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_sales ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_sales FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_stock_moves ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_stock_moves FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_variants ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.merch_variants FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: note_checklist_items ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.note_checklist_items FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text)))));


--
-- Name: notes ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.notes FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text) AND ((visibility = 'shared'::text) OR (created_by = ( SELECT auth.uid() AS uid)))));


--
-- Name: pending_payments ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.pending_payments FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: recordings ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.recordings FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: setlist_songs ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.setlist_songs FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: setlists ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.setlists FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_documents ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.show_documents FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_types ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.show_types FOR DELETE USING ((public.section_level(workspace_id, 'setlists'::text) = 'edit'::text));


--
-- Name: shows ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.shows FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: song_duplicate_links ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.song_duplicate_links FOR DELETE USING ((public.section_level(workspace_id, 'songs'::text) = 'edit'::text));


--
-- Name: song_not_duplicates ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.song_not_duplicates FOR DELETE USING ((public.section_level(workspace_id, 'songs'::text) = 'edit'::text));


--
-- Name: song_references ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.song_references FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: songs ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.songs FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: split_runs ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.split_runs FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_boards ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.task_boards FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_buckets ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.task_buckets FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_fields ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.task_fields FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: tasks ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.tasks FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: unavailability ws_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_delete ON public.unavailability FOR DELETE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: budget_adjustments ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.budget_adjustments FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text)))));


--
-- Name: budgets ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.budgets FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: calendar_events ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.calendar_events FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: event_management ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.event_management FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_projects ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.finance_projects FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_recurring ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.finance_recurring FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_transactions ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.finance_transactions FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_batches ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_batches FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_items ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_items FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_kit_lines ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_kit_lines FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_kits ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_kits FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_sales ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_sales FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_stock_moves ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_stock_moves FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_variants ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.merch_variants FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: note_checklist_items ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.note_checklist_items FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text)))));


--
-- Name: notes ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.notes FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: pending_payments ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.pending_payments FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: recordings ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.recordings FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: setlist_songs ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.setlist_songs FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: setlists ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.setlists FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_documents ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.show_documents FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_types ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.show_types FOR INSERT WITH CHECK ((public.section_level(workspace_id, 'setlists'::text) = 'edit'::text));


--
-- Name: shows ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.shows FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: song_references ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.song_references FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: songs ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.songs FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: split_runs ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.split_runs FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_boards ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.task_boards FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_buckets ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.task_buckets FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_fields ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.task_fields FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: tasks ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.tasks FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: unavailability ws_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_insert ON public.unavailability FOR INSERT TO authenticated WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_types ws_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_read ON public.show_types FOR SELECT USING ((public.section_level(workspace_id, 'setlists'::text) <> 'none'::text));


--
-- Name: song_duplicate_links ws_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_read ON public.song_duplicate_links FOR SELECT USING ((public.section_level(workspace_id, 'songs'::text) <> 'none'::text));


--
-- Name: song_not_duplicates ws_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_read ON public.song_not_duplicates FOR SELECT USING ((public.section_level(workspace_id, 'songs'::text) <> 'none'::text));


--
-- Name: budget_adjustments ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.budget_adjustments AS RESTRICTIVE FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.write_ok(p.workspace_id, 'finance'::text, p.id)))));


--
-- Name: budgets ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.budgets AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, id));


--
-- Name: calendar_events ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.calendar_events AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'calendar'::text, id));


--
-- Name: event_management ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.event_management AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'agencies'::text, id));


--
-- Name: finance_accounts ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.finance_accounts AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: finance_projects ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.finance_projects AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, id));


--
-- Name: finance_recurring ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.finance_recurring AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: finance_transactions ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.finance_transactions AS RESTRICTIVE FOR DELETE TO authenticated USING ((public.write_ok(workspace_id, 'finance'::text, project_id) OR public.write_ok(workspace_id, 'finance'::text, budget_id)));


--
-- Name: merch_batches ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_batches AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: merch_items ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_items AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: merch_kit_lines ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_kit_lines AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: merch_kits ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_kits AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: merch_sales ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_sales AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: merch_stock_moves ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_stock_moves AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: merch_variants ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.merch_variants AS RESTRICTIVE FOR DELETE TO authenticated USING (public.merch_can_edit(workspace_id));


--
-- Name: note_checklist_items ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.note_checklist_items AS RESTRICTIVE FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.write_ok(p.workspace_id, 'notes'::text, p.id)))));


--
-- Name: notes ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.notes AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'notes'::text, id));


--
-- Name: pending_payments ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.pending_payments AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: recordings ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.recordings AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'recordings'::text, id));


--
-- Name: setlist_songs ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.setlist_songs AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'setlists'::text, setlist_id));


--
-- Name: setlists ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.setlists AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'setlists'::text, id));


--
-- Name: show_documents ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.show_documents AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'shows'::text, show_id));


--
-- Name: shows ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.shows AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'shows'::text, id));


--
-- Name: song_references ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.song_references AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'songs'::text, song_id));


--
-- Name: songs ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.songs AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'songs'::text, id));


--
-- Name: split_runs ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.split_runs AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: task_boards ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.task_boards AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, id));


--
-- Name: task_buckets ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.task_buckets AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, board_id));


--
-- Name: task_fields ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.task_fields AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, NULL::uuid));


--
-- Name: tasks ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.tasks AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, board_id));


--
-- Name: unavailability ws_section_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_delete ON public.unavailability AS RESTRICTIVE FOR DELETE TO authenticated USING (public.write_ok(workspace_id, 'calendar'::text, NULL::uuid));


--
-- Name: budget_adjustments ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.budget_adjustments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.write_ok(p.workspace_id, 'finance'::text, p.id)))));


--
-- Name: budgets ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.budgets AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'finance'::text, id));


--
-- Name: calendar_events ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.calendar_events AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'calendar'::text, id));


--
-- Name: event_management ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.event_management AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'agencies'::text, id));


--
-- Name: finance_accounts ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.finance_accounts AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: finance_projects ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.finance_projects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'finance'::text, id));


--
-- Name: finance_recurring ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.finance_recurring AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: finance_transactions ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.finance_transactions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((public.write_ok(workspace_id, 'finance'::text, project_id) OR public.write_ok(workspace_id, 'finance'::text, budget_id)));


--
-- Name: merch_batches ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_batches AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_items ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_items AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_kit_lines ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_kit_lines AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_kits ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_kits AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_sales ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_sales AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_stock_moves ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_stock_moves AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_variants ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.merch_variants AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: note_checklist_items ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.note_checklist_items AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.write_ok(p.workspace_id, 'notes'::text, p.id)))));


--
-- Name: notes ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.notes AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'notes'::text, id));


--
-- Name: pending_payments ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.pending_payments AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: recordings ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.recordings AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'recordings'::text, id));


--
-- Name: setlist_songs ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.setlist_songs AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'setlists'::text, setlist_id));


--
-- Name: setlists ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.setlists AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'setlists'::text, id));


--
-- Name: show_documents ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.show_documents AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'shows'::text, show_id));


--
-- Name: shows ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.shows AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'shows'::text, id));


--
-- Name: song_references ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.song_references AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'songs'::text, song_id));


--
-- Name: songs ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.songs AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'songs'::text, id));


--
-- Name: split_runs ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.split_runs AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: task_boards ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.task_boards AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, id));


--
-- Name: task_buckets ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.task_buckets AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, board_id));


--
-- Name: task_fields ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.task_fields AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, NULL::uuid));


--
-- Name: tasks ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.tasks AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, board_id));


--
-- Name: unavailability ws_section_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_insert ON public.unavailability AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.write_ok(workspace_id, 'calendar'::text, NULL::uuid));


--
-- Name: budget_adjustments ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.budget_adjustments AS RESTRICTIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND (public.read_level(p.workspace_id, 'finance'::text, p.id) <> 'none'::text)))));


--
-- Name: budgets ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.budgets AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, id) <> 'none'::text));


--
-- Name: calendar_events ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.calendar_events AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'calendar'::text, id) <> 'none'::text));


--
-- Name: event_management ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.event_management AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'agencies'::text, id) <> 'none'::text));


--
-- Name: finance_account_checks ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.finance_account_checks AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, NULL::uuid) <> 'none'::text));


--
-- Name: finance_accounts ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.finance_accounts AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, NULL::uuid) <> 'none'::text));


--
-- Name: finance_projects ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.finance_projects AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, id) <> 'none'::text));


--
-- Name: finance_recurring ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.finance_recurring AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, NULL::uuid) <> 'none'::text));


--
-- Name: finance_transactions ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.finance_transactions AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.read_level(workspace_id, 'finance'::text, project_id) <> 'none'::text) OR (public.read_level(workspace_id, 'finance'::text, budget_id) <> 'none'::text)));


--
-- Name: merch_batches ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_batches AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND false)));


--
-- Name: merch_items ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_items AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND public.merch_item_in_my_kit(id))));


--
-- Name: merch_kit_lines ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_kit_lines AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND public.merch_kit_visible(kit_id))));


--
-- Name: merch_kits ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_kits AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND public.merch_kit_visible(id))));


--
-- Name: merch_sales ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_sales AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND (kit_id IS NOT NULL) AND public.merch_kit_visible(kit_id))));


--
-- Name: merch_stock_moves ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_stock_moves AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND (kit_id IS NOT NULL) AND public.merch_kit_visible(kit_id))));


--
-- Name: merch_variants ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.merch_variants AS RESTRICTIVE FOR SELECT TO authenticated USING (((public.merch_scope(workspace_id) = 'full'::text) OR ((public.merch_scope(workspace_id) = 'crew'::text) AND public.merch_variant_in_my_kit(id))));


--
-- Name: note_checklist_items ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.note_checklist_items AS RESTRICTIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND (public.read_level(p.workspace_id, 'notes'::text, p.id) <> 'none'::text)))));


--
-- Name: notes ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.notes AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'notes'::text, id) <> 'none'::text));


--
-- Name: pending_payments ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.pending_payments AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, NULL::uuid) <> 'none'::text));


--
-- Name: recordings ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.recordings AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'recordings'::text, id) <> 'none'::text));


--
-- Name: setlist_songs ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.setlist_songs AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'setlists'::text, setlist_id) <> 'none'::text));


--
-- Name: setlists ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.setlists AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'setlists'::text, id) <> 'none'::text));


--
-- Name: show_documents ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.show_documents AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'shows'::text, show_id) <> 'none'::text));


--
-- Name: shows ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.shows AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'shows'::text, id) <> 'none'::text));


--
-- Name: song_references ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.song_references AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'songs'::text, song_id) <> 'none'::text));


--
-- Name: songs ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.songs AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'songs'::text, id) <> 'none'::text));


--
-- Name: split_runs ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.split_runs AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'finance'::text, NULL::uuid) <> 'none'::text));


--
-- Name: task_boards ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.task_boards AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'tasks'::text, id) <> 'none'::text));


--
-- Name: task_buckets ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.task_buckets AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'tasks'::text, board_id) <> 'none'::text));


--
-- Name: task_fields ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.task_fields AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.section_scope(workspace_id, 'tasks'::text) <> 'none'::text));


--
-- Name: tasks ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.tasks AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'tasks'::text, board_id) <> 'none'::text));


--
-- Name: unavailability ws_section_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_read ON public.unavailability AS RESTRICTIVE FOR SELECT TO authenticated USING ((public.read_level(workspace_id, 'calendar'::text, NULL::uuid) <> 'none'::text));


--
-- Name: budget_adjustments ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.budget_adjustments AS RESTRICTIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.write_ok(p.workspace_id, 'finance'::text, p.id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.write_ok(p.workspace_id, 'finance'::text, p.id)))));


--
-- Name: budgets ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.budgets AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'finance'::text, id));


--
-- Name: calendar_events ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.calendar_events AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'calendar'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'calendar'::text, id));


--
-- Name: event_management ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.event_management AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'agencies'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'agencies'::text, id));


--
-- Name: finance_accounts ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.finance_accounts AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid)) WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: finance_projects ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.finance_projects AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'finance'::text, id));


--
-- Name: finance_recurring ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.finance_recurring AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid)) WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: finance_transactions ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.finance_transactions AS RESTRICTIVE FOR UPDATE TO authenticated USING ((public.write_ok(workspace_id, 'finance'::text, project_id) OR public.write_ok(workspace_id, 'finance'::text, budget_id))) WITH CHECK ((public.write_ok(workspace_id, 'finance'::text, project_id) OR public.write_ok(workspace_id, 'finance'::text, budget_id)));


--
-- Name: merch_batches ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_batches AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_items ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_items AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_kit_lines ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_kit_lines AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_kits ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_kits AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_sales ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_sales AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_stock_moves ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_stock_moves AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: merch_variants ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.merch_variants AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.merch_can_edit(workspace_id)) WITH CHECK (public.merch_can_edit(workspace_id));


--
-- Name: note_checklist_items ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.note_checklist_items AS RESTRICTIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.write_ok(p.workspace_id, 'notes'::text, p.id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.write_ok(p.workspace_id, 'notes'::text, p.id)))));


--
-- Name: notes ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.notes AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'notes'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'notes'::text, id));


--
-- Name: pending_payments ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.pending_payments AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid)) WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: recordings ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.recordings AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'recordings'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'recordings'::text, id));


--
-- Name: setlist_songs ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.setlist_songs AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'setlists'::text, setlist_id)) WITH CHECK (public.write_ok(workspace_id, 'setlists'::text, setlist_id));


--
-- Name: setlists ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.setlists AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'setlists'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'setlists'::text, id));


--
-- Name: show_documents ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.show_documents AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'shows'::text, show_id)) WITH CHECK (public.write_ok(workspace_id, 'shows'::text, show_id));


--
-- Name: shows ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.shows AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'shows'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'shows'::text, id));


--
-- Name: song_references ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.song_references AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'songs'::text, song_id)) WITH CHECK (public.write_ok(workspace_id, 'songs'::text, song_id));


--
-- Name: songs ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.songs AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'songs'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'songs'::text, id));


--
-- Name: split_runs ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.split_runs AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'finance'::text, NULL::uuid)) WITH CHECK (public.write_ok(workspace_id, 'finance'::text, NULL::uuid));


--
-- Name: task_boards ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.task_boards AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, id)) WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, id));


--
-- Name: task_buckets ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.task_buckets AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, board_id)) WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, board_id));


--
-- Name: task_fields ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.task_fields AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, NULL::uuid)) WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, NULL::uuid));


--
-- Name: tasks ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.tasks AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'tasks'::text, board_id)) WITH CHECK (public.write_ok(workspace_id, 'tasks'::text, board_id));


--
-- Name: unavailability ws_section_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_section_update ON public.unavailability AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.write_ok(workspace_id, 'calendar'::text, NULL::uuid)) WITH CHECK (public.write_ok(workspace_id, 'calendar'::text, NULL::uuid));


--
-- Name: budget_adjustments ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.budget_adjustments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) <> 'none'::text)))));


--
-- Name: budgets ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.budgets FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: calendar_events ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.calendar_events FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: event_management ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.event_management FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: finance_account_checks ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.finance_account_checks FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: finance_accounts ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.finance_accounts FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: finance_projects ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.finance_projects FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: finance_recurring ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.finance_recurring FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: finance_transactions ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.finance_transactions FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_batches ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_batches FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_items ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_items FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_kit_lines ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_kit_lines FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_kits ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_kits FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_sales ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_sales FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_stock_moves ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_stock_moves FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: merch_variants ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.merch_variants FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: note_checklist_items ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.note_checklist_items FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) <> 'none'::text)))));


--
-- Name: notes ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.notes FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text) AND ((visibility = 'shared'::text) OR (created_by = ( SELECT auth.uid() AS uid)))));


--
-- Name: pending_payments ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.pending_payments FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: recordings ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.recordings FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: setlist_songs ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.setlist_songs FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: setlists ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.setlists FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: show_documents ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.show_documents FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: shows ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.shows FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: song_group_notes ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.song_group_notes FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text) AND (public.section_level(workspace_id, 'songs'::text) <> 'none'::text)));


--
-- Name: song_references ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.song_references FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: songs ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.songs FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: split_runs ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.split_runs FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: task_boards ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.task_boards FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: task_buckets ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.task_buckets FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: task_fields ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.task_fields FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: tasks ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.tasks FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: unavailability ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.unavailability FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: workspace_group_members ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.workspace_group_members FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: workspace_groups ws_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_select ON public.workspace_groups FOR SELECT TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) <> 'none'::text)));


--
-- Name: budget_adjustments ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.budget_adjustments FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.budgets p
  WHERE ((p.id = budget_adjustments.budget_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text)))));


--
-- Name: budgets ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.budgets FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: calendar_events ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.calendar_events FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: event_management ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.event_management FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_projects ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.finance_projects FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_recurring ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.finance_recurring FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: finance_transactions ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.finance_transactions FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_batches ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_batches FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_items ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_items FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_kit_lines ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_kit_lines FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_kits ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_kits FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_sales ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_sales FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_stock_moves ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_stock_moves FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: merch_variants ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.merch_variants FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: note_checklist_items ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.note_checklist_items FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.notes p
  WHERE ((p.id = note_checklist_items.note_id) AND public.is_workspace_member(p.workspace_id) AND (public.workspace_access(p.workspace_id) = 'full'::text)))));


--
-- Name: notes ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.notes FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text) AND ((visibility = 'shared'::text) OR (created_by = ( SELECT auth.uid() AS uid))))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text) AND ((visibility = 'shared'::text) OR (created_by = ( SELECT auth.uid() AS uid)))));


--
-- Name: pending_payments ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.pending_payments FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: recordings ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.recordings FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: setlist_songs ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.setlist_songs FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: setlists ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.setlists FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_documents ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.show_documents FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: show_types ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.show_types FOR UPDATE USING ((public.section_level(workspace_id, 'setlists'::text) = 'edit'::text)) WITH CHECK ((public.section_level(workspace_id, 'setlists'::text) = 'edit'::text));


--
-- Name: shows ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.shows FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: song_references ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.song_references FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: songs ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.songs FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: split_runs ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.split_runs FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_boards ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.task_boards FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_buckets ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.task_buckets FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: task_fields ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.task_fields FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: tasks ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.tasks FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: unavailability ws_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_update ON public.unavailability FOR UPDATE TO authenticated USING ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.workspace_access(workspace_id) = 'full'::text)));


--
-- Name: song_duplicate_links ws_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_write ON public.song_duplicate_links FOR INSERT WITH CHECK (((public.section_level(workspace_id, 'songs'::text) = 'edit'::text) AND (EXISTS ( SELECT 1
   FROM public.songs s
  WHERE ((s.id = song_duplicate_links.song_a) AND (s.workspace_id = song_duplicate_links.workspace_id)))) AND (EXISTS ( SELECT 1
   FROM public.songs s
  WHERE ((s.id = song_duplicate_links.song_b) AND (s.workspace_id = song_duplicate_links.workspace_id))))));


--
-- Name: song_group_notes ws_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_write ON public.song_group_notes TO authenticated USING ((public.is_workspace_member(workspace_id) AND ((public.section_level(workspace_id, 'songs'::text) = 'edit'::text) OR public.in_workspace_group(group_id)))) WITH CHECK ((public.is_workspace_member(workspace_id) AND (public.section_level(workspace_id, 'songs'::text) <> 'none'::text) AND ((public.section_level(workspace_id, 'songs'::text) = 'edit'::text) OR public.in_workspace_group(group_id)) AND (EXISTS ( SELECT 1
   FROM public.workspace_groups g
  WHERE ((g.id = song_group_notes.group_id) AND (g.workspace_id = song_group_notes.workspace_id)))) AND (EXISTS ( SELECT 1
   FROM public.songs s
  WHERE ((s.id = song_group_notes.song_id) AND (s.workspace_id = song_group_notes.workspace_id))))));


--
-- Name: song_not_duplicates ws_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ws_write ON public.song_not_duplicates FOR INSERT WITH CHECK (((public.section_level(workspace_id, 'songs'::text) = 'edit'::text) AND (EXISTS ( SELECT 1
   FROM public.songs s
  WHERE ((s.id = song_not_duplicates.song_a) AND (s.workspace_id = song_not_duplicates.workspace_id)))) AND (EXISTS ( SELECT 1
   FROM public.songs s
  WHERE ((s.id = song_not_duplicates.song_b) AND (s.workspace_id = song_not_duplicates.workspace_id))))));


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION accept_workspace_invite(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.accept_workspace_invite(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.accept_workspace_invite(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.accept_workspace_invite(p_token text) TO service_role;


--
-- Name: FUNCTION access_item_exists(ws uuid, sec text, item uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.access_item_exists(ws uuid, sec text, item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.access_item_exists(ws uuid, sec text, item uuid) TO authenticated;
GRANT ALL ON FUNCTION public.access_item_exists(ws uuid, sec text, item uuid) TO service_role;


--
-- Name: FUNCTION add_order_proofs(p_ws uuid, p_sale uuid, p_method text, p_proofs jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.add_order_proofs(p_ws uuid, p_sale uuid, p_method text, p_proofs jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_order_proofs(p_ws uuid, p_sale uuid, p_method text, p_proofs jsonb) TO service_role;


--
-- Name: FUNCTION admin_delete_workspace(p_workspace uuid, p_confirm_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_delete_workspace(p_workspace uuid, p_confirm_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_delete_workspace(p_workspace uuid, p_confirm_name text) TO authenticated;
GRANT ALL ON FUNCTION public.admin_delete_workspace(p_workspace uuid, p_confirm_name text) TO service_role;


--
-- Name: FUNCTION admin_overview(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_overview() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_overview() TO authenticated;
GRANT ALL ON FUNCTION public.admin_overview() TO service_role;


--
-- Name: FUNCTION admin_set_core_features(p_sections text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_core_features(p_sections text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_core_features(p_sections text[]) TO authenticated;
GRANT ALL ON FUNCTION public.admin_set_core_features(p_sections text[]) TO service_role;


--
-- Name: FUNCTION admin_set_today(p_today jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_today(p_today jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_today(p_today jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.admin_set_today(p_today jsonb) TO service_role;


--
-- Name: FUNCTION admin_set_workspace_features(p_workspace uuid, p_features jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_workspace_features(p_workspace uuid, p_features jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_workspace_features(p_workspace uuid, p_features jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.admin_set_workspace_features(p_workspace uuid, p_features jsonb) TO service_role;


--
-- Name: FUNCTION admin_set_workspace_today(p_workspace uuid, p_off text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_set_workspace_today(p_workspace uuid, p_off text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_set_workspace_today(p_workspace uuid, p_off text[]) TO authenticated;
GRANT ALL ON FUNCTION public.admin_set_workspace_today(p_workspace uuid, p_off text[]) TO service_role;


--
-- Name: FUNCTION admin_update_workspace(p_workspace uuid, p_name text, p_plan text, p_status text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_update_workspace(p_workspace uuid, p_name text, p_plan text, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_update_workspace(p_workspace uuid, p_name text, p_plan text, p_status text) TO authenticated;
GRANT ALL ON FUNCTION public.admin_update_workspace(p_workspace uuid, p_name text, p_plan text, p_status text) TO service_role;


--
-- Name: FUNCTION admin_users(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_users() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_users() TO authenticated;
GRANT ALL ON FUNCTION public.admin_users() TO service_role;


--
-- Name: FUNCTION admin_workspaces(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_workspaces() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_workspaces() TO authenticated;
GRANT ALL ON FUNCTION public.admin_workspaces() TO service_role;


--
-- Name: FUNCTION all_sections(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.all_sections() TO authenticated;
GRANT ALL ON FUNCTION public.all_sections() TO service_role;


--
-- Name: FUNCTION apply_access_grants(ws uuid, p_user uuid, p_grants jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apply_access_grants(ws uuid, p_user uuid, p_grants jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_access_grants(ws uuid, p_user uuid, p_grants jsonb) TO service_role;


--
-- Name: FUNCTION approve_all_finance_requests(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.approve_all_finance_requests(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.approve_all_finance_requests(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.approve_all_finance_requests(p_ws uuid) TO service_role;


--
-- Name: FUNCTION approve_finance_request(p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.approve_finance_request(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.approve_finance_request(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.approve_finance_request(p_id uuid) TO service_role;


--
-- Name: FUNCTION approve_merch_kit(p_kit uuid, p_member uuid, p_account uuid, p_amount numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.approve_merch_kit(p_kit uuid, p_member uuid, p_account uuid, p_amount numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.approve_merch_kit(p_kit uuid, p_member uuid, p_account uuid, p_amount numeric) TO authenticated;
GRANT ALL ON FUNCTION public.approve_merch_kit(p_kit uuid, p_member uuid, p_account uuid, p_amount numeric) TO service_role;


--
-- Name: FUNCTION approve_merch_sales(p_ids uuid[], p_member uuid, p_account uuid, p_amount numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.approve_merch_sales(p_ids uuid[], p_member uuid, p_account uuid, p_amount numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.approve_merch_sales(p_ids uuid[], p_member uuid, p_account uuid, p_amount numeric) TO authenticated;
GRANT ALL ON FUNCTION public.approve_merch_sales(p_ids uuid[], p_member uuid, p_account uuid, p_amount numeric) TO service_role;


--
-- Name: FUNCTION calendar_external(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.calendar_external(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.calendar_external(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.calendar_external(p_ws uuid) TO service_role;


--
-- Name: FUNCTION can_manage_access(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_manage_access(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_manage_access(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_manage_access(ws uuid) TO service_role;


--
-- Name: FUNCTION can_manage_member(ws uuid, target uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.can_manage_member(ws uuid, target uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_manage_member(ws uuid, target uuid) TO service_role;


--
-- Name: FUNCTION can_share_item(ws uuid, sec text, item uuid, lvl text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.can_share_item(ws uuid, sec text, item uuid, lvl text) TO authenticated;
GRANT ALL ON FUNCTION public.can_share_item(ws uuid, sec text, item uuid, lvl text) TO service_role;


--
-- Name: FUNCTION check_account_balance(p_ws uuid, p_account uuid, p_bank numeric, p_date date, p_note text, p_adjust boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.check_account_balance(p_ws uuid, p_account uuid, p_bank numeric, p_date date, p_note text, p_adjust boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_account_balance(p_ws uuid, p_account uuid, p_bank numeric, p_date date, p_note text, p_adjust boolean) TO authenticated;
GRANT ALL ON FUNCTION public.check_account_balance(p_ws uuid, p_account uuid, p_bank numeric, p_date date, p_note text, p_adjust boolean) TO service_role;


--
-- Name: FUNCTION clean_access(ws uuid, p_role text, p_sections jsonb, p_grants jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.clean_access(ws uuid, p_role text, p_sections jsonb, p_grants jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.clean_access(ws uuid, p_role text, p_sections jsonb, p_grants jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.clean_access(ws uuid, p_role text, p_sections jsonb, p_grants jsonb) TO service_role;


--
-- Name: FUNCTION close_merch_kit(p_kit uuid, p_counts jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_merch_kit(p_kit uuid, p_counts jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_merch_kit(p_kit uuid, p_counts jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text) TO authenticated;
GRANT ALL ON FUNCTION public.close_merch_kit(p_kit uuid, p_counts jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text) TO service_role;


--
-- Name: FUNCTION confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb) TO service_role;


--
-- Name: FUNCTION core_features_object(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.core_features_object() FROM PUBLIC;
GRANT ALL ON FUNCTION public.core_features_object() TO service_role;


--
-- Name: FUNCTION create_demo_workspace(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_demo_workspace() FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_demo_workspace() TO authenticated;
GRANT ALL ON FUNCTION public.create_demo_workspace() TO service_role;


--
-- Name: FUNCTION create_invite(p_ws uuid, p_role text, p_days integer, p_max integer, p_sections jsonb, p_grants jsonb, p_access_until date); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.create_invite(p_ws uuid, p_role text, p_days integer, p_max integer, p_sections jsonb, p_grants jsonb, p_access_until date) TO authenticated;
GRANT ALL ON FUNCTION public.create_invite(p_ws uuid, p_role text, p_days integer, p_max integer, p_sections jsonb, p_grants jsonb, p_access_until date) TO service_role;


--
-- Name: FUNCTION create_personal_workspace(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_personal_workspace() FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_personal_workspace() TO authenticated;
GRANT ALL ON FUNCTION public.create_personal_workspace() TO service_role;


--
-- Name: FUNCTION create_workspace(p_name text, p_type text, p_kind text, p_color text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_workspace(p_name text, p_type text, p_kind text, p_color text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_workspace(p_name text, p_type text, p_kind text, p_color text) TO authenticated;
GRANT ALL ON FUNCTION public.create_workspace(p_name text, p_type text, p_kind text, p_color text) TO service_role;


--
-- Name: FUNCTION delete_merch_order(p_order uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.delete_merch_order(p_order uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_merch_order(p_order uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_merch_order(p_order uuid) TO service_role;


--
-- Name: FUNCTION delete_merch_sale(p_sale uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.delete_merch_sale(p_sale uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_merch_sale(p_sale uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_merch_sale(p_sale uuid) TO service_role;


--
-- Name: FUNCTION delete_workspace(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.delete_workspace(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_workspace(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_workspace(p_ws uuid) TO service_role;


--
-- Name: FUNCTION drop_group_memberships(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.drop_group_memberships() TO authenticated;
GRANT ALL ON FUNCTION public.drop_group_memberships() TO service_role;


--
-- Name: FUNCTION finance_accounts_limit(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.finance_accounts_limit() TO authenticated;
GRANT ALL ON FUNCTION public.finance_accounts_limit() TO service_role;


--
-- Name: FUNCTION finance_approvals_on(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finance_approvals_on(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_approvals_on(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.finance_approvals_on(ws uuid) TO service_role;


--
-- Name: FUNCTION finance_approver(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finance_approver(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_approver(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.finance_approver(ws uuid) TO service_role;


--
-- Name: FUNCTION finance_audit_row(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finance_audit_row() FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_audit_row() TO service_role;
GRANT ALL ON FUNCTION public.finance_audit_row() TO authenticated;


--
-- Name: FUNCTION finance_history(p_ws uuid, p_limit integer, p_offset integer, p_order text, p_dir text, p_kind text, p_member text, p_account uuid, p_category text, p_tag text, p_project uuid, p_q text, p_q_categories text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finance_history(p_ws uuid, p_limit integer, p_offset integer, p_order text, p_dir text, p_kind text, p_member text, p_account uuid, p_category text, p_tag text, p_project uuid, p_q text, p_q_categories text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_history(p_ws uuid, p_limit integer, p_offset integer, p_order text, p_dir text, p_kind text, p_member text, p_account uuid, p_category text, p_tag text, p_project uuid, p_q text, p_q_categories text[]) TO authenticated;
GRANT ALL ON FUNCTION public.finance_history(p_ws uuid, p_limit integer, p_offset integer, p_order text, p_dir text, p_kind text, p_member text, p_account uuid, p_category text, p_tag text, p_project uuid, p_q text, p_q_categories text[]) TO service_role;


--
-- Name: FUNCTION finance_totals(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.finance_totals(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_totals(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.finance_totals(p_ws uuid) TO service_role;


--
-- Name: FUNCTION finance_transactions_check_account(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.finance_transactions_check_account() TO authenticated;
GRANT ALL ON FUNCTION public.finance_transactions_check_account() TO service_role;


--
-- Name: FUNCTION grant_level(ws uuid, sec text, item uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.grant_level(ws uuid, sec text, item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.grant_level(ws uuid, sec text, item uuid) TO authenticated;
GRANT ALL ON FUNCTION public.grant_level(ws uuid, sec text, item uuid) TO service_role;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO authenticated;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;
GRANT ALL ON FUNCTION public.handle_new_user() TO supabase_auth_admin;


--
-- Name: FUNCTION in_workspace_group(g uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.in_workspace_group(g uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.in_workspace_group(g uuid) TO authenticated;
GRANT ALL ON FUNCTION public.in_workspace_group(g uuid) TO service_role;


--
-- Name: FUNCTION invite_access(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.invite_access(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.invite_access(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.invite_access(p_token text) TO service_role;
GRANT ALL ON FUNCTION public.invite_access(p_token text) TO anon;


--
-- Name: FUNCTION invite_crew(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.invite_crew(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.invite_crew(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.invite_crew(p_token text) TO service_role;
GRANT ALL ON FUNCTION public.invite_crew(p_token text) TO anon;


--
-- Name: FUNCTION invite_my_role(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.invite_my_role(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.invite_my_role(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.invite_my_role(p_token text) TO service_role;


--
-- Name: FUNCTION invite_preview(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.invite_preview(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.invite_preview(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.invite_preview(p_token text) TO service_role;
GRANT ALL ON FUNCTION public.invite_preview(p_token text) TO anon;


--
-- Name: FUNCTION invite_sections(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.invite_sections(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.invite_sections(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.invite_sections(p_token text) TO service_role;
GRANT ALL ON FUNCTION public.invite_sections(p_token text) TO anon;


--
-- Name: FUNCTION is_limited_member(p_role text, p_permissions jsonb); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_limited_member(p_role text, p_permissions jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.is_limited_member(p_role text, p_permissions jsonb) TO service_role;


--
-- Name: FUNCTION is_platform_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_platform_admin() TO authenticated;
GRANT ALL ON FUNCTION public.is_platform_admin() TO service_role;


--
-- Name: FUNCTION is_workspace_admin(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_workspace_admin(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_workspace_admin(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_workspace_admin(ws uuid) TO service_role;


--
-- Name: FUNCTION is_workspace_member(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_workspace_member(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_workspace_member(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_workspace_member(ws uuid) TO service_role;


--
-- Name: FUNCTION item_level(ws uuid, sec text, item uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.item_level(ws uuid, sec text, item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.item_level(ws uuid, sec text, item uuid) TO authenticated;
GRANT ALL ON FUNCTION public.item_level(ws uuid, sec text, item uuid) TO service_role;


--
-- Name: FUNCTION join_with_invite(p_token text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.join_with_invite(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.join_with_invite(p_token text) TO authenticated;
GRANT ALL ON FUNCTION public.join_with_invite(p_token text) TO service_role;


--
-- Name: FUNCTION keep_workspace_features(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.keep_workspace_features() TO authenticated;
GRANT ALL ON FUNCTION public.keep_workspace_features() TO service_role;


--
-- Name: FUNCTION mark_pending_payment_paid(p_id uuid, p_date date, p_ref text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.mark_pending_payment_paid(p_id uuid, p_date date, p_ref text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_pending_payment_paid(p_id uuid, p_date date, p_ref text) TO authenticated;
GRANT ALL ON FUNCTION public.mark_pending_payment_paid(p_id uuid, p_date date, p_ref text) TO service_role;


--
-- Name: FUNCTION member_access_ended(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.member_access_ended(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_access_ended(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.member_access_ended(ws uuid) TO service_role;


--
-- Name: FUNCTION merch_approver(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_approver(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_approver(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_approver(ws uuid) TO service_role;


--
-- Name: FUNCTION merch_can_edit(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_can_edit(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_can_edit(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_can_edit(ws uuid) TO service_role;


--
-- Name: FUNCTION merch_item_in_my_kit(p_item uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_item_in_my_kit(p_item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_item_in_my_kit(p_item uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_item_in_my_kit(p_item uuid) TO service_role;


--
-- Name: FUNCTION merch_kit_mine(p_kit uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_kit_mine(p_kit uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_kit_mine(p_kit uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_kit_mine(p_kit uuid) TO service_role;


--
-- Name: FUNCTION merch_kit_status(p_kit uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_kit_status(p_kit uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_kit_status(p_kit uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_kit_status(p_kit uuid) TO service_role;


--
-- Name: FUNCTION merch_kit_visible(p_kit uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_kit_visible(p_kit uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_kit_visible(p_kit uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_kit_visible(p_kit uuid) TO service_role;


--
-- Name: FUNCTION merch_online_stock(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_online_stock(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_online_stock(p_ws uuid) TO service_role;


--
-- Name: FUNCTION merch_sale_is_mine(p_sale uuid, p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_sale_is_mine(p_sale uuid, p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_sale_is_mine(p_sale uuid, p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_sale_is_mine(p_sale uuid, p_ws uuid) TO service_role;


--
-- Name: FUNCTION merch_sale_open(p_sale uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_sale_open(p_sale uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_sale_open(p_sale uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_sale_open(p_sale uuid) TO service_role;


--
-- Name: FUNCTION merch_scope(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_scope(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_scope(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_scope(ws uuid) TO service_role;


--
-- Name: FUNCTION merch_variant_in_my_kit(p_variant uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merch_variant_in_my_kit(p_variant uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merch_variant_in_my_kit(p_variant uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merch_variant_in_my_kit(p_variant uuid) TO service_role;


--
-- Name: FUNCTION merge_songs(p_keep uuid, p_drop uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.merge_songs(p_keep uuid, p_drop uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.merge_songs(p_keep uuid, p_drop uuid) TO authenticated;
GRANT ALL ON FUNCTION public.merge_songs(p_keep uuid, p_drop uuid) TO service_role;


--
-- Name: FUNCTION move_money(p_ws uuid, p_from_account uuid, p_from_member uuid, p_to_account uuid, p_to_member uuid, p_amount numeric, p_from_desc text, p_to_desc text, p_date date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.move_money(p_ws uuid, p_from_account uuid, p_from_member uuid, p_to_account uuid, p_to_member uuid, p_amount numeric, p_from_desc text, p_to_desc text, p_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.move_money(p_ws uuid, p_from_account uuid, p_from_member uuid, p_to_account uuid, p_to_member uuid, p_amount numeric, p_from_desc text, p_to_desc text, p_date date) TO authenticated;
GRANT ALL ON FUNCTION public.move_money(p_ws uuid, p_from_account uuid, p_from_member uuid, p_to_account uuid, p_to_member uuid, p_amount numeric, p_from_desc text, p_to_desc text, p_date date) TO service_role;


--
-- Name: FUNCTION my_merch_kits(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.my_merch_kits(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_merch_kits(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.my_merch_kits(p_ws uuid) TO service_role;


--
-- Name: FUNCTION notes_guard_visibility(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.notes_guard_visibility() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notes_guard_visibility() TO authenticated;
GRANT ALL ON FUNCTION public.notes_guard_visibility() TO service_role;


--
-- Name: FUNCTION pay_offline_order(p_order uuid, p_method text, p_holder uuid, p_proofs jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pay_offline_order(p_order uuid, p_method text, p_holder uuid, p_proofs jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pay_offline_order(p_order uuid, p_method text, p_holder uuid, p_proofs jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.pay_offline_order(p_order uuid, p_method text, p_holder uuid, p_proofs jsonb) TO service_role;


--
-- Name: FUNCTION read_level(ws uuid, sec text, item uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.read_level(ws uuid, sec text, item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_level(ws uuid, sec text, item uuid) TO authenticated;
GRANT ALL ON FUNCTION public.read_level(ws uuid, sec text, item uuid) TO service_role;


--
-- Name: FUNCTION record_kit_sale(p_kit uuid, p_lines jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_kit_sale(p_kit uuid, p_lines jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_kit_sale(p_kit uuid, p_lines jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text) TO authenticated;
GRANT ALL ON FUNCTION public.record_kit_sale(p_kit uuid, p_lines jsonb, p_cash numeric, p_upi numeric, p_card numeric, p_notes text) TO service_role;


--
-- Name: FUNCTION record_offline_order(p_ws uuid, p_order jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_offline_order(p_ws uuid, p_order jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_offline_order(p_ws uuid, p_order jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.record_offline_order(p_ws uuid, p_order jsonb) TO service_role;


--
-- Name: FUNCTION record_online_order(p_ws uuid, p_order jsonb, p_holder uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.record_online_order(p_ws uuid, p_order jsonb, p_holder uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_online_order(p_ws uuid, p_order jsonb, p_holder uuid) TO service_role;


--
-- Name: FUNCTION remove_member(p_ws uuid, p_user uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.remove_member(p_ws uuid, p_user uuid) TO authenticated;
GRANT ALL ON FUNCTION public.remove_member(p_ws uuid, p_user uuid) TO service_role;


--
-- Name: FUNCTION rename_finance_tag(p_ws uuid, p_old text, p_new text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rename_finance_tag(p_ws uuid, p_old text, p_new text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rename_finance_tag(p_ws uuid, p_old text, p_new text) TO authenticated;
GRANT ALL ON FUNCTION public.rename_finance_tag(p_ws uuid, p_old text, p_new text) TO service_role;


--
-- Name: FUNCTION rename_workspace(p_ws uuid, p_name text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rename_workspace(p_ws uuid, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rename_workspace(p_ws uuid, p_name text) TO authenticated;
GRANT ALL ON FUNCTION public.rename_workspace(p_ws uuid, p_name text) TO service_role;


--
-- Name: FUNCTION reopen_merch_kit(p_kit uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reopen_merch_kit(p_kit uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reopen_merch_kit(p_kit uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reopen_merch_kit(p_kit uuid) TO service_role;


--
-- Name: FUNCTION reset_demo_workspace(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reset_demo_workspace(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reset_demo_workspace(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reset_demo_workspace(p_ws uuid) TO service_role;


--
-- Name: FUNCTION revoke_workspace_invite(p_invite uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.revoke_workspace_invite(p_invite uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.revoke_workspace_invite(p_invite uuid) TO authenticated;
GRANT ALL ON FUNCTION public.revoke_workspace_invite(p_invite uuid) TO service_role;


--
-- Name: FUNCTION rls_auto_enable(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO authenticated;
GRANT ALL ON FUNCTION public.rls_auto_enable() TO service_role;


--
-- Name: FUNCTION save_device_push_token(p_token text, p_platform text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_device_push_token(p_token text, p_platform text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_device_push_token(p_token text, p_platform text) TO authenticated;
GRANT ALL ON FUNCTION public.save_device_push_token(p_token text, p_platform text) TO service_role;


--
-- Name: FUNCTION save_push_subscription(p_endpoint text, p_p256dh text, p_auth text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) TO authenticated;
GRANT ALL ON FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) TO service_role;


--
-- Name: FUNCTION section_level(ws uuid, sec text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.section_level(ws uuid, sec text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.section_level(ws uuid, sec text) TO authenticated;
GRANT ALL ON FUNCTION public.section_level(ws uuid, sec text) TO service_role;


--
-- Name: FUNCTION section_scope(ws uuid, sec text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.section_scope(ws uuid, sec text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.section_scope(ws uuid, sec text) TO authenticated;
GRANT ALL ON FUNCTION public.section_scope(ws uuid, sec text) TO service_role;


--
-- Name: FUNCTION seed_demo_workspace(ws uuid, me uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.seed_demo_workspace(ws uuid, me uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.seed_demo_workspace(ws uuid, me uuid) TO service_role;


--
-- Name: FUNCTION set_finance_settings(p_ws uuid, p_settings jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_finance_settings(p_ws uuid, p_settings jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_finance_settings(p_ws uuid, p_settings jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.set_finance_settings(p_ws uuid, p_settings jsonb) TO service_role;


--
-- Name: FUNCTION set_member_access(p_ws uuid, p_user uuid, p_sections jsonb, p_access_until date, p_grants jsonb, p_access_manager boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_member_access(p_ws uuid, p_user uuid, p_sections jsonb, p_access_until date, p_grants jsonb, p_access_manager boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_member_access(p_ws uuid, p_user uuid, p_sections jsonb, p_access_until date, p_grants jsonb, p_access_manager boolean) TO authenticated;
GRANT ALL ON FUNCTION public.set_member_access(p_ws uuid, p_user uuid, p_sections jsonb, p_access_until date, p_grants jsonb, p_access_manager boolean) TO service_role;


--
-- Name: FUNCTION set_member_role(p_ws uuid, p_user uuid, p_role text); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.set_member_role(p_ws uuid, p_user uuid, p_role text) TO authenticated;
GRANT ALL ON FUNCTION public.set_member_role(p_ws uuid, p_user uuid, p_role text) TO service_role;


--
-- Name: FUNCTION set_offline_order_status(p_order uuid, p_status text, p_tracking text, p_reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_offline_order_status(p_order uuid, p_status text, p_tracking text, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_offline_order_status(p_order uuid, p_status text, p_tracking text, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.set_offline_order_status(p_order uuid, p_status text, p_tracking text, p_reason text) TO service_role;


--
-- Name: FUNCTION set_online_order_status(p_ws uuid, p_website_order_id text, p_status text, p_tracking text, p_reason text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_online_order_status(p_ws uuid, p_website_order_id text, p_status text, p_tracking text, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_online_order_status(p_ws uuid, p_website_order_id text, p_status text, p_tracking text, p_reason text) TO service_role;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: FUNCTION shares_workspace_with(other uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.shares_workspace_with(other uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.shares_workspace_with(other uuid) TO authenticated;
GRANT ALL ON FUNCTION public.shares_workspace_with(other uuid) TO service_role;


--
-- Name: FUNCTION task_check_assignees(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.task_check_assignees() FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_check_assignees() TO authenticated;
GRANT ALL ON FUNCTION public.task_check_assignees() TO service_role;


--
-- Name: FUNCTION task_check_bucket(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.task_check_bucket() FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_check_bucket() TO authenticated;
GRANT ALL ON FUNCTION public.task_check_bucket() TO service_role;


--
-- Name: FUNCTION task_set_workspace_from_parent(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.task_set_workspace_from_parent() FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_set_workspace_from_parent() TO authenticated;
GRANT ALL ON FUNCTION public.task_set_workspace_from_parent() TO service_role;


--
-- Name: FUNCTION task_touch_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.task_touch_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_touch_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.task_touch_updated_at() TO service_role;


--
-- Name: FUNCTION today_card_ids(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.today_card_ids() TO authenticated;
GRANT ALL ON FUNCTION public.today_card_ids() TO service_role;


--
-- Name: FUNCTION today_config(p_ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.today_config(p_ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.today_config(p_ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.today_config(p_ws uuid) TO service_role;


--
-- Name: FUNCTION transfer_workspace_ownership(p_ws uuid, p_new_owner uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.transfer_workspace_ownership(p_ws uuid, p_new_owner uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.transfer_workspace_ownership(p_ws uuid, p_new_owner uuid) TO authenticated;
GRANT ALL ON FUNCTION public.transfer_workspace_ownership(p_ws uuid, p_new_owner uuid) TO service_role;


--
-- Name: FUNCTION undo_kit_sale(p_sale uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.undo_kit_sale(p_sale uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.undo_kit_sale(p_sale uuid) TO authenticated;
GRANT ALL ON FUNCTION public.undo_kit_sale(p_sale uuid) TO service_role;


--
-- Name: FUNCTION undo_split(p_run uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.undo_split(p_run uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.undo_split(p_run uuid) TO authenticated;
GRANT ALL ON FUNCTION public.undo_split(p_run uuid) TO service_role;


--
-- Name: FUNCTION update_kit_sale(p_sale uuid, p_amount numeric, p_method text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.update_kit_sale(p_sale uuid, p_amount numeric, p_method text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_kit_sale(p_sale uuid, p_amount numeric, p_method text) TO authenticated;
GRANT ALL ON FUNCTION public.update_kit_sale(p_sale uuid, p_amount numeric, p_method text) TO service_role;


--
-- Name: FUNCTION update_offline_order(p_order uuid, p_details jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.update_offline_order(p_order uuid, p_details jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_offline_order(p_order uuid, p_details jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.update_offline_order(p_order uuid, p_details jsonb) TO service_role;


--
-- Name: FUNCTION update_workspace_details(p_ws uuid, p_name text, p_kind text, p_description text, p_color text, p_avatar_url text, p_clear_avatar boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.update_workspace_details(p_ws uuid, p_name text, p_kind text, p_description text, p_color text, p_avatar_url text, p_clear_avatar boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_workspace_details(p_ws uuid, p_name text, p_kind text, p_description text, p_color text, p_avatar_url text, p_clear_avatar boolean) TO authenticated;
GRANT ALL ON FUNCTION public.update_workspace_details(p_ws uuid, p_name text, p_kind text, p_description text, p_color text, p_avatar_url text, p_clear_avatar boolean) TO service_role;


--
-- Name: FUNCTION workspace_access(ws uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.workspace_access(ws uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.workspace_access(ws uuid) TO authenticated;
GRANT ALL ON FUNCTION public.workspace_access(ws uuid) TO service_role;


--
-- Name: FUNCTION workspace_attention(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.workspace_attention() FROM PUBLIC;
GRANT ALL ON FUNCTION public.workspace_attention() TO authenticated;
GRANT ALL ON FUNCTION public.workspace_attention() TO service_role;


--
-- Name: FUNCTION workspace_feature_on(ws uuid, sec text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.workspace_feature_on(ws uuid, sec text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.workspace_feature_on(ws uuid, sec text) TO authenticated;
GRANT ALL ON FUNCTION public.workspace_feature_on(ws uuid, sec text) TO service_role;


--
-- Name: FUNCTION write_ok(ws uuid, sec text, item uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.write_ok(ws uuid, sec text, item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_ok(ws uuid, sec text, item uuid) TO authenticated;
GRANT ALL ON FUNCTION public.write_ok(ws uuid, sec text, item uuid) TO service_role;


--
-- Name: TABLE access_grants; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.access_grants TO anon;
GRANT ALL ON TABLE public.access_grants TO authenticated;
GRANT ALL ON TABLE public.access_grants TO service_role;


--
-- Name: TABLE announcements; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.announcements TO anon;
GRANT ALL ON TABLE public.announcements TO authenticated;
GRANT ALL ON TABLE public.announcements TO service_role;


--
-- Name: TABLE budget_adjustments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.budget_adjustments TO anon;
GRANT ALL ON TABLE public.budget_adjustments TO authenticated;
GRANT ALL ON TABLE public.budget_adjustments TO service_role;


--
-- Name: TABLE budgets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.budgets TO anon;
GRANT ALL ON TABLE public.budgets TO authenticated;
GRANT ALL ON TABLE public.budgets TO service_role;


--
-- Name: TABLE calendar_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.calendar_events TO anon;
GRANT ALL ON TABLE public.calendar_events TO authenticated;
GRANT ALL ON TABLE public.calendar_events TO service_role;


--
-- Name: TABLE device_push_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.device_push_tokens TO authenticated;
GRANT ALL ON TABLE public.device_push_tokens TO service_role;


--
-- Name: TABLE event_management; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.event_management TO anon;
GRANT ALL ON TABLE public.event_management TO authenticated;
GRANT ALL ON TABLE public.event_management TO service_role;


--
-- Name: TABLE finance_account_checks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.finance_account_checks TO authenticated;
GRANT ALL ON TABLE public.finance_account_checks TO service_role;


--
-- Name: TABLE finance_accounts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.finance_accounts TO authenticated;
GRANT ALL ON TABLE public.finance_accounts TO service_role;


--
-- Name: TABLE finance_audit; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.finance_audit TO authenticated;
GRANT ALL ON TABLE public.finance_audit TO service_role;


--
-- Name: SEQUENCE finance_audit_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.finance_audit_id_seq TO anon;
GRANT ALL ON SEQUENCE public.finance_audit_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.finance_audit_id_seq TO service_role;


--
-- Name: TABLE finance_projects; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.finance_projects TO authenticated;
GRANT ALL ON TABLE public.finance_projects TO service_role;


--
-- Name: TABLE finance_recurring; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.finance_recurring TO authenticated;
GRANT ALL ON TABLE public.finance_recurring TO service_role;


--
-- Name: TABLE finance_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.finance_requests TO authenticated;
GRANT ALL ON TABLE public.finance_requests TO service_role;


--
-- Name: TABLE finance_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.finance_transactions TO anon;
GRANT ALL ON TABLE public.finance_transactions TO authenticated;
GRANT ALL ON TABLE public.finance_transactions TO service_role;


--
-- Name: TABLE merch_batches; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_batches TO authenticated;
GRANT ALL ON TABLE public.merch_batches TO service_role;


--
-- Name: TABLE merch_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_items TO authenticated;
GRANT ALL ON TABLE public.merch_items TO service_role;


--
-- Name: TABLE merch_kit_lines; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_kit_lines TO authenticated;
GRANT ALL ON TABLE public.merch_kit_lines TO service_role;


--
-- Name: TABLE merch_kits; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_kits TO authenticated;
GRANT ALL ON TABLE public.merch_kits TO service_role;


--
-- Name: TABLE merch_online_orders; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_online_orders TO authenticated;
GRANT ALL ON TABLE public.merch_online_orders TO service_role;


--
-- Name: TABLE merch_payment_proofs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_payment_proofs TO anon;
GRANT ALL ON TABLE public.merch_payment_proofs TO authenticated;
GRANT ALL ON TABLE public.merch_payment_proofs TO service_role;


--
-- Name: TABLE merch_sales; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_sales TO authenticated;
GRANT ALL ON TABLE public.merch_sales TO service_role;


--
-- Name: TABLE merch_stock_moves; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_stock_moves TO authenticated;
GRANT ALL ON TABLE public.merch_stock_moves TO service_role;


--
-- Name: TABLE merch_variants; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.merch_variants TO authenticated;
GRANT ALL ON TABLE public.merch_variants TO service_role;


--
-- Name: TABLE note_checklist_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.note_checklist_items TO anon;
GRANT ALL ON TABLE public.note_checklist_items TO authenticated;
GRANT ALL ON TABLE public.note_checklist_items TO service_role;


--
-- Name: TABLE notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.notes TO anon;
GRANT ALL ON TABLE public.notes TO authenticated;
GRANT ALL ON TABLE public.notes TO service_role;


--
-- Name: TABLE notifications; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;


--
-- Name: COLUMN notifications.recipient_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(recipient_id) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.sender_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(sender_id) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.title; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(title) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.body; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(body) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.link; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(link) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.type; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(type) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.read_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(read_at) ON TABLE public.notifications TO authenticated;


--
-- Name: COLUMN notifications.workspace_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(workspace_id) ON TABLE public.notifications TO authenticated;


--
-- Name: TABLE pending_payments; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.pending_payments TO anon;
GRANT ALL ON TABLE public.pending_payments TO authenticated;
GRANT ALL ON TABLE public.pending_payments TO service_role;


--
-- Name: TABLE plan_features; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.plan_features TO anon;
GRANT ALL ON TABLE public.plan_features TO authenticated;
GRANT ALL ON TABLE public.plan_features TO service_role;


--
-- Name: TABLE platform_admins; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.platform_admins TO anon;
GRANT ALL ON TABLE public.platform_admins TO authenticated;
GRANT ALL ON TABLE public.platform_admins TO service_role;


--
-- Name: TABLE platform_settings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.platform_settings TO anon;
GRANT ALL ON TABLE public.platform_settings TO authenticated;
GRANT ALL ON TABLE public.platform_settings TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.profiles TO anon;
GRANT ALL ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;


--
-- Name: TABLE push_subscriptions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;


--
-- Name: TABLE recordings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.recordings TO anon;
GRANT ALL ON TABLE public.recordings TO authenticated;
GRANT ALL ON TABLE public.recordings TO service_role;


--
-- Name: TABLE setlist_songs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.setlist_songs TO anon;
GRANT ALL ON TABLE public.setlist_songs TO authenticated;
GRANT ALL ON TABLE public.setlist_songs TO service_role;


--
-- Name: TABLE setlists; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.setlists TO anon;
GRANT ALL ON TABLE public.setlists TO authenticated;
GRANT ALL ON TABLE public.setlists TO service_role;


--
-- Name: TABLE show_documents; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.show_documents TO anon;
GRANT ALL ON TABLE public.show_documents TO authenticated;
GRANT ALL ON TABLE public.show_documents TO service_role;


--
-- Name: TABLE show_types; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.show_types TO anon;
GRANT ALL ON TABLE public.show_types TO authenticated;
GRANT ALL ON TABLE public.show_types TO service_role;


--
-- Name: TABLE shows; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.shows TO anon;
GRANT ALL ON TABLE public.shows TO authenticated;
GRANT ALL ON TABLE public.shows TO service_role;


--
-- Name: TABLE song_duplicate_links; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.song_duplicate_links TO anon;
GRANT ALL ON TABLE public.song_duplicate_links TO authenticated;
GRANT ALL ON TABLE public.song_duplicate_links TO service_role;


--
-- Name: TABLE song_group_notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.song_group_notes TO authenticated;
GRANT ALL ON TABLE public.song_group_notes TO service_role;


--
-- Name: TABLE song_not_duplicates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.song_not_duplicates TO anon;
GRANT ALL ON TABLE public.song_not_duplicates TO authenticated;
GRANT ALL ON TABLE public.song_not_duplicates TO service_role;


--
-- Name: TABLE song_references; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.song_references TO authenticated;
GRANT ALL ON TABLE public.song_references TO service_role;


--
-- Name: TABLE songs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.songs TO anon;
GRANT ALL ON TABLE public.songs TO authenticated;
GRANT ALL ON TABLE public.songs TO service_role;


--
-- Name: TABLE split_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.split_runs TO anon;
GRANT ALL ON TABLE public.split_runs TO authenticated;
GRANT ALL ON TABLE public.split_runs TO service_role;


--
-- Name: TABLE task_boards; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_boards TO authenticated;
GRANT ALL ON TABLE public.task_boards TO service_role;


--
-- Name: TABLE task_buckets; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_buckets TO authenticated;
GRANT ALL ON TABLE public.task_buckets TO service_role;


--
-- Name: TABLE task_fields; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.task_fields TO authenticated;
GRANT ALL ON TABLE public.task_fields TO service_role;


--
-- Name: TABLE tasks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.tasks TO authenticated;
GRANT ALL ON TABLE public.tasks TO service_role;


--
-- Name: TABLE unavailability; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.unavailability TO anon;
GRANT ALL ON TABLE public.unavailability TO authenticated;
GRANT ALL ON TABLE public.unavailability TO service_role;


--
-- Name: TABLE workspace_group_members; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.workspace_group_members TO authenticated;
GRANT ALL ON TABLE public.workspace_group_members TO service_role;


--
-- Name: TABLE workspace_groups; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.workspace_groups TO authenticated;
GRANT ALL ON TABLE public.workspace_groups TO service_role;


--
-- Name: TABLE workspace_invite_uses; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.workspace_invite_uses TO service_role;


--
-- Name: TABLE workspace_invites; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.workspace_invites TO anon;
GRANT ALL ON TABLE public.workspace_invites TO authenticated;
GRANT ALL ON TABLE public.workspace_invites TO service_role;


--
-- Name: TABLE workspace_members; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.workspace_members TO anon;
GRANT ALL ON TABLE public.workspace_members TO authenticated;
GRANT ALL ON TABLE public.workspace_members TO service_role;


--
-- Name: TABLE workspaces; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.workspaces TO anon;
GRANT ALL ON TABLE public.workspaces TO authenticated;
GRANT ALL ON TABLE public.workspaces TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- PostgreSQL database dump complete
--
