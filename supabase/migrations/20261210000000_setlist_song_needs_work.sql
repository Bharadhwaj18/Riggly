-- The setlist song star is a "needs work" flag, not a favourite: rename the column.
-- Songs already starred stay flagged. Safe to re-run.

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'setlist_songs' and column_name = 'is_favourite') then
    alter table public.setlist_songs rename column is_favourite to needs_work;
  end if;
end $$;

alter table public.setlist_songs add column if not exists needs_work boolean not null default false;
