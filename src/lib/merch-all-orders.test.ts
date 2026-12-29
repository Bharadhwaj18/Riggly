import { describe, expect, it } from 'vitest'
import { allOrdersSheets, allOrdersTotals, buildAllOrders, filterAllOrders, itemsText, NO_FILTER, shareTotal, sheetForPasting } from './merch-all-orders'

type Input = Parameters<typeof buildAllOrders>[0]
const at = '2026-01-10T10:00:00Z'
const order = (o: object) => ({
  id: 'o1', website_order_id: '0f8fad5b-d9cb-469f-a165-70867728950e', sale_id: null, status: 'paid', customer_name: 'Asha Test', email: 'asha@example.com', phone: '0000000000',
  address: '1 Test Street', city: 'Testville', state: 'Test State', pincode: '000000', lines: [{ item: 'Tee', label: 'M', qty: 1, price: 800 }], total: 850, source: 'website', payment: 'paid',
  paid_at: at, created_at: at, created_by: null, packed_at: null, shipped_at: null, delivered_at: null, carrier: null, tracking_number: null, notes: null, cancel_reason: null, ...o,
}) as unknown as Input['orders'][number]
const sale = (s: object) => ({
  id: 's1', mode: 'manual', date: '2026-01-09', created_at: at, kit_id: null, show_id: null, cash_amount: 500, upi_amount: 0, card_amount: 0, online_amount: 0,
  status: 'pending', sale_type: 'normal', customer_name: null, notes: null, created_by: 'me', show: null, ...s,
}) as unknown as Input['sales'][number]
const move = (m: object) => ({ id: 'm1', variant_id: 'tee-m', qty: -1, reason: 'sale', date: '2026-01-09', created_at: at, created_by: 'me', sale_id: null, order_id: null, kit_id: null, note: null, unit_price: 800, show: null, ...m }) as Input['moves'][number]
const build = (x: Partial<Input>) => buildAllOrders({
  orders: [], sales: [], moves: [], items: [{ id: 'tee', name: 'Tee' }, { id: 'tote', name: 'Tote' }],
  variants: [{ id: 'tee-m', item_id: 'tee', label: 'M' }, { id: 'tote-1', item_id: 'tote', label: 'One size' }], kitShows: { k1: { id: 'sh', title: 'Test gig', show_date: null } }, ...x,
})

describe('buildAllOrders', () => {
  it('tags every way of selling', () => {
    const rows = build({
      orders: [order({ id: 'a' }), order({ id: 'b', source: 'offline' }), order({ id: 'c', source: 'offline', payment: 'giveaway' })],
      sales: [sale({ id: 'd' }), sale({ id: 'e', sale_type: 'family' }), sale({ id: 'f', kit_id: 'k1', mode: 'stall' })],
      moves: [move({ id: 'g', reason: 'giveaway' }), move({ id: 'h', reason: 'damaged' }), move({ id: 'i', reason: 'restock', qty: 10 })],
    })
    expect(Object.fromEntries(rows.map(r => [r.key.slice(0, 7), r.kind]))).toEqual({
      'order-a': 'website', 'order-b': 'posted', 'order-c': 'giveaway', 'sale-d': 'oneoff', 'sale-e': 'family', 'sale-f': 'show', giveawa: 'giveaway',
    })
    expect(rows.find(r => r.key === 'sale-f')?.show).toBe('Test gig')
  })

  it('lists an order once, not again as its sale or its stock', () => {
    const rows = build({
      orders: [order({ sale_id: 's1' })],
      sales: [sale({ mode: 'online', status: 'approved', cash_amount: 0, online_amount: 850 })],
      moves: [move({ sale_id: 's1' }), move({ id: 'm2', order_id: 'o1', reason: 'giveaway' })],
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ total: 850, money: 'approved', method: 'Online', stage: 'paid', number: '0f8fad5b' })
  })

  it('never loses a sale whose order can’t be found', () => {
    expect(build({ sales: [sale({ mode: 'online' })] })).toMatchObject([{ kind: 'website', ref: { type: 'none' }, total: 500 }])
  })

  it('puts things given away together on one row, and only those', () => {
    const rows = build({ moves: [
      move({ id: '1', reason: 'giveaway', note: 'Press' }), move({ id: '2', reason: 'giveaway', note: 'Press', variant_id: 'tote-1', qty: -2 }),
      move({ id: '3', reason: 'giveaway', note: 'Press', created_at: '2026-01-10T11:00:00Z' }),
    ] })
    expect(rows.map(r => [itemsText(r), r.total, r.money])).toEqual([['Tee M', 0, 'free'], ['Tee M, Tote ×2', 0, 'free']])
    expect(rows[1].ref).toEqual({ type: 'giveaway', ids: ['1', '2'] })
  })

  it('works before the order stages SQL has been run', () => {
    const old = order({ status: 'shipped', shipped_at: at }) as Record<string, unknown>
    for (const k of ['packed_at', 'delivered_at', 'carrier', 'notes']) delete old[k]
    expect(build({ orders: [old as never] })[0]).toMatchObject({ stage: 'shipped', shipped: '2026-01-10', packed: '', carrier: '', notes: '' })
  })

  it('puts the newest first', () => {
    expect(build({ orders: [order({})], sales: [sale({}), sale({ id: 's2', date: '2026-02-01' })] }).map(r => r.key)).toEqual(['sale-s2', 'order-o1', 'sale-s1'])
  })
})

describe('filters and totals', () => {
  const rows = build({ orders: [order({}), order({ id: 'x', status: 'cancelled', cancel_reason: 'Sold out', customer_name: 'Ravi Sample', email: null })], sales: [sale({})] })
  const find = (f: object) => filterAllOrders(rows, { ...NO_FILTER, ...f }).map(r => r.key)
  it('finds by type, stage, money, date and any words', () => {
    expect(find({ kind: 'oneoff' })).toEqual(['sale-s1'])
    expect(find({ stage: 'cancelled' })).toEqual(['order-x'])
    expect(find({ money: 'pending' })).toEqual(['order-o1', 'sale-s1'])
    expect(find({ to: '2026-01-09' })).toEqual(['sale-s1'])
    expect(find({ query: 'testville asha' })).toEqual(['order-o1'])
    expect(find({ query: '#0f8fad5b' })).toHaveLength(2)
  })
  it('leaves cancelled orders out of the totals', () => {
    expect(allOrdersTotals(rows)).toEqual({ orders: 2, cancelled: 1, units: 1, amount: 1350 })
  })
})

describe('export', () => {
  const nameOf = (id: string) => `Person ${id}`
  const col = (s: { columns: { header: string }[]; rows: unknown[][] }, h: string) => s.rows.map(r => r[s.columns.findIndex(c => c.header === h)])

  it('shares the total between items so the column adds up exactly', () => {
    expect(shareTotal(1000, [{ qty: 1, price: 800 }, { qty: 2, price: 100 }])).toEqual([800, 200])
    const parts = shareTotal(100, [{ qty: 1, price: 1 }, { qty: 1, price: 1 }, { qty: 1, price: 1 }])
    expect(Math.round(parts.reduce((a, b) => a + b, 0) * 100)).toBe(10000)
    expect(shareTotal(90, [{ qty: 2, price: null }, { qty: 1, price: null }])).toEqual([60, 30])
    expect(shareTotal(50, [{ qty: 0, price: null }])).toEqual([50])
  })

  it('has a row per item, a row for money with no items, and nothing for a cancelled order’s amount', () => {
    const rows = build({ orders: [order({ lines: [{ item: 'Tee', label: 'M', qty: 1, price: 800 }, { item: 'Tote', label: null, qty: 1, price: 200 }], total: 900 }), order({ id: 'x', status: 'cancelled' })], sales: [sale({})] })
    const { items, orders } = allOrdersSheets(rows, { contacts: false, nameOf })
    expect(items.rows).toHaveLength(4)
    expect(orders.rows).toHaveLength(3)
    for (const s of [items, orders]) {
      expect((col(s, 'Amount') as number[]).reduce((a, b) => a + b, 0)).toBe(1400)
      expect(s.rows.every(r => r.length === s.columns.length)).toBe(true)
    }
    expect(col(items, 'Recorded by').at(-1)).toBe('Person me')
  })

  it('leaves out phone numbers, emails and addresses unless asked', () => {
    const rows = build({ orders: [order({})] })
    const text = (contacts: boolean) => { const s = allOrdersSheets(rows, { contacts, nameOf }); return sheetForPasting(s.items) + sheetForPasting(s.orders) }
    for (const secret of ['0000000000', 'asha@example.com', '1 Test Street', '000000']) {
      expect(text(false)).not.toContain(secret)
      expect(text(true)).toContain(secret)
    }
    expect(text(false)).toContain('Testville')
  })

  it('never lets a customer’s text run as a formula or break the rows', () => {
    const paste = (value: string, kind?: 'date') => sheetForPasting({ name: 'x', columns: [{ header: 'A', kind }], rows: [[value]] }).split('\n').slice(1).join('\n')
    for (const bad of ['=IMPORTXML("http://x","y")', '+1', '-1', '@SUM(A1)', ' \t=1+1']) expect(paste(bad)).toMatch(/^'/)
    expect(paste('Asha\n=1+1\tTest')).toBe('Asha =1+1 Test')
    expect(paste('1234e567')).toBe('\'1234e567')
    expect(paste('2026-01-10', 'date')).toBe('2026-01-10')
    expect(paste('Asha Test')).toBe('Asha Test')
  })
})
