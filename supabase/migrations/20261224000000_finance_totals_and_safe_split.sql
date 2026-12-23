-- Money that stays right at any size, and a split that can't half-finish.
--
-- finance_totals    adds everything up in the database: balances, fund money, accounts, shows, projects, tags.
--                   The website and app used to load every entry and add them up themselves, which goes wrong
--                   without any error once a workspace has more entries than one request returns (1,000).
-- finance_history   one page of the ledger, filtered, with the balance after each entry.
-- confirm_split     saves a whole split or none of it, and refuses a show that's already split or has changed.
-- The first two run as the person asking, so row-level security decides what they can add up.
-- Safe to re-run.

begin;

create index if not exists finance_transactions_ws_created_idx on public.finance_transactions (workspace_id, created_at desc, id desc);
create index if not exists finance_transactions_ws_date_idx on public.finance_transactions (workspace_id, date desc, created_at desc, id desc);

-- ---- Totals ----------------------------------------------------------------------------------------------------------
create or replace function public.finance_totals(p_ws uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with t as materialized (
    select member_id, account_id, show_id, project_id, category, amount, tags
      from public.finance_transactions where workspace_id = p_ws
  )
  select jsonb_build_object(
    'count', (select count(*) from t),
    -- What each person holds. Money paid from someone's own pocket (reimbursement) was never the band's.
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

-- ---- One page of the ledger --------------------------------------------------------------------------------------------
-- p_member       a member's id, or 'none' for entries that belong to nobody
-- p_kind         'show' or 'general'
-- p_dir          'in' or 'out'
-- p_q            searched in the description, show title and tags; p_q_categories adds categories whose name matched
--                ('' for entries with no category)
-- p_order        'recorded' (newest entered first) or 'date' (newest dated first)
create or replace function public.finance_history(
  p_ws uuid, p_limit integer default 100, p_offset integer default 0, p_order text default 'recorded',
  p_dir text default null, p_kind text default null, p_member text default null, p_account uuid default null,
  p_category text default null, p_tag text default null, p_project uuid default null,
  p_q text default null, p_q_categories text[] default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with running as materialized (
    -- The balance after each entry, in the order they were entered. Worked out before filtering, so a filtered list
    -- still shows the real balance at that moment.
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
    -- Moves and corrections shift money between places; they aren't money in or out.
    'money_in', coalesce((select sum(amount) from hit where amount > 0 and coalesce(account_id, member_id) is not null
                           and coalesce(category, '') not in ('reimbursement', 'transfer', 'correction')), 0),
    'money_out', coalesce((select -sum(amount) from hit where amount < 0 and coalesce(account_id, member_id) is not null
                            and coalesce(category, '') not in ('reimbursement', 'transfer', 'correction')), 0)
  )
$$;

-- ---- Confirming a split --------------------------------------------------------------------------------------------------
-- p_shows     [{id, title, net}]  net = what the show came to when the split was worked out
-- p_payments  [{id, from_member | from_account, to_member, amount, description}]  from = to means keeping your own share
-- p_record    the split's history record: {band_pct, total_net, total_band_fund, shows, payments, report}
create or replace function public.confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb)
returns void language plpgsql security definer set search_path = public as $$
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
      -- Keeping your own share: nothing changes hands, so it counts straight away.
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

revoke all on function public.finance_totals(uuid) from public, anon;
revoke all on function public.finance_history(uuid, integer, integer, text, text, text, text, uuid, text, text, uuid, text, text[]) from public, anon;
revoke all on function public.confirm_split(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.finance_totals(uuid) to authenticated;
grant execute on function public.finance_history(uuid, integer, integer, text, text, text, text, uuid, text, text, uuid, text, text[]) to authenticated;
grant execute on function public.confirm_split(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

commit;

notify pgrst, 'reload schema';
