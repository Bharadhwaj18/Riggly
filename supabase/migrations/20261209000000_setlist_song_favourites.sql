-- Band favourites inside a setlist: any member who can edit the setlist can star a song in it, and
-- everyone who can see the setlist sees the star. The star belongs to that setlist only, not the song.
-- Reorders and text edits upsert only position/section, so they keep the star.
-- Safe to re-run.

alter table public.setlist_songs add column if not exists is_favourite boolean not null default false;
