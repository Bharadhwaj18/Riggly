import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openTestDb, sections, type Band, type TestDb } from './db'

// Money: totals, history, moving it, splitting a show and undoing that, and who is allowed to.

let db: TestDb
let band: Band
let member: string
beforeAll(async () => { db = await openTestDb() }, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  band = await db.band()
  member = await band.add('member')
})

const owner = () => db.as(band.owner)
const entry = async (amount: number, x: { member?: string | null; category?: string; show?: string; description?: string; tags?: string[] } = {}) =>
  (await db.admin<{ id: string }>(
    `insert into public.finance_transactions (workspace_id, member_id, amount, description, category, show_id, tags, recorded_by) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [band.id, x.member === undefined ? band.owner : x.member, amount, x.description ?? 'Test entry', x.category ?? null, x.show ?? null, x.tags ?? [], band.owner]))[0].id
const show = async (title = 'Test Show') =>
  (await db.admin<{ id: string }>('insert into public.shows (workspace_id, title, created_by) values ($1, $2, $3) returning id', [band.id, title, band.owner]))[0].id
const balance = async (user: string) => {
  const t = await owner().rpc<{ members: { id: string; balance: number }[] }>('finance_totals', { p_ws: band.id })
  return Number(t.members.find(m => m.id === user)?.balance ?? 0)
}

describe('totals and history', () => {
  it('counts every entry, past the 1,000 rows a page can fetch', async () => {
    await db.admin(`insert into public.finance_transactions (workspace_id, member_id, amount, description, recorded_by) select $1, $2, 1.25, 'Entry ' || n, $2 from generate_series(1, 2500) n`, [band.id, band.owner])
    const t = await owner().rpc<{ count: number }>('finance_totals', { p_ws: band.id })
    expect(t.count).toBe(2500)
    expect(await balance(band.owner)).toBe(3125)
    const page = await owner().rpc<{ count: number; money_in: number; rows: unknown[] }>('finance_history', { p_ws: band.id, p_offset: 2450 })
    expect(page.count).toBe(2500)
    expect(Number(page.money_in)).toBe(3125)
    expect(page.rows).toHaveLength(50)
  })

  it('leaves reimbursements out of what someone holds', async () => {
    await entry(500)
    await entry(-120)
    await entry(300, { category: 'reimbursement' })
    expect(await balance(band.owner)).toBe(380)
  })

  it('searches the exact text typed, not as a pattern', async () => {
    await entry(10, { description: 'Paid 50%_off' })
    await entry(10, { description: 'Paid 50 rupees off' })
    const found = await owner().rpc<{ count: number }>('finance_history', { p_ws: band.id, p_q: '50%_OFF' })
    expect(found.count).toBe(1)
  })
})

describe('who can see and change money', () => {
  it('shows nothing to another band, a guest or a member with Finance hidden', async () => {
    await entry(500)
    const hidden = await band.add('member', { sections: sections('edit', { finance: 'none' }) })
    const guest = await band.add('guest', { sections: sections('none') })
    for (const user of [hidden, guest, (await db.band()).owner]) {
      expect(await db.as(user).sql('select id from public.finance_transactions')).toEqual([])
      expect((await db.as(user).rpc<{ count: number }>('finance_totals', { p_ws: band.id })).count).toBe(0)
    }
    expect(await db.as(member).sql('select id from public.finance_transactions')).toHaveLength(1)
    await expect(db.signedOut().rpc('finance_totals', { p_ws: band.id })).rejects.toThrow(/permission denied/)
  })

  it('lets a view-only member read entries but not delete them', async () => {
    const id = await entry(500)
    const viewer = await band.add('member', { sections: sections('view') })
    expect(await db.as(viewer).sql('select id from public.finance_transactions')).toHaveLength(1)
    await db.as(viewer).sql('delete from public.finance_transactions where id = $1', [id])
    expect(await balance(band.owner)).toBe(500)
  })
})

describe('moving money', () => {
  const move = (as: string, amount: number, to = member) => db.as(as).rpc('move_money', {
    p_ws: band.id, p_from_account: null, p_from_member: band.owner, p_to_account: null, p_to_member: to, p_amount: amount, p_from_desc: 'Moved out', p_to_desc: 'Moved in',
  })
  it('takes from one person and gives to the other, so the total stays the same', async () => {
    await entry(1000)
    await move(band.owner, 250.5)
    expect(await balance(band.owner)).toBe(749.5)
    expect(await balance(member)).toBe(250.5)
  })
  it('is only for admins and treasurers, and only for real amounts', async () => {
    await expect(move(member, 10)).rejects.toThrow(/admin or treasurer/)
    await expect(move(band.owner, 0)).rejects.toThrow(/above zero/)
    await expect(move(band.owner, 10, band.owner)).rejects.toThrow(/two different places/)
    await expect(move(await band.add('member', { treasurer: true }), 10)).resolves.toBeTruthy()
  })
})

describe('splitting a show', () => {
  type Pay = { from_member?: string | null; to_member?: string; amount?: number }
  const pay = (x: Pay = {}) => ({ id: crypto.randomUUID(), from_member: band.owner, to_member: member, amount: 300, description: 'Share', ...x })
  const split = (shows: { id: string; net: number }[], pays = [pay()], as = band.owner, run: string = crypto.randomUUID()) => {
    const list = shows.map(s => ({ ...s, title: 'Test Show' }))
    return db.as(as).rpc('confirm_split', {
      p_ws: band.id, p_run: run, p_shows: JSON.stringify(list), p_payments: JSON.stringify(pays), p_record: { band_pct: 20, total_net: 1000, total_band_fund: 200, shows: list, payments: [] },
    }).then(() => run)
  }
  const state = async () => ({
    split: (await db.admin<{ n: number }>('select count(*)::int n from public.shows where workspace_id = $1 and split_at is not null', [band.id]))[0].n,
    waiting: (await db.admin<{ n: number }>('select count(*)::int n from public.pending_payments where workspace_id = $1', [band.id]))[0].n,
    entries: (await db.admin<{ n: number }>('select count(*)::int n from public.finance_transactions where workspace_id = $1', [band.id]))[0].n,
    runs: (await db.admin<{ n: number }>('select count(*)::int n from public.split_runs where workspace_id = $1', [band.id]))[0].n,
  })

  it('saves the shares and marks the show split', async () => {
    const id = await show()
    await entry(1000, { show: id })
    await split([{ id, net: 1000 }], [pay(), pay({ to_member: band.owner })])
    expect(await state()).toEqual({ split: 1, waiting: 1, entries: 2, runs: 1 })
    expect(await balance(band.owner)).toBe(700)
  })

  it('can’t be done twice, even at the same moment', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const results = await Promise.allSettled([split([{ id, net: 1000 }]), split([{ id, net: 1000 }])])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect(await state()).toMatchObject({ split: 1, waiting: 1, runs: 1 })
  })

  it('changes nothing at all when any part of it is wrong', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const before = await state()
    await expect(split([{ id, net: 900 }])).rejects.toThrow(/added or changed/)
    await expect(split([{ id, net: 1000 }], [pay({ to_member: band.owner }), pay({ amount: 0 })])).rejects.toThrow(/needs an amount/)
    await expect(split([{ id, net: 1000 }], [pay({ to_member: await db.person() })])).rejects.toThrow(/no longer in/)
    await expect(split([{ id, net: 1000 }], [pay()], member)).rejects.toThrow(/admin or treasurer/)
    expect(await state()).toEqual(before)
  })

  it('goes back exactly to how it was when undone', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const before = await state()
    const run = await split([{ id, net: 1000 }], [pay(), pay({ to_member: band.owner })])
    await expect(db.as(member).rpc('undo_split', { p_run: run })).rejects.toThrow(/admin or treasurer/)
    await owner().rpc('undo_split', { p_run: run })
    expect(await state()).toEqual(before)
    expect(await balance(band.owner)).toBe(1000)
  })

  it('can’t be undone once someone has been paid', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const run = await split([{ id, net: 1000 }])
    const [{ id: payment }] = await db.admin<{ id: string }>('select id from public.pending_payments where split_run_id = $1', [run])
    await db.as(member).rpc('mark_pending_payment_paid', { p_id: payment })
    expect(await balance(band.owner)).toBe(700)
    await expect(db.as(member).rpc('mark_pending_payment_paid', { p_id: payment })).rejects.toThrow(/Already marked paid/)
    await expect(owner().rpc('undo_split', { p_run: run })).rejects.toThrow(/already been paid/)
  })

  it('lets only the payer, the person paid or a treasurer say it’s paid', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const run = await split([{ id, net: 1000 }])
    const [{ id: payment }] = await db.admin<{ id: string }>('select id from public.pending_payments where split_run_id = $1', [run])
    await expect(db.as(await band.add('member')).rpc('mark_pending_payment_paid', { p_id: payment })).rejects.toThrow(/Only the payer/)
    await expect(db.as((await db.band()).owner).rpc('mark_pending_payment_paid', { p_id: payment })).rejects.toThrow(/no longer exists/)
  })
})
