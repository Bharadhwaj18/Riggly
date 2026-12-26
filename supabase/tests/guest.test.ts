import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openTestDb, type TestDb } from './db'

// Trying the demo band without an account: a guest gets their own demo and nothing else.

let db: TestDb
beforeAll(async () => {
  db = await openTestDb()
  // The demo's four made-up bandmates.
  for (const n of [1, 2, 3, 4]) {
    await db.admin('insert into auth.users (id) values ($1)', [`d3e00000-0000-4000-8000-00000000000${n}`])
    await db.admin('insert into public.profiles (id, display_name) values ($1, $2) on conflict do nothing', [`d3e00000-0000-4000-8000-00000000000${n}`, `Sample ${n}`])
  }
}, 60_000)
afterAll(() => db.close())

const demoOf = (user: string) => db.as(user).rpc<string>('create_demo_workspace')
const age = (user: string, days: number) => db.admin(`update auth.users set created_at = now() - make_interval(days => $2) where id = $1`, [user, days])
const exists = async (table: string, id: string) => (await db.admin(`select 1 from ${table} where id = $1`, [id])).length === 1

describe('a guest', () => {
  it('gets a full demo band of their own, and only that', async () => {
    const guest = await db.guest()
    const demo = await demoOf(guest)
    const mine = await db.as(guest).sql<{ id: string }>('select id from public.workspaces')
    expect(mine.map(w => w.id)).toEqual([demo])
    expect((await db.as(guest).sql('select id from public.songs')).length).toBeGreaterThan(0)
    // Changing things and starting over both work.
    await db.as(guest).sql(`update public.songs set title = 'Changed'`)
    expect(await db.as(guest).rpc('reset_demo_workspace', { p_ws: demo })).not.toBe(demo)
  })
  it('sees nothing of a real band or another guest’s demo', async () => {
    const band = await db.band()
    await db.admin(`insert into public.shows (workspace_id, title, created_by) values ($1, 'Private show', $2)`, [band.id, band.owner])
    const [a, b] = [await db.guest(), await db.guest()]
    const [demoA, demoB] = [await demoOf(a), await demoOf(b)]
    for (const table of ['shows', 'songs', 'finance_transactions', 'workspace_members']) {
      const seen = await db.as(a).sql<{ workspace_id: string }>(`select distinct workspace_id from public.${table}`)
      expect(seen.map(r => r.workspace_id)).toEqual([demoA])
    }
    expect(demoB).not.toBe(demoA)
    const people = await db.as(a).sql<{ id: string }>('select id from public.profiles')
    expect(people.map(p => p.id)).not.toContain(band.owner)
    expect(people.map(p => p.id)).not.toContain(b)
  })
  it('can’t start a real band, turn the demo into one, or hand it on', async () => {
    const guest = await db.guest()
    const demo = await demoOf(guest)
    await expect(db.as(guest).rpc('create_workspace', { p_name: 'Real band' })).rejects.toThrow(/free account to start/)
    await expect(db.as(guest).rpc('transfer_workspace_ownership', { p_ws: demo, p_new_owner: 'd3e00000-0000-4000-8000-000000000001' })).rejects.toThrow(/free account/)
    await db.as(guest).sql(`update public.workspaces set settings = '{}' where id = $1`, [demo]).catch(() => undefined)
    const [w] = await db.admin<{ demo: string }>(`select settings ->> 'demo' as demo from public.workspaces where id = $1`, [demo])
    expect(w.demo).toBe('true')
  })
  it('can’t invite anyone, or join a band from an invite', async () => {
    const guest = await db.guest()
    const demo = await demoOf(guest)
    const invite = { p_role: 'member', p_days: 7, p_max: null, p_sections: null, p_grants: null, p_access_until: null }
    await expect(db.as(guest).rpc('create_invite', { p_ws: demo, ...invite })).rejects.toThrow(/free account to invite/)
    const band = await db.band()
    const token = await db.as(band.owner).rpc<string>('create_invite', { p_ws: band.id, ...invite })
    await expect(db.as(guest).rpc('accept_workspace_invite', { p_token: token })).rejects.toThrow(/free account to join/)
    // Someone with an account still can.
    const user = await db.person()
    expect(await db.as(user).rpc('accept_workspace_invite', { p_token: token })).toBe(band.id)
  })
  it('is turned away when too many demos were opened today, while accounts still get theirs', async () => {
    await db.admin(`with g as (insert into auth.users (is_anonymous) select true from generate_series(1, 200) returning id)
      insert into public.workspaces (name, type, owner_id, settings) select 'Demo band', 'band', id, '{"demo":true}' from g`)
    await expect(demoOf(await db.guest())).rejects.toThrow(/trying the demo today/)
    expect(await demoOf(await db.person())).toBeTruthy()
  })
})

describe('clearing old guests', () => {
  it('removes them and their demo after the days given, and never touches anyone with an account', async () => {
    await db.admin(`delete from public.workspaces w using auth.users u where u.id = w.owner_id and u.is_anonymous`)
    const [old, recent, person] = [await db.guest(), await db.guest(), await db.person()]
    const demos = [await demoOf(old), await demoOf(recent), await demoOf(person)]
    await age(old, 4); await age(person, 400)
    const [{ n }] = await db.admin<{ n: number }>('select public.delete_old_guests(3) as n')
    expect(n).toBe(1)
    expect([await exists('auth.users', old), await exists('auth.users', recent), await exists('auth.users', person)]).toEqual([false, true, true])
    expect(await Promise.all(demos.map(d => exists('public.workspaces', d)))).toEqual([false, true, true])
  })
  it('keeps a guest who has since made an account', async () => {
    const user = await db.guest()
    const demo = await demoOf(user)
    await age(user, 10)
    await db.admin('update auth.users set is_anonymous = false where id = $1', [user])
    await db.admin('select public.delete_old_guests(3)')
    expect(await exists('public.workspaces', demo)).toBe(true)
  })
  it('can’t be run by anyone signed in', async () => {
    await expect(db.as(await db.person()).rpc('delete_old_guests')).rejects.toThrow(/permission denied/)
  })
})

it('isn’t counted or listed in the admin panel', async () => {
  const [admin, guest] = [await db.person(), await db.guest()]
  await db.admin('insert into public.platform_admins (user_id) values ($1)', [admin])
  const demo = await demoOf(guest)
  const [{ n }] = await db.admin<{ n: number }>('select count(*)::int as n from auth.users where not is_anonymous')
  expect(await db.as(admin).rpc('admin_overview')).toMatchObject({ users: n })
  expect((await db.as(admin).sql<{ id: string }>('select id from public.admin_users()')).map(u => u.id)).not.toContain(guest)
  expect((await db.as(admin).sql<{ id: string }>('select id from public.admin_workspaces()')).map(w => w.id)).not.toContain(demo)
})
