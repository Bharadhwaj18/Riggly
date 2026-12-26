import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { day, openTestDb, sections, type Band, type TestDb } from './db'

// Invite links: joining, and coming back. What someone already has is never taken away.

let db: TestDb
let band: Band
let setlists: string[]
beforeAll(async () => { db = await openTestDb() }, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  band = await db.band()
  setlists = (await db.admin<{ id: string }>(
    `insert into public.setlists (workspace_id, title, created_by) select $1, 'Set ' || n, $2 from generate_series(0, 2) n returning id`, [band.id, band.owner])).map(s => s.id)
})

type Share = { section: string; item_id: string; level: string; until: string | null }
const share = (n: number, x: Partial<Share> = {}): Share => ({ section: 'setlists', item_id: setlists[n], level: 'view', until: null, ...x })
const guestAccess = (...grants: Share[]) => ({ sections: sections('none', { setlists: 'items' }), grants })
const ended = () => ({ ...guestAccess(share(0)), access_until: day(-17) })

/** Someone who joined a month ago, with these items shared. */
async function existing(role: 'admin' | 'member' | 'guest', permissions: Record<string, unknown>, grants: Share[] = [], invitedBy = band.owner) {
  const user = await band.add(role, permissions, invitedBy)
  for (const g of grants) {
    await db.admin('insert into public.access_grants (workspace_id, user_id, section, item_id, level, until) values ($1, $2, $3, $4, $5, $6)', [band.id, user, g.section, g.item_id, g.level, g.until])
  }
  return user
}
async function link(role: string, permissions: Record<string, unknown>, o: { by?: string; max?: number | null; made?: string; lasts?: string } = {}) {
  const [{ token }] = await db.admin<{ token: string }>(
    `insert into public.workspace_invites (workspace_id, role, permissions, created_by, max_uses, created_at, expires_at)
     values ($1, $2, $3, $4, $5, now() - $6::interval, now() + $7::interval) returning token`,
    [band.id, role, permissions, o.by ?? band.owner, o.max === undefined ? 1 : o.max, o.made ?? '1 minute', o.lasts ?? '7 days'])
  return token
}
const open = (token: string, user: string) => db.as(user).rpc<string>('join_with_invite', { p_token: token })
async function access(user: string) {
  const [m] = await db.admin<{ role: string; permissions: { sections: Record<string, string>; access_until?: string; treasurer?: boolean } }>(
    'select role, permissions from public.workspace_members where workspace_id = $1 and user_id = $2', [band.id, user])
  const shared = await db.admin<{ item_id: string; level: string; until: string | null }>(
    'select item_id, level, until::text from public.access_grants where workspace_id = $1 and user_id = $2', [band.id, user])
  return { role: m?.role, ...m?.permissions, shared: Object.fromEntries(shared.map(g => [setlists.indexOf(g.item_id), `${g.level} ${g.until ?? 'always'}`])) }
}
const uses = async (token: string) => (await db.admin<{ use_count: number }>('select use_count from public.workspace_invites where token = $1', [token]))[0].use_count

describe('a new person', () => {
  it('joins with exactly what the link shares', async () => {
    const user = await db.person()
    const token = await link('guest', { ...guestAccess(share(0)), access_until: day(5) })
    expect(await open(token, user)).toBe(band.id)
    expect(await access(user)).toMatchObject({ role: 'guest', access_until: day(5), shared: { 0: 'view always' } })
    expect(await uses(token)).toBe(1)
  })

  it('is refused by a link that has expired, was cancelled or is used up', async () => {
    const user = await db.person()
    await expect(open(await link('guest', guestAccess(share(0)), { lasts: '-1 minute' }), user)).rejects.toThrow(/expired/)
    const cancelled = await link('guest', guestAccess(share(0)))
    await db.admin('update public.workspace_invites set revoked_at = now() where token = $1', [cancelled])
    await expect(open(cancelled, user)).rejects.toThrow(/cancelled/)
    const used = await link('guest', guestAccess(share(0)))
    await open(used, await db.person())
    await expect(open(used, user)).rejects.toThrow(/used up/)
    expect((await access(user)).role).toBeUndefined()
  })
})

describe('someone coming back after their last day', () => {
  it('gets the new setlist, keeps the old one, and can open both', async () => {
    const guest = await existing('guest', ended(), [share(0)])
    expect(await db.as(guest).sql('select id from public.setlists')).toEqual([])
    await open(await link('guest', guestAccess(share(1))), guest)
    const now = await access(guest)
    expect(now.access_until).toBeUndefined()
    expect(now.shared).toEqual({ 0: 'view always', 1: 'view always' })
    const seen = await db.as(guest).sql<{ id: string }>('select id from public.setlists')
    expect(seen.map(s => s.id).sort()).toEqual([setlists[0], setlists[1]].sort())
  })

  it('can’t be let back in by a member who couldn’t do that by hand', async () => {
    const member = await band.add('member')
    const guest = await existing('guest', ended(), [share(0)])
    await expect(open(await link('guest', guestAccess(share(1)), { by: member }), guest)).rejects.toThrow(/access here has ended/)
    expect(await access(guest)).toMatchObject({ access_until: day(-17), shared: { 0: 'view always' } })
  })

  it('can be let back in by the member who invited them, unless that member’s own access has ended', async () => {
    const member = await band.add('member')
    const guest = await existing('guest', ended(), [share(0)], member)
    await open(await link('guest', guestAccess(share(1)), { by: member }), guest)
    expect((await access(guest)).access_until).toBeUndefined()

    const gone = await band.add('member', { access_until: day(-3) })
    const other = await existing('guest', ended(), [share(0)], gone)
    await expect(open(await link('guest', guestAccess(share(1)), { by: gone }), other)).rejects.toThrow(/access here has ended/)
  })
})

describe('someone already in', () => {
  it('gets the later last day and the higher level', async () => {
    const guest = await existing('guest', { ...guestAccess(share(0)), access_until: day(3) }, [share(0, { until: day(2) })])
    await open(await link('guest', { ...guestAccess(share(0, { level: 'edit', until: day(9) })), access_until: day(8) }), guest)
    // An item never lasts past the link's own last day.
    expect(await access(guest)).toMatchObject({ access_until: day(8), shared: { 0: `edit ${day(8)}` } })
  })

  it('never has anything shortened or lowered', async () => {
    const guest = await existing('guest', guestAccess(share(0)), [share(0, { level: 'edit' })])
    await open(await link('guest', { ...guestAccess(share(0, { until: day(4) }), share(1)), access_until: day(8) }), guest)
    const now = await access(guest)
    expect(now.access_until).toBeUndefined()
    expect(now.shared).toEqual({ 0: 'edit always', 1: `view ${day(8)}` })
  })

  it('keeps every section when a member opens a guest link', async () => {
    const levels = sections('edit', { songs: 'view', merch: 'none' })
    const member = await existing('member', { sections: levels, treasurer: true })
    await open(await link('guest', guestAccess(share(1))), member)
    expect(await access(member)).toMatchObject({ role: 'member', treasurer: true, sections: levels })
  })

  it('has sections raised, never lowered, by a member link', async () => {
    const some = await existing('member', { sections: sections('none', { songs: 'view' }) })
    await open(await link('member', { sections: sections('none', { songs: 'edit', shows: 'view' }) }), some)
    expect((await access(some)).sections).toEqual(sections('none', { songs: 'edit', shows: 'view' }))
    // No sections saved means everything.
    const everything = await existing('member', {})
    await open(await link('member', { sections: sections('none', { songs: 'view' }) }), everything)
    expect((await access(everything)).sections).toEqual(sections('edit'))
  })

  it('moves up a role only with a link from an admin', async () => {
    const plain = await band.add('member')
    const guest = await existing('guest', guestAccess(share(0)), [share(0)])
    const toMember = { sections: sections('none', { songs: 'edit' }) }
    await expect(open(await link('member', toMember, { by: plain }), guest)).rejects.toThrow(/change your role/)
    expect((await access(guest)).role).toBe('guest')
    await open(await link('member', toMember), guest)
    expect(await access(guest)).toMatchObject({ role: 'member', sections: { songs: 'edit', setlists: 'items' }, shared: { 0: 'view always' } })
    await open(await link('admin', {}), guest)
    expect((await access(guest)).role).toBe('admin')
  })

  it('gets items but no longer stay from a plain member’s link', async () => {
    const plain = await band.add('member')
    const guest = await existing('guest', { ...guestAccess(share(0)), access_until: day(3) }, [share(0)])
    await open(await link('guest', guestAccess(share(1)), { by: plain }), guest)
    expect(await access(guest)).toMatchObject({ access_until: day(3), shared: { 0: 'view always', 1: 'view always' } })
  })

  it('leaves admins alone and doesn’t use up the link', async () => {
    const admin = await existing('admin', {})
    const token = await link('guest', guestAccess(share(1)))
    await open(token, admin)
    expect(await access(admin)).toMatchObject({ role: 'admin', shared: {} })
    expect(await uses(token)).toBe(0)
  })
})

describe('links that must not add anything', () => {
  it('works once per person, so it can’t undo what an admin changes later', async () => {
    const guest = await existing('guest', guestAccess(share(0)), [share(0)])
    const token = await link('guest', guestAccess(share(1)), { max: null })
    await open(token, guest)
    await db.admin('delete from public.access_grants where user_id = $1', [guest])
    await open(token, guest)
    expect((await access(guest)).shared).toEqual({})
    expect(await uses(token)).toBe(1)
  })

  it('gives nothing from your own link, or one older than you being here', async () => {
    const member = await band.add('member', { access_until: day(1) })
    await open(await link('guest', guestAccess(share(1)), { by: member }), member)
    expect(await access(member)).toMatchObject({ access_until: day(1), shared: {} })
    await open(await link('guest', guestAccess(share(1)), { made: '40 days' }), member)
    expect((await access(member)).shared).toEqual({})
  })

  it('skips shared things that have been deleted', async () => {
    const guest = await existing('guest', guestAccess(share(0)), [share(0)])
    await open(await link('guest', guestAccess(share(1, { item_id: crypto.randomUUID() }), share(1, { item_id: 'junk' }), share(2))), guest)
    expect((await access(guest)).shared).toEqual({ 0: 'view always', 2: 'view always' })
  })
})

it('keeps the list of who used a link private, and needs a sign-in', async () => {
  await expect(db.as(band.owner).sql('select * from public.workspace_invite_uses')).rejects.toThrow(/permission denied/)
  await expect(db.signedOut().rpc('join_with_invite', { p_token: 'x' })).rejects.toThrow(/permission denied/)
  await expect(db.signedOut().rpc('invite_my_role', { p_token: 'x' })).rejects.toThrow(/permission denied/)
  expect(await db.as(band.owner).rpc('invite_my_role', { p_token: await link('guest', {}) })).toBe('owner')
  expect(await db.as(await db.person()).rpc('invite_my_role', { p_token: await link('guest', {}) })).toBeNull()
})
