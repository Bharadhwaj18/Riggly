import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openTestDb, type Band, type TestDb } from './db'

// Order stages (pending, packed, shipped, delivered) and editing orders, sales and giveaways from All orders.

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
  await db.admin(`insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, created_by) values ($1, $2, 10, 'restock', $3)`, [band.id, tee, band.owner])
})

type Order = { id: string; status: string; packed_at: string | null; shipped_at: string | null; delivered_at: string | null; tracking_number: string | null; carrier: string | null; notes: string | null; city: string | null; phone: string | null; customer_name: string; total: string }
const get = async (id: string) => (await db.admin<Order>('select * from public.merch_online_orders where id = $1', [id]))[0]
const owner = () => db.as(band.owner)
const web = async () => {
  const key = crypto.randomUUID()
  await db.admin('select public.record_online_order($1, $2, $3)', [band.id, { website_order_id: key, customer_name: 'Web Customer', phone: '0000000000', city: 'Testville', total: 900, lines: [{ variant_id: tee, qty: 1, price: 900 }] }, band.owner])
  const [{ id }] = await db.admin<{ id: string }>('select id from public.merch_online_orders where website_order_id = $1', [key])
  const status = (s: string, tracking: string | null = null) => db.admin('select public.set_online_order_status($1, $2, $3, $4, $5)', [band.id, key, s, tracking, 'Test'])
  return { id, status }
}
const move = (id: string, from: string, to: string, as = band.owner) => db.as(as).rpc('move_merch_order', { p_order: id, p_from: from, p_to: to })
const edit = (id: string, details: Record<string, unknown>, as = band.owner) => db.as(as).rpc('update_merch_order', { p_order: id, p_details: details })
const stock = async () => (await db.admin<{ n: number }>('select sum(qty)::int n from public.merch_stock_moves where variant_id = $1', [tee]))[0].n

describe('moving an order along', () => {
  it('goes pending, packed, shipped, delivered, and notes when', async () => {
    const o = await web()
    expect((await get(o.id)).status).toBe('paid')
    await move(o.id, 'paid', 'packed')
    expect((await get(o.id)).packed_at).not.toBeNull()
    await o.status('shipped', 'EK1')
    await move(o.id, 'shipped', 'delivered')
    const done = await get(o.id)
    expect(done).toMatchObject({ status: 'delivered', tracking_number: 'EK1' })
    expect(done.delivered_at).not.toBeNull()
    expect(await stock()).toBe(9)
  })

  it('can’t skip the shipping step, where the customer is told', async () => {
    const o = await web()
    await expect(move(o.id, 'paid', 'shipped')).rejects.toThrow(/courier first/)
    await expect(move(o.id, 'paid', 'delivered')).rejects.toThrow(/Only a shipped order/)
    await expect(move(o.id, 'paid', 'lost')).rejects.toThrow(/Unknown order stage/)
  })

  it('goes back after a mistake, and can be shipped again without telling the customer twice', async () => {
    const o = await web()
    await o.status('shipped', 'EK1')
    await move(o.id, 'shipped', 'delivered')
    await move(o.id, 'delivered', 'shipped')
    expect((await get(o.id)).delivered_at).toBeNull()
    await move(o.id, 'shipped', 'packed')
    expect(await get(o.id)).toMatchObject({ status: 'packed', tracking_number: 'EK1' })
    await move(o.id, 'packed', 'shipped')
    expect((await get(o.id)).status).toBe('shipped')
    await move(o.id, 'shipped', 'paid')
    expect((await get(o.id)).packed_at).toBeNull()
  })

  it('moves one stage when two people tap at once', async () => {
    const o = await web()
    await move(o.id, 'paid', 'packed')
    await expect(move(o.id, 'paid', 'packed')).rejects.toThrow(/already moved/)
  })

  it('stays delivered when the website says shipped again', async () => {
    const o = await web()
    await o.status('shipped', 'EK1')
    await move(o.id, 'shipped', 'delivered')
    await o.status('shipped', 'EK1')
    expect((await get(o.id)).status).toBe('delivered')
  })

  it('can still be cancelled once packed, which puts the stock back, and then doesn’t move', async () => {
    const o = await web()
    await move(o.id, 'paid', 'packed')
    await o.status('cancelled')
    expect(await stock()).toBe(10)
    await expect(move(o.id, 'cancelled', 'packed')).rejects.toThrow(/cancelled/)
  })

  it('works for orders added by hand too', async () => {
    const { order_id: id } = await owner().rpc<{ order_id: string }>('record_offline_order', { p_ws: band.id, p_order: { key: crypto.randomUUID(), customer_name: 'Test', total: 800, payment: 'unpaid', lines: [{ variant_id: tee, qty: 1 }] } })
    await move(id, 'paid', 'packed')
    await owner().rpc('set_offline_order_status', { p_order: id, p_status: 'shipped' })
    await move(id, 'shipped', 'delivered')
    expect(await owner().rpc('set_offline_order_status', { p_order: id, p_status: 'shipped' })).toMatchObject({ status: 'delivered', changed: false })
  })
})

describe('editing', () => {
  it('changes only the order details that are sent, and never the amount', async () => {
    const { id } = await web()
    await edit(id, { city: ' New Town ', notes: 'Gift wrap', carrier: 'Delhivery', total: 1 })
    expect(await get(id)).toMatchObject({ city: 'New Town', notes: 'Gift wrap', carrier: 'Delhivery', phone: '0000000000', customer_name: 'Web Customer', total: '900.00' })
    await edit(id, { phone: '' })
    expect((await get(id)).phone).toBeNull()
    await expect(edit(id, { customer_name: ' ' })).rejects.toThrow(/name/)
  })

  const sale = async (mode = 'manual') => (await db.admin<{ id: string }>(`insert into public.merch_sales (workspace_id, mode, status, cash_amount, created_by) values ($1, $2, 'approved', 500, $3) returning id`, [band.id, mode, band.owner]))[0].id
  const editSale = (id: string, as = band.owner) => db.as(as).rpc('update_merch_sale_details', { p_sale: id, p_customer: 'Cousin', p_notes: '' })
  it('adds who bought it to a sale, even an approved one', async () => {
    const id = await sale()
    await editSale(id)
    expect((await db.admin('select customer_name, notes, cash_amount from public.merch_sales where id = $1', [id]))[0]).toEqual({ customer_name: 'Cousin', notes: null, cash_amount: '500.00' })
    await expect(editSale(await sale('online'))).rejects.toThrow(/Change the order/)
  })

  it('changes who a giveaway was for, on all its items together', async () => {
    const moves = (await db.admin<{ id: string }>(`insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, created_by) values ($1, $2, -1, 'giveaway', $3), ($1, $2, -1, 'giveaway', $3), ($1, $2, -1, 'damaged', $3) returning id`, [band.id, tee, band.owner])).map(m => m.id)
    const note = (ids: string[], as = band.owner) => db.as(as).rpc('set_merch_giveaway_note', { p_moves: ids, p_note: 'Press' })
    await expect(note(moves)).rejects.toThrow(/no longer there/)
    await expect(note([])).rejects.toThrow(/no longer there/)
    await note(moves.slice(0, 2))
    expect(await db.admin('select note from public.merch_stock_moves where id = any($1) order by note', [moves])).toEqual([{ note: 'Press' }, { note: 'Press' }, { note: null }])
    await expect(note(moves.slice(0, 1), (await db.band()).owner)).rejects.toThrow(/no longer there/)
  })

  it('is only for admins and the Merch role, in their own band', async () => {
    const { id } = await web()
    const s = await sale()
    for (const user of [await band.add('member'), (await db.band()).owner]) {
      await expect(move(id, 'paid', 'packed', user)).rejects.toThrow(/no longer there/)
      await expect(edit(id, { city: 'X' }, user)).rejects.toThrow(/no longer there/)
      await expect(editSale(s, user)).rejects.toThrow(/no longer there/)
    }
    await expect(db.signedOut().rpc('move_merch_order', { p_order: id, p_from: 'paid', p_to: 'packed' })).rejects.toThrow(/permission denied/)
    await move(id, 'paid', 'packed', await band.add('member', { merch_manager: true }))
  })
})
