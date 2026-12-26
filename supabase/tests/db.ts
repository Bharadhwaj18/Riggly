import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'

/**
 * A throwaway Postgres in memory with the live database's structure, for testing SQL functions and access rules.
 * It starts from schema.sql (a copy of what's live) and then runs any newer migration, so a migration can be tested
 * before it's applied. It never connects to Supabase. Use made-up people and bands only.
 */

const here = import.meta.dirname
type Row = Record<string, unknown>

export type Role = 'owner' | 'admin' | 'member' | 'guest'
export const SECTION_KEYS = ['shows', 'setlists', 'songs', 'recordings', 'finance', 'merch', 'calendar', 'tasks', 'notes', 'agencies'] as const
/** Every section at one level, with some changed. */
export const sections = (rest: string, some: Partial<Record<(typeof SECTION_KEYS)[number], string>> = {}) =>
  Object.fromEntries(SECTION_KEYS.map(k => [k, some[k] ?? rest]))

/** 'YYYY-MM-DD' in India, some days from today. */
export const day = (offset = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + offset * 86_400_000))

/** What Supabase has around our own tables: its roles, accounts and "who is signed in". */
const SUPABASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_auth_admin nologin;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), last_sign_in_at timestamptz, email_confirmed_at timestamptz, is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create publication supabase_realtime;
grant usage on schema auth to anon, authenticated, service_role;
`

export async function openTestDb() {
  const pg = new PGlite()
  await pg.exec(SUPABASE)
  const schema = readFileSync(path.join(here, 'schema.sql'), 'utf8')
  await pg.exec(schema)
  await pg.exec('reset all')

  const upTo = schema.match(/^-- Includes migrations up to: (\d+)/m)![1]
  const folder = path.join(here, '../migrations')
  for (const f of readdirSync(folder).filter(f => f.endsWith('.sql') && f.slice(0, 14) > upTo).sort()) {
    await pg.exec(readFileSync(path.join(folder, f), 'utf8'))
  }

  /** Runs as the database owner, past every access rule: for setting up and for checking results. */
  const admin = async <T = Row>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows

  const run = <T>(role: 'authenticated' | 'anon', uid: string, sql: string, params: unknown[]) =>
    pg.transaction(async tx => {
      await tx.query(`select set_config('app.uid', $1, true)`, [uid])
      await tx.exec(`set local role ${role}`)
      return (await tx.query<T>(sql, params)).rows
    })
  const actor = (role: 'authenticated' | 'anon', uid: string) => ({
    /** Any SQL, under the same access rules the app gets. */
    sql: <T = Row>(sql: string, params: unknown[] = []) => run<T>(role, uid, sql, params),
    /** Calls a function with named arguments, like supabase.rpc(). */
    async rpc<T = unknown>(fn: string, args: Row = {}): Promise<T> {
      const names = Object.keys(args)
      const rows = await run<{ r: T }>(role, uid, `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, Object.values(args))
      return rows[0]?.r as T
    },
  })

  const person = async (name = 'Test Person') => {
    const [{ id }] = await admin<{ id: string }>('insert into auth.users default values returning id')
    await admin('insert into public.profiles (id, display_name) values ($1, $2) on conflict (id) do nothing', [id, name])
    return id
  }

  /** Someone trying the demo without an account. The profile comes from the same trigger as live. */
  const guest = async () => {
    const [{ id }] = await admin<{ id: string }>('insert into auth.users (is_anonymous) values (true) returning id')
    await admin(`insert into public.profiles (id, display_name) values ($1, 'Guest') on conflict (id) do nothing`, [id])
    return id
  }

  /** A new made-up band with an owner. Each test makes its own, so tests never see each other's rows. */
  const band = async () => {
    const owner = await person('Owner')
    const [{ id }] = await admin<{ id: string }>(`insert into public.workspaces (name, type, owner_id) values ('Test Band', 'band', $1) returning id`, [owner])
    const add = async (role: Role, permissions: Row = {}, invitedBy: string = owner) => {
      const user = await person(role)
      await admin(
        `insert into public.workspace_members (workspace_id, user_id, role, permissions, invited_by, created_at) values ($1, $2, $3, $4, $5, now() - interval '30 days')`,
        [id, user, role, permissions, invitedBy],
      )
      return user
    }
    await admin(`insert into public.workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner') on conflict do nothing`, [id, owner])
    return { id, owner, add }
  }

  return { admin, as: (uid: string) => actor('authenticated', uid), signedOut: () => actor('anon', ''), person, guest, band, close: () => pg.close() }
}

export type TestDb = Awaited<ReturnType<typeof openTestDb>>
export type Band = Awaited<ReturnType<TestDb['band']>>
