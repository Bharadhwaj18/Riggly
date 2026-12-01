-- Undo a split: while none of its payments have been paid, a split can be taken back so a missed expense
-- can be added and the show split again.
-- 1. Each split's "keeps own share" entries and "owes" payments now carry the split they came from.
-- 2. Existing splits are linked up from what they recorded.
-- 3. undo_split removes the split in one step: its unpaid payments, its own-share entries, the history
--    record, and the shows go back to unsplit.
-- Safe to re-run.

begin;

alter table public.finance_transactions add column if not exists split_run_id uuid;
alter table public.pending_payments add column if not exists split_run_id uuid;
create index if not exists finance_transactions_split_run_idx on public.finance_transactions (split_run_id) where split_run_id is not null;
create index if not exists pending_payments_split_run_idx on public.pending_payments (split_run_id) where split_run_id is not null;

-- Payments: each split recorded the id of every payment it created.
update public.pending_payments pp
set split_run_id = r.id
from public.split_runs r, jsonb_array_elements(r.payments) p
where pp.split_run_id is null
  and p->>'kind' = 'transfer'
  and p->>'pendingId' = pp.id::text;

-- Own-share entries: same person, same amount, saved within a couple of minutes of the split.
update public.finance_transactions t
set split_run_id = r.id
from public.split_runs r, jsonb_array_elements(r.payments) p
where t.split_run_id is null
  and t.workspace_id = r.workspace_id
  and t.category = 'split'
  and p->>'kind' = 'self'
  and t.member_id::text = p->>'from'
  and t.amount = -(p->>'amount')::numeric
  and abs(extract(epoch from (t.created_at - r.created_at))) < 120;

create or replace function public.undo_split(p_run uuid) returns void
language plpgsql security definer set search_path = public as $fn$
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
  -- Only the latest split of a show can be undone, or an older one would unlock a show a newer split covers.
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
end $fn$;

revoke all on function public.undo_split(uuid) from public, anon;
grant execute on function public.undo_split(uuid) to authenticated;

commit;
