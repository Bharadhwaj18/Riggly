-- The rules for who can read what checked your membership, the band's status and your section again for every row, about
-- 17 lookups a row. Loading one song list took 5,000 lookups, and a long Finance page over a second. The answer is the
-- same for every row of a band, so it is now worked out once per request.
-- Nobody sees more or less than before: anyone without the whole section still goes through the same item-by-item check.
-- Safe to re-run.

begin;
set local lock_timeout = '5s';

-- Bands I'm in that aren't blocked.
create or replace function public.my_open_workspaces()
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.workspace_id from public.workspace_members m
   where m.user_id = auth.uid() and public.workspace_access(m.workspace_id) <> 'none'
$$;

-- Bands where I can see all of a section, rather than none of it or only what's shared with me.
create or replace function public.my_readable_workspaces(sec text)
returns setof uuid language sql stable security definer set search_path = public as $$
  select m.workspace_id from public.workspace_members m
   where m.user_id = auth.uid() and public.section_scope(m.workspace_id, sec) in ('view', 'edit')
$$;

revoke all on function public.my_open_workspaces() from public, anon;
revoke all on function public.my_readable_workspaces(text) from public, anon;
grant execute on function public.my_open_workspaces() to authenticated, service_role;
grant execute on function public.my_readable_workspaces(text) to authenticated, service_role;

alter policy ws_select on public.budgets using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.calendar_events using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.event_management using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.finance_account_checks using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.finance_accounts using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.finance_projects using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.finance_recurring using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.finance_transactions using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_batches using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_items using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_kit_lines using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_kits using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_sales using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_stock_moves using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.merch_variants using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.notes using (workspace_id in (select public.my_open_workspaces()) and (visibility = 'shared' or created_by = (select auth.uid())));
alter policy ws_select on public.pending_payments using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.recordings using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.setlist_songs using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.setlists using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.show_documents using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.shows using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.song_group_notes using (workspace_id in (select public.my_open_workspaces()) and public.section_level(workspace_id, 'songs') <> 'none');
alter policy ws_select on public.song_references using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.songs using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.split_runs using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.task_boards using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.task_buckets using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.task_fields using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.tasks using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.unavailability using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.workspace_group_members using (workspace_id in (select public.my_open_workspaces()));
alter policy ws_select on public.workspace_groups using (workspace_id in (select public.my_open_workspaces()));

alter policy ws_section_read on public.budgets using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', id) <> 'none');
alter policy ws_section_read on public.calendar_events using (workspace_id in (select public.my_readable_workspaces('calendar')) or public.read_level(workspace_id, 'calendar', id) <> 'none');
alter policy ws_section_read on public.event_management using (workspace_id in (select public.my_readable_workspaces('agencies')) or public.read_level(workspace_id, 'agencies', id) <> 'none');
alter policy ws_section_read on public.finance_account_checks using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', null) <> 'none');
alter policy ws_section_read on public.finance_accounts using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', null) <> 'none');
alter policy ws_section_read on public.finance_projects using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', id) <> 'none');
alter policy ws_section_read on public.finance_recurring using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', null) <> 'none');
alter policy ws_section_read on public.finance_transactions using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', project_id) <> 'none' or public.read_level(workspace_id, 'finance', budget_id) <> 'none');
alter policy ws_section_read on public.notes using (workspace_id in (select public.my_readable_workspaces('notes')) or public.read_level(workspace_id, 'notes', id) <> 'none');
alter policy ws_section_read on public.pending_payments using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', null) <> 'none');
alter policy ws_section_read on public.recordings using (workspace_id in (select public.my_readable_workspaces('recordings')) or public.read_level(workspace_id, 'recordings', id) <> 'none');
alter policy ws_section_read on public.setlist_songs using (workspace_id in (select public.my_readable_workspaces('setlists')) or public.read_level(workspace_id, 'setlists', setlist_id) <> 'none');
alter policy ws_section_read on public.setlists using (workspace_id in (select public.my_readable_workspaces('setlists')) or public.read_level(workspace_id, 'setlists', id) <> 'none');
alter policy ws_section_read on public.show_documents using (workspace_id in (select public.my_readable_workspaces('shows')) or public.read_level(workspace_id, 'shows', show_id) <> 'none');
alter policy ws_section_read on public.shows using (workspace_id in (select public.my_readable_workspaces('shows')) or public.read_level(workspace_id, 'shows', id) <> 'none');
alter policy ws_section_read on public.song_references using (workspace_id in (select public.my_readable_workspaces('songs')) or public.read_level(workspace_id, 'songs', song_id) <> 'none');
alter policy ws_section_read on public.songs using (workspace_id in (select public.my_readable_workspaces('songs')) or public.read_level(workspace_id, 'songs', id) <> 'none');
alter policy ws_section_read on public.split_runs using (workspace_id in (select public.my_readable_workspaces('finance')) or public.read_level(workspace_id, 'finance', null) <> 'none');
alter policy ws_section_read on public.task_boards using (workspace_id in (select public.my_readable_workspaces('tasks')) or public.read_level(workspace_id, 'tasks', id) <> 'none');
alter policy ws_section_read on public.task_buckets using (workspace_id in (select public.my_readable_workspaces('tasks')) or public.read_level(workspace_id, 'tasks', board_id) <> 'none');
alter policy ws_section_read on public.tasks using (workspace_id in (select public.my_readable_workspaces('tasks')) or public.read_level(workspace_id, 'tasks', board_id) <> 'none');
alter policy ws_section_read on public.unavailability using (workspace_id in (select public.my_readable_workspaces('calendar')) or public.read_level(workspace_id, 'calendar', null) <> 'none');

commit;
