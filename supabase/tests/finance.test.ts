import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { balancesAfter, statementTotals } from '../../src/lib/finance/statement'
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

  it('gives the same balances and totals the exports work out for themselves', async () => {
    const gig = await show()
    await entry(5000, { category: 'show_fee', show: gig })
    await entry(-750.5, { member })
    await entry(300, { category: 'reimbursement', member })
    await entry(-1000, { category: 'split' })
    await entry(1000, { category: 'split', member })
    await entry(-200, { category: 'transfer' })
    await entry(80, { member: null })
    type Row = { id: string; created_at: string; amount: number; category: string | null; member_id: string | null; account_id: string | null; after_total: number; after_holder: number | null }
    const page = await owner().rpc<{ rows: Row[]; money_in: number; money_out: number }>('finance_history', { p_ws: band.id })
    const after = balancesAfter(page.rows)
    expect(page.rows).toHaveLength(7)
    for (const r of page.rows) expect(after.get(r.id)).toEqual({ holder: r.after_holder, fund: r.after_total })
    expect(statementTotals(page.rows)).toEqual({ money_in: page.money_in, money_out: page.money_out })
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

  it('takes late entries without touching anyone’s share, and counts them if it’s undone and split again', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const run = await split([{ id, net: 1000 }], [pay({ to_member: band.owner })])
    await entry(-150, { show: id })
    expect(await balance(band.owner)).toBe(550)
    await owner().rpc('undo_split', { p_run: run })
    expect(await balance(band.owner)).toBe(850)
    await expect(split([{ id, net: 1000 }])).rejects.toThrow(/added or changed/)
    await split([{ id, net: 850 }])
  })

  const request = async (id: string, category: string | null) =>
    (await db.admin<{ id: string }>('insert into public.finance_requests (workspace_id, submitted_by, member_id, amount, description, category, show_id) values ($1, $2, $2, -80, $3, $4, $5) returning id', [band.id, member, 'Late cab', category, id]))[0].id

  it('lets a waiting entry be approved onto a split show, but not one that needs paying back', async () => {
    const id = await show()
    await entry(1000, { show: id })
    const cab = await request(id, 'travel')
    const pocket = await request(id, 'reimbursement')
    await split([{ id, net: 1000 }])
    await expect(db.as(member).rpc('approve_finance_request', { p_id: cab })).rejects.toThrow(/admin or treasurer/)
    await owner().rpc('approve_finance_request', { p_id: cab })
    expect(await balance(member)).toBe(-80)
    await expect(owner().rpc('approve_finance_request', { p_id: pocket })).rejects.toThrow(/nobody would be paid back/)
  })

  it('approves everything waiting except what a split show can’t pay back', async () => {
    const id = await show()
    await entry(1000, { show: id })
    await split([{ id, net: 1000 }])
    await request(id, null)
    await request(id, 'reimbursement')
    expect(await owner().rpc('approve_all_finance_requests', { p_ws: band.id })).toBe(1)
    expect(await db.admin('select category from public.finance_requests where workspace_id = $1', [band.id])).toEqual([{ category: 'reimbursement' }])
  })

  const pending = async (amount: number, x: { show?: string; as?: string; member?: string; account?: string; category?: string } = {}) =>
    (await db.as(x.as ?? band.owner).sql<{ id: string }>(
      'insert into public.pending_entries (workspace_id, member_id, account_id, amount, description, category, show_id) values ($1, $2, $3, $4, $5, $6, $7) returning id',
      [band.id, x.account ? null : x.member ?? band.owner, x.account ?? null, amount, 'Media', x.category ?? null, x.show ?? null]))[0].id
  const approvalsOn = () => db.admin(`update public.workspaces set settings = jsonb_set(coalesce(settings, '{}'), '{finance}', '{"features":{"approvals":true}}') where id = $1`, [band.id])

  describe('payments still pending', () => {
    it('count in nobody’s balance until they’re marked paid, and only once', async () => {
      await entry(1000)
      const id = await pending(-140)
      expect(await balance(band.owner)).toBe(1000)
      const results = await Promise.allSettled([owner().rpc('settle_pending_entry', { p_id: id }), owner().rpc('settle_pending_entry', { p_id: id })])
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
      expect(await balance(band.owner)).toBe(860)
    })

    it('are set aside by a split when the band has to pay them, but not when the band is owed them', async () => {
      const id = await show()
      await entry(1000, { show: id })
      const media = await pending(-140, { show: id })
      await pending(500, { show: id })
      await expect(split([{ id, net: 1000 }])).rejects.toThrow(/added or changed/)
      const run = await split([{ id, net: 860 }], [pay({ to_member: band.owner })])
      expect(await balance(band.owner)).toBe(700)
      await owner().rpc('settle_pending_entry', { p_id: media })
      expect(await balance(band.owner)).toBe(560)
      // Undone and split again, the show comes to the same amount.
      await owner().rpc('undo_split', { p_run: run })
      expect(await balance(band.owner)).toBe(860)
      await split([{ id, net: 860 }])
    })

    it('can be made from an entry logged too early, and back, without losing when it counted', async () => {
      const id = await show()
      await entry(1000, { show: id })
      const tx = await entry(-140, { show: id })
      await split([{ id, net: 860 }])
      const p = await owner().rpc<string>('make_entry_pending', { p_id: tx })
      expect(await balance(band.owner)).toBe(1000)
      const back = await owner().rpc<string>('settle_pending_entry', { p_id: p })
      const [row] = await db.admin<{ ok: boolean }>('select t.pending_since <= s.split_at as ok from public.finance_transactions t join public.shows s on s.id = t.show_id where t.id = $1', [back])
      expect(row.ok).toBe(true)
      expect(await balance(band.owner)).toBe(860)
    })

    it('can’t be made from payouts, paid-from-pocket entries or money that was already shared out', async () => {
      const id = await show()
      const fee = await entry(1000, { show: id })
      await split([{ id, net: 1000 }], [pay({ to_member: band.owner })])
      const [payout] = await db.admin<{ id: string }>(`select id from public.finance_transactions where workspace_id = $1 and category = 'split'`, [band.id])
      await expect(owner().rpc('make_entry_pending', { p_id: payout.id })).rejects.toThrow(/can’t be pending/)
      await expect(owner().rpc('make_entry_pending', { p_id: await entry(-5, { category: 'reimbursement' }) })).rejects.toThrow(/can’t be pending/)
      await expect(owner().rpc('make_entry_pending', { p_id: fee })).rejects.toThrow(/already been shared out/)
      await expect(pending(-5, { category: 'reimbursement' })).rejects.toThrow(/category/)
    })

    it('start counting for a new show from when they’re moved to it', async () => {
      const a = await show(), b = await show()
      const id = await pending(-50, { show: a })
      await db.admin(`update public.pending_entries set created_at = now() - interval '1 day' where id = $1`, [id])
      const age = async () => (await db.admin<{ old: boolean }>(`select created_at < now() - interval '1 hour' as old from public.pending_entries where id = $1`, [id]))[0].old
      await owner().sql('update public.pending_entries set amount = -60 where id = $1', [id])
      expect(await age()).toBe(true)
      await owner().sql('update public.pending_entries set show_id = $2 where id = $1', [id, b])
      expect(await age()).toBe(false)
    })

    it('follow the same access as the rest of Finance', async () => {
      const id = await pending(-50)
      const viewer = await band.add('member', { sections: sections('view') })
      const hidden = await band.add('member', { sections: sections('edit', { finance: 'none' }) })
      const stranger = (await db.band()).owner
      const seen = async (u: string) => (await db.as(u).sql('select id from public.pending_entries')).length
      expect([await seen(member), await seen(viewer), await seen(hidden), await seen(stranger)]).toEqual([1, 1, 0, 0])
      await expect(pending(-5, { as: viewer })).rejects.toThrow(/row-level security/)
      await expect(pending(-5, { as: stranger })).rejects.toThrow(/row-level security/)
      await expect(db.as(viewer).rpc('settle_pending_entry', { p_id: id })).rejects.toThrow(/can’t change this payment/)
      await expect(db.as(stranger).rpc('settle_pending_entry', { p_id: id })).rejects.toThrow(/isn’t pending/)
      await expect(db.signedOut().sql('select id from public.pending_entries')).rejects.toThrow(/permission denied/)
      expect(await seen(band.owner)).toBe(1)
    })

    it('need an admin or treasurer to be marked paid when approval is on', async () => {
      await approvalsOn()
      const id = await pending(-50, { as: member, member })
      await expect(db.as(member).rpc('settle_pending_entry', { p_id: id })).rejects.toThrow(/admin or treasurer/)
      await owner().rpc('settle_pending_entry', { p_id: id })
      expect(await balance(member)).toBe(-50)
    })
  })
})
