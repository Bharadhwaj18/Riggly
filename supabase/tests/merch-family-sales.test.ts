import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openTestDb, sections, type Band, type TestDb } from './db'

// Sales tagged as family, and giveaways logged by hand: who can save them, and what reaches Finance.

let db: TestDb
let band: Band
let tee: string
beforeAll(async () => { db = await openTestDb() }, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  band = await db.band()
  const [item] = await db.admin<{ id: string }>(`insert into public.merch_items (workspace_id, name, price, created_by) values ($1, 'Tee', 800, $2) returning id`, [band.id, band.owner])
  const [v] = await db.admin<{ id: string }>(`insert into public.merch_variants (workspace_id, item_id, label) values ($1, $2, 'M') returning id`, [band.id, item.id])
  tee = v.id
  await db.admin(`insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, unit_cost, created_by) values ($1, $2, 10, 'restock', 300, $3)`, [band.id, tee, band.owner])
})

const sell = (as: string, type: string | null, cash: number) =>
  db.as(as).sql<{ id: string; sale_type: string; status: string }>(
    `insert into public.merch_sales (workspace_id, mode, cash_amount, held_by${type ? ', sale_type' : ''}) values ($1, 'manual', $2, $3${type ? ', $4' : ''}) returning id, sale_type, status`,
    [band.id, cash, as, ...(type ? [type] : [])])
const finance = async () => (await db.admin<{ amount: string }>('select amount from public.finance_transactions where workspace_id = $1', [band.id])).map(t => Number(t.amount))

describe('family sales', () => {
  it('are saved as family, and wait for approval like any other sale', async () => {
    const [sale] = await sell(band.owner, 'family', 300)
    expect(sale).toMatchObject({ sale_type: 'family', status: 'pending' })
    expect(await finance()).toEqual([])
    await db.as(band.owner).rpc('approve_merch_sales', { p_ids: [sale.id] })
    expect(await finance()).toEqual([300])
  })

  it('leave every other sale as a normal one', async () => {
    expect((await sell(band.owner, null, 800))[0].sale_type).toBe('normal')
  })

  it('refuse a tag that doesn’t exist', async () => {
    await expect(sell(band.owner, 'half price', 400)).rejects.toThrow(/sale_type_check/)
  })

  it('can be recorded by a member who can edit merch, but not by one who can only look', async () => {
    const editor = await band.add('member', { sections: sections('none', { merch: 'edit' }) })
    const viewer = await band.add('member', { sections: sections('none', { merch: 'view' }) })
    expect((await sell(editor, 'family', 300))[0].sale_type).toBe('family')
    await expect(sell(viewer, 'family', 300)).rejects.toThrow(/row-level security/)
  })
})

describe('giveaways', () => {
  it('take stock out and never reach Finance', async () => {
    await db.as(band.owner).sql(`insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, note) values ($1, $2, -2, 'giveaway', 'Venue manager')`, [band.id, tee])
    const [{ n }] = await db.admin<{ n: number }>('select sum(qty)::int n from public.merch_stock_moves where variant_id = $1', [tee])
    expect(n).toBe(8)
    expect(await finance()).toEqual([])
  })
})
