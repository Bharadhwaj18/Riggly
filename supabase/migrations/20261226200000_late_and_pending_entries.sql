-- A show that's already been split can still get entries; they go to the Band Fund. This lets entries waiting for
-- approval through too. Only paid-from-pocket ones are still refused: nothing would pay them back.
begin;
set local lock_timeout = '5s';

create or replace function public.approve_all_finance_requests(p_ws uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r record;
  n integer := 0;
begin
  if not public.finance_approver(p_ws) then raise exception 'Only an admin or treasurer can approve entries'; end if;
  for r in select id, show_id, category from public.finance_requests where workspace_id = p_ws and account_id is null order by created_at loop
    if r.category = 'reimbursement' and r.show_id is not null and exists (select 1 from public.shows s where s.id = r.show_id and s.split_at is not null) then
      continue;
    end if;
    perform public.approve_finance_request(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.approve_finance_request(p_id uuid) RETURNS uuid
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
  if r.category = 'reimbursement' and r.show_id is not null and exists (select 1 from public.shows s where s.id = r.show_id and s.split_at is not null) then
    raise exception 'That show is already split, so nobody would be paid back. Ask for it to be added as another kind.';
  end if;

  insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, show_id, budget_id, project_id, tags, date, recorded_by)
  values (r.workspace_id,
          case when r.account_id is null then coalesce(r.member_id, r.submitted_by) end,
          r.account_id, r.amount, r.description, r.category, r.show_id, r.budget_id, r.project_id, r.tags, r.date, r.submitted_by)
  returning id into new_id;

  delete from public.finance_requests where id = p_id;
  return new_id;
end $$;


-- Payments that haven't happened yet: things the band still has to pay (minus) or is still owed (plus). They live apart
-- from the real entries, so no balance or total counts them. When a show is split, what's still to be paid for it is
-- set aside first. Marking one paid turns it into a real entry.
create table if not exists public.pending_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  -- Who will pay it, or will receive it.
  member_id uuid references auth.users(id) on delete set null,
  account_id uuid,
  amount numeric(12,2) not null check (amount <> 0),
  description text not null check (char_length(description) between 1 and 300),
  category text check (char_length(category) between 1 and 40 and category not in ('reimbursement', 'split', 'balance_reimbursement', 'transfer', 'correction')),
  show_id uuid,
  budget_id uuid,
  project_id uuid,
  tags text[] not null default '{}',
  -- When it's due.
  date date not null default current_date,
  -- Since when it has counted for its show; it starts again if it's moved to another show.
  created_at timestamptz not null default now(),
  constraint pending_entries_one_holder check (not (member_id is not null and account_id is not null)),
  constraint pending_entries_show_fkey foreign key (show_id, workspace_id) references public.shows(id, workspace_id) on delete set null (show_id),
  constraint pending_entries_account_fkey foreign key (account_id, workspace_id) references public.finance_accounts(id, workspace_id) on delete set null (account_id),
  constraint pending_entries_budget_fkey foreign key (budget_id, workspace_id) references public.budgets(id, workspace_id) on delete set null (budget_id),
  constraint pending_entries_project_fkey foreign key (project_id, workspace_id) references public.finance_projects(id, workspace_id) on delete set null (project_id)
);
create index if not exists pending_entries_ws_idx on public.pending_entries (workspace_id);
create index if not exists pending_entries_show_idx on public.pending_entries (show_id) where show_id is not null;

alter table public.pending_entries enable row level security;
revoke all on public.pending_entries from anon;
grant select, insert, update, delete on public.pending_entries to authenticated, service_role;

drop policy if exists pe_select on public.pending_entries;
create policy pe_select on public.pending_entries for select to authenticated using (
  workspace_id in (select public.my_open_workspaces())
  and (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', project_id) <> 'none' or public.read_level(workspace_id, 'finance', budget_id) <> 'none'));
drop policy if exists pe_insert on public.pending_entries;
create policy pe_insert on public.pending_entries for insert to authenticated with check (
  public.is_workspace_member(workspace_id) and public.workspace_access(workspace_id) = 'full' and public.section_level(workspace_id, 'finance') = 'edit'
  and created_by = (select auth.uid()));
-- With treasurer approval on, only your own, or any of them for an admin or treasurer.
drop policy if exists pe_update on public.pending_entries;
create policy pe_update on public.pending_entries for update to authenticated using (
  public.is_workspace_member(workspace_id) and public.workspace_access(workspace_id) = 'full' and public.section_level(workspace_id, 'finance') = 'edit'
  and (not public.finance_approvals_on(workspace_id) or created_by = (select auth.uid()) or public.finance_approver(workspace_id)))
  with check (public.is_workspace_member(workspace_id) and public.workspace_access(workspace_id) = 'full' and public.section_level(workspace_id, 'finance') = 'edit');
drop policy if exists pe_delete on public.pending_entries;
create policy pe_delete on public.pending_entries for delete to authenticated using (
  public.is_workspace_member(workspace_id) and public.workspace_access(workspace_id) = 'full' and public.section_level(workspace_id, 'finance') = 'edit'
  and (not public.finance_approvals_on(workspace_id) or created_by = (select auth.uid()) or public.finance_approver(workspace_id)));

create or replace function public.pending_entries_moved_show() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.show_id is distinct from old.show_id then new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists pending_entries_moved_show on public.pending_entries;
create trigger pending_entries_moved_show before update on public.pending_entries for each row execute function public.pending_entries_moved_show();
drop trigger if exists pending_entries_audit on public.pending_entries;
create trigger pending_entries_audit after insert or delete or update on public.pending_entries for each row execute function public.finance_audit_row();

-- On a payment that used to be pending: since when. A split after that moment already set it aside.
alter table public.finance_transactions add column if not exists pending_since timestamptz;

-- Marks one paid (or received): it stops being pending and becomes a real entry, in one step, so it can't happen twice.
-- Runs as the person asking, so the usual rules for adding an entry apply.
create or replace function public.settle_pending_entry(p_id uuid, p_date date default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare e public.pending_entries%rowtype; new_id uuid;
begin
  select * into e from public.pending_entries where id = p_id;
  if e.id is null then raise exception 'That payment isn’t pending any more.'; end if;
  if (e.account_id is not null or public.finance_approvals_on(e.workspace_id)) and not public.finance_approver(e.workspace_id) then
    raise exception 'Only an admin or treasurer can mark this one as paid.';
  end if;
  delete from public.pending_entries where id = p_id returning * into e;
  if e.id is null then raise exception 'You can’t change this payment, or it isn’t pending any more.'; end if;
  insert into public.finance_transactions (workspace_id, member_id, account_id, amount, description, category, show_id, budget_id, project_id, tags, date, recorded_by, pending_since)
  values (e.workspace_id, case when e.account_id is null then coalesce(e.member_id, auth.uid()) end, e.account_id, e.amount, e.description, e.category, e.show_id, e.budget_id, e.project_id, e.tags,
          coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date), auth.uid(), case when e.amount < 0 then e.created_at end)
  returning id into new_id;
  return new_id;
end $$;

-- The other way: an entry that was logged but hasn't actually been paid yet.
create or replace function public.make_entry_pending(p_id uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare t public.finance_transactions%rowtype; new_id uuid;
begin
  select * into t from public.finance_transactions where id = p_id;
  if t.id is null then raise exception 'That entry is no longer there.'; end if;
  if t.transfer_id is not null or t.split_run_id is not null or t.category in ('reimbursement', 'split', 'balance_reimbursement', 'transfer', 'correction') then
    raise exception 'This kind of entry can’t be pending.';
  end if;
  if t.amount > 0 and t.show_id is not null and exists (select 1 from public.shows s where s.id = t.show_id and s.split_at >= t.created_at) then
    raise exception 'This money has already been shared out in a split, so it can’t go back to pending.';
  end if;
  if exists (select 1 from public.merch_sales where finance_transaction_id = p_id) or exists (select 1 from public.merch_kits where finance_transaction_id = p_id)
     or exists (select 1 from public.merch_batches where finance_transaction_id = p_id) then
    raise exception 'This entry belongs to Merch, so change it there.';
  end if;
  delete from public.finance_transactions where id = p_id returning * into t;
  if t.id is null then raise exception 'You can’t change this entry.'; end if;
  insert into public.pending_entries (workspace_id, created_by, member_id, account_id, amount, description, category, show_id, budget_id, project_id, tags, date, created_at)
  values (t.workspace_id, auth.uid(), t.member_id, t.account_id, t.amount, t.description, t.category, t.show_id, t.budget_id, t.project_id, t.tags, t.date, coalesce(t.pending_since, t.created_at))
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.pending_entries_moved_show() from public, anon, authenticated;
revoke all on function public.settle_pending_entry(uuid, date) from public, anon;
revoke all on function public.make_entry_pending(uuid) from public, anon;
grant execute on function public.settle_pending_entry(uuid, date) to authenticated, service_role;
grant execute on function public.make_entry_pending(uuid) to authenticated, service_role;

-- A split counts what's still to be paid for its shows, so its safety check has to as well.
create or replace function public.confirm_split(p_ws uuid, p_run uuid, p_shows jsonb, p_payments jsonb, p_record jsonb) RETURNS void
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
           coalesce((select sum(t.amount) from public.finance_transactions t where t.show_id = sh.id), 0)
             + coalesce((select sum(e.amount) from public.pending_entries e where e.show_id = sh.id and e.amount < 0), 0) as now_net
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

commit;
