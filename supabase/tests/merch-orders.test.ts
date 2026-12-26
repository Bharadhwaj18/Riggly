import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openTestDb, type Band, type TestDb } from './db'

// Merch orders: adding, paying, shipping, cancelling and deleting them, and what each does to stock and Finance.

let db: TestDb
let band: Band
let tee: string
let hoodie: string
beforeAll(async () => { db = await openTestDb() }, 60_000)
afterAll(() => db.close())
beforeEach(async () => {
  band = await db.band()
  const [item] = await db.admin<{ id: string }>(`insert into public.merch_items (workspace_id, name, price, created_by) values ($1, 'Tee', 800, $2) returning id`, [band.id, band.owner])
  const size = async (label: string, stock: number) => {
    const [v] = await db.admin<{ id: string }>('insert into public.merch_variants (workspace_id, item_id, label) values ($1, $2, $3) returning id', [band.id, item.id, label])
    await db.admin(`insert into public.merch_stock_moves (workspace_id, variant_id, qty, reason, created_by) values ($1, $2, $3, 'restock', $4)`, [band.id, v.id, stock, band.owner])
    return v.id
  }
  tee = await size('M', 10)
  hoodie = await size('L', 5)
})

const stock = async (variant: string) =>
  (await db.admin<{ n: number }>('select coalesce(sum(qty), 0)::int n from public.merch_stock_moves where variant_id = $1', [variant]))[0].n
const finance = async () => (await db.admin<{ amount: string }>('select amount from public.finance_transactions where workspace_id = $1', [band.id])).map(t => Number(t.amount))
/** Everything an order touches, to check it's all as it was. */
const everything = async () => {
  const n = async (table: string) => (await db.admin<{ n: number }>(`select count(*)::int n from public.${table} where workspace_id = $1`, [band.id]))[0].n
  return { tee: await stock(tee), hoodie: await stock(hoodie), finance: await finance(), moves: await n('merch_stock_moves'), sales: await n('merch_sales'), orders: await n('merch_online_orders'), proofs: await n('merch_payment_proofs') }
}

const owner = () => db.as(band.owner)
const input = (payment: string, x: Record<string, unknown> = {}) => ({
  key: crypto.randomUUID(), customer_name: 'Test Customer', total: payment === 'giveaway' ? 0 : 800, payment, method: 'cash',
  lines: [{ variant_id: tee, qty: 2 }, { variant_id: hoodie, qty: 1 }], ...x,
})
const add = async (payment: string, x: Record<string, unknown> = {}) =>
  (await owner().rpc<{ order_id: string }>('record_offline_order', { p_ws: band.id, p_order: input(payment, x) })).order_id
const order = async (id: string) =>
  (await db.admin<{ sale_id: string | null; status: string; payment: string; refund_in_finance: boolean; stock_short: boolean }>('select * from public.merch_online_orders where id = $1', [id]))[0]
const approve = async (...ids: string[]) => owner().rpc('approve_merch_sales', { p_ids: await Promise.all(ids.map(async id => (await order(id)).sale_id)) })
const setStatus = (id: string, status: string) => owner().rpc('set_offline_order_status', { p_order: id, p_status: status, p_reason: 'Test' })
const remove = (id: string, as = band.owner) => db.as(as).rpc<{ money_removed: boolean }>('delete_merch_order', { p_order: id })
/** The band website adds and cancels its orders through the server, not as a signed-in person. */
const website = async () => {
  const key = crypto.randomUUID()
  await db.admin('select public.record_online_order($1, $2, $3)', [band.id, { website_order_id: key, customer_name: 'Web Customer', total: 900, lines: [{ variant_id: tee, qty: 1, price: 900 }] }, band.owner])
  const [{ id }] = await db.admin<{ id: string }>('select id from public.merch_online_orders where website_order_id = $1', [key])
  return { id, cancel: () => db.admin(`select public.set_online_order_status($1, $2, 'cancelled', null, 'Test')`, [band.id, key]) }
}

describe('adding an offline order', () => {
  it('takes stock at once, and the money waits for approval', async () => {
    const id = await add('paid')
    expect(await stock(tee)).toBe(8)
    expect(await stock(hoodie)).toBe(4)
    expect(await finance()).toEqual([])
    await approve(id)
    expect(await finance()).toEqual([800])
  })

  it('is saved once however many times the same form is sent', async () => {
    const same = input('unpaid')
    const first = await owner().rpc<{ order_id: string; created: boolean }>('record_offline_order', { p_ws: band.id, p_order: same })
    const again = await owner().rpc<{ order_id: string; created: boolean }>('record_offline_order', { p_ws: band.id, p_order: same })
    expect(first.created).toBe(true)
    expect(again).toMatchObject({ order_id: first.order_id, created: false })
    expect(await stock(tee)).toBe(8)
  })

  it('flags an order for more than there is', async () => {
    expect((await order(await add('unpaid', { lines: [{ variant_id: hoodie, qty: 6 }] }))).stock_short).toBe(true)
    expect((await order(await add('unpaid', { lines: [{ variant_id: tee, qty: 1 }] }))).stock_short).toBe(false)
  })

  it('refuses orders that make no sense', async () => {
    const before = await everything()
    await expect(add('paid', { total: 0 })).rejects.toThrow(/amount/)
    await expect(add('paid', { customer_name: ' ' })).rejects.toThrow(/name/)
    await expect(add('paid', { lines: [] })).rejects.toThrow(/what they/)
    await expect(add('paid', { lines: [{ variant_id: tee, qty: 0 }] })).rejects.toThrow(/quantity/)
    await expect(add('paid', { lines: [{ variant_id: crypto.randomUUID(), qty: 1 }] })).rejects.toThrow(/no longer there/)
    expect(await everything()).toEqual(before)
  })

  it('is only for admins and the Merch role', async () => {
    const as = (user: string) => db.as(user).rpc('record_offline_order', { p_ws: band.id, p_order: input('unpaid') })
    await expect(as(await band.add('member'))).rejects.toThrow(/Merch role/)
    await expect(as((await db.band()).owner)).rejects.toThrow(/Merch role/)
    await expect(as(await band.add('member', { merch_manager: true }))).resolves.toMatchObject({ created: true })
  })
})

describe('paying later and cancelling', () => {
  it('turns an unpaid order into money waiting for approval', async () => {
    const id = await add('unpaid')
    await expect(approve(id)).rejects.toThrow()
    await owner().rpc('pay_offline_order', { p_order: id, p_method: 'cash' })
    expect((await order(id)).payment).toBe('paid')
    await approve(id)
    expect(await finance()).toEqual([800])
    await expect(owner().rpc('pay_offline_order', { p_order: id, p_method: 'cash' })).rejects.toThrow(/already sorted/)
  })

  it.each(['unpaid', 'paid', 'giveaway'])('puts the stock back once when an order is cancelled (%s)', async payment => {
    const id = await add(payment)
    await setStatus(id, 'cancelled')
    await setStatus(id, 'cancelled')
    expect([await stock(tee), await stock(hoodie)]).toEqual([10, 5])
    expect((await order(id)).refund_in_finance).toBe(false)
  })

  it('puts the stock back but leaves approved money for someone to refund', async () => {
    const id = await add('paid')
    await approve(id)
    await setStatus(id, 'cancelled')
    expect([await stock(tee), await stock(hoodie)]).toEqual([10, 5])
    expect(await finance()).toEqual([800])
    expect((await order(id)).refund_in_finance).toBe(true)
  })
})

describe('deleting an order', () => {
  it.each([
    ['unpaid', 'to ship'], ['giveaway', 'to ship'], ['paid', 'to ship'],
    ['unpaid', 'shipped'], ['giveaway', 'shipped'], ['paid', 'shipped'],
    ['unpaid', 'cancelled'], ['giveaway', 'cancelled'], ['paid', 'cancelled'],
  ])('leaves no trace of an order (%s, %s)', async (payment, status) => {
    const before = await everything()
    const id = await add(payment)
    expect(await everything()).not.toEqual(before)
    if (status !== 'to ship') await setStatus(id, status)
    expect((await remove(id)).money_removed).toBe(false)
    expect(await everything()).toEqual(before)
  })

  it('takes approved money back out of Finance', async () => {
    const before = await everything()
    const id = await add('paid')
    await approve(id)
    expect((await remove(id)).money_removed).toBe(true)
    expect(await everything()).toEqual(before)
  })

  it('takes only its own share when several were approved together', async () => {
    const one = await add('paid')
    const two = await add('paid', { total: 200.5 })
    await approve(one, two)
    expect(await finance()).toEqual([1000.5])
    await remove(one)
    expect(await finance()).toEqual([200.5])
    await remove(two)
    expect(await finance()).toEqual([])
  })

  it('leaves Finance alone when it was cancelled after approval, since the refund is done by hand', async () => {
    const id = await add('paid')
    await approve(id)
    await setStatus(id, 'cancelled')
    expect((await remove(id)).money_removed).toBe(false)
    expect(await finance()).toEqual([800])
    expect([await stock(tee), await stock(hoodie)]).toEqual([10, 5])
  })

  it('needs a website order to be cancelled first', async () => {
    const before = await everything()
    const web = await website()
    await expect(remove(web.id)).rejects.toThrow(/Cancel this website order first/)
    expect(await stock(tee)).toBe(9)
    await web.cancel()
    await remove(web.id)
    expect(await everything()).toEqual(before)
  })

  it('doesn’t disturb another cancelled website order', async () => {
    const one = await website(), two = await website()
    await approve(one.id, two.id)
    await one.cancel()
    await two.cancel()
    await remove(one.id)
    expect(await stock(tee)).toBe(10)
    expect((await order(two.id)).status).toBe('cancelled')
    await remove(two.id)
    expect(await stock(tee)).toBe(10)
  })

  it('is only for admins and the Merch role', async () => {
    const id = await add('unpaid')
    await expect(remove(id, await band.add('member'))).rejects.toThrow(/no longer there/)
    await expect(remove(id, (await db.band()).owner)).rejects.toThrow(/no longer there/)
    await expect(db.signedOut().rpc('delete_merch_order', { p_order: id })).rejects.toThrow(/permission denied/)
    await remove(id, await band.add('member', { merch_manager: true }))
    await expect(remove(id)).rejects.toThrow(/no longer there/)
  })
})

it('hides customers’ details from members without the Merch role', async () => {
  await add('unpaid')
  const seen = async (user: string) => (await db.as(user).sql('select id from public.merch_online_orders')).length
  expect(await seen(band.owner)).toBe(1)
  expect(await seen(await band.add('member'))).toBe(0)
  expect(await seen((await db.band()).owner)).toBe(0)
})
