import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { day, openTestDb, sections, type Band, type TestDb } from './db'

// Who can open and change what. These are the database's own rules, so they hold whatever the app shows.

let db: TestDb
let band: Band
let setlist: string
beforeAll(async () => { db = await openTestDb() }, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  band = await db.band()
  setlist = (await db.admin<{ id: string }>(`insert into public.setlists (workspace_id, title, created_by) values ($1, 'Set', $2) returning id`, [band.id, band.owner]))[0].id
  await db.admin(`insert into public.setlists (workspace_id, title, created_by) values ($1, 'Private set', $2)`, [band.id, band.owner])
  await db.admin(`insert into public.shows (workspace_id, title, created_by) values ($1, 'Show', $2)`, [band.id, band.owner])
})
const count = async (user: string, table: string) => (await db.as(user).sql(`select id from public.${table}`)).length
const rename = async (user: string) => {
  await db.as(user).sql(`update public.setlists set title = 'Changed' where id = $1`, [setlist]).catch(() => {})
  return (await db.admin<{ title: string }>('select title from public.setlists where id = $1', [setlist]))[0].title === 'Changed'
}

it('keeps bands apart', async () => {
  const stranger = (await db.band()).owner
  for (const table of ['setlists', 'shows', 'workspace_members']) expect(await db.as(stranger).sql(`select 1 from public.${table} where workspace_id = $1`, [band.id])).toEqual([])
  expect(await rename(stranger)).toBe(false)
  await expect(db.as(stranger).sql(`insert into public.shows (workspace_id, title, created_by) values ($1, 'Sneaky', $2)`, [band.id, stranger])).rejects.toThrow(/row-level security/)
})

describe('a member', () => {
  it('opens everything unless told otherwise', async () => {
    const user = await band.add('member')
    expect([await count(user, 'setlists'), await count(user, 'shows')]).toEqual([2, 1])
    expect(await rename(user)).toBe(true)
  })
  it('can look but not change with view access', async () => {
    const user = await band.add('member', { sections: sections('view') })
    expect(await count(user, 'setlists')).toBe(2)
    expect(await rename(user)).toBe(false)
  })
  it('sees nothing in a hidden section', async () => {
    const user = await band.add('member', { sections: sections('edit', { shows: 'none' }) })
    expect([await count(user, 'setlists'), await count(user, 'shows')]).toEqual([2, 0])
  })
  it('sees nothing after their last day, but does on the day itself', async () => {
    expect(await count(await band.add('member', { access_until: day(-1) }), 'setlists')).toBe(0)
    expect(await count(await band.add('member', { access_until: day(0) }), 'setlists')).toBe(2)
  })
  it('can’t make themselves an admin', async () => {
    const user = await band.add('member')
    await db.as(user).sql(`update public.workspace_members set role = 'admin' where user_id = $1`, [user]).catch(() => {})
    await expect(db.as(user).rpc('set_member_role', { p_ws: band.id, p_user: user, p_role: 'admin' })).rejects.toThrow(/Only an admin/)
    expect(await db.admin('select role from public.workspace_members where workspace_id = $1 and user_id = $2', [band.id, user])).toEqual([{ role: 'member' }])
  })
})

describe('a guest', () => {
  const guest = async (level: string, until: string | null = null) => {
    const user = await band.add('guest', { sections: sections('none', { setlists: 'items' }) })
    await db.admin(`insert into public.access_grants (workspace_id, user_id, section, item_id, level, until) values ($1, $2, 'setlists', $3, $4, $5)`, [band.id, user, setlist, level, until])
    return user
  }
  it('opens only what’s shared with them', async () => {
    const user = await guest('view')
    expect([await count(user, 'setlists'), await count(user, 'shows')]).toEqual([1, 0])
    expect(await rename(user)).toBe(false)
  })
  it('can change it only when it’s shared to edit', async () => { expect(await rename(await guest('edit'))).toBe(true) })
  it('loses it after its last day', async () => { expect(await count(await guest('view', day(-1)), 'setlists')).toBe(0) })
  it('can’t invite anyone', async () => {
    await expect(db.as(await guest('view')).rpc('create_invite', {
      p_ws: band.id, p_role: 'guest', p_days: 7, p_max: 1, p_sections: {}, p_grants: '[]', p_access_until: null,
    })).rejects.toThrow(/Guests can/)
  })
})

describe('changing someone’s access', () => {
  const change = (as: string, user: string) => db.as(as).rpc('set_member_access', {
    p_ws: band.id, p_user: user, p_sections: sections('view'), p_access_until: null, p_grants: '[]',
  })
  it('is for admins, never yourself, and never an admin’s', async () => {
    const user = await band.add('member'), other = await band.add('member'), admin = await band.add('admin')
    await expect(change(other, user)).rejects.toThrow(/Only admins/)
    await expect(change(user, user)).rejects.toThrow(/your own access/)
    await expect(change(band.owner, admin)).rejects.toThrow(/full access/)
    await change(admin, user)
    expect(await rename(user)).toBe(false)
  })
  it('lifts an ended last day', async () => {
    const user = await band.add('member', { access_until: day(-5) })
    expect(await count(user, 'setlists')).toBe(0)
    await change(band.owner, user)
    expect(await count(user, 'setlists')).toBe(2)
  })
})

describe('the band’s own settings', () => {
  it('hide everything in a blocked band, and only stop changes in a read-only one', async () => {
    const user = await band.add('member')
    await db.admin(`update public.workspaces set status = 'read_only' where id = $1`, [band.id])
    expect(await count(user, 'setlists')).toBe(2)
    expect(await rename(user)).toBe(false)
    await db.admin(`update public.workspaces set status = 'blocked' where id = $1`, [band.id])
    expect(await count(user, 'setlists')).toBe(0)
    expect(await count(band.owner, 'setlists')).toBe(0)
  })
  it('hide a section that’s switched off, even from admins', async () => {
    // Only a platform admin can switch features, so step around the trigger that puts them back.
    await db.admin('alter table public.workspaces disable trigger keep_workspace_features')
    await db.admin(`update public.workspaces set settings = '{"features":{"shows":false}}' where id = $1`, [band.id])
    await db.admin('alter table public.workspaces enable trigger keep_workspace_features')
    expect([await count(band.owner, 'setlists'), await count(band.owner, 'shows')]).toEqual([2, 0])
  })
})

// Checking someone's access again for every row made long lists take over a second. Each read rule has to work out the
// bands someone can see once per request, as `workspace_id in (select ...)`, before any row-by-row check.
it('has no table that checks access again for every row', async () => {
  const slow = await db.admin<{ rule: string }>(
    `select tablename || ' ' || policyname as rule from pg_policies
      where schemaname = 'public' and cmd = 'SELECT'
        and (qual ~ '(is_workspace_member|workspace_access)\\(workspace_id' or qual like '%read_level(workspace_id%')
        and qual !~ 'my_(open|readable)_workspaces' and qual !~ '^\\(EXISTS' order by 1`)
  // The members list needs each band's own check, and is as short as the band.
  expect(slow.map(r => r.rule)).toEqual(['finance_requests fr_select', 'workspace_members members_select'])
})
