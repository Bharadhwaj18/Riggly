@AGENTS.md

## Database migrations

- Every migration that creates a table must also grant access to it, in the same file. Supabase stopped
  granting new `public` tables to the API automatically on 2026-10-30, so without a grant every query to the
  table fails with "permission denied", whatever the RLS policies say.
- Normal pattern: `grant select, insert, update, delete on public.<table> to authenticated;` and the same
  `to service_role;`. Leave `anon` without access. Tables that logged-in users may only read (like
  `finance_audit`) get `grant select ... to authenticated`.
- The person running the migration pastes the SQL into the Supabase editor by hand, so the grant lines have to
  be in the SQL given to them.

## Tests

- Every new feature and every fix ships with tests in the same commit. For a fix, write the test that would have caught it.
- Calculations and rules in TypeScript: a `.test.ts` next to the file.
- Anything the database decides (a function, a trigger, who can see or change what): `supabase/tests/`. These run the real
  SQL on a throwaway database in memory, including migrations that haven't been run live yet. `supabase/tests/db.ts` makes
  made-up people and bands.
- Only made-up names and data. This repository is public.
- `npm test` runs everything, and has to pass before a commit.
- Changing old code that has no tests: add some for the part you're touching.
