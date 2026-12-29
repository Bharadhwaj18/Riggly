import { describe, expect, it } from 'vitest'
import { atHome, closeoutCounts, closeoutMoney, closeoutSold, countFixFor, crossedLowStock, kitLeft, nextMerchShow, kitSoldByVariant, outInKits, expectedTotal, groupSalesByShow, isLowStock, parseVariantLabels, saleTakings, signedQty, soldFromCount, statsByVariant, statsFor, sumStats, unitCostOf, variantPrice } from './merch'

const move = (variant_id: string, qty: number, reason: string, unit_cost: number | null = null, unit_price: number | null = null) =>
  ({ variant_id, qty, reason, unit_cost, unit_price })

describe('statsByVariant', () => {
  it('sums stock from every move and splits out each reason', () => {
    const stats = statsByVariant([
      move('m', 20, 'restock', 200),
      move('m', -5, 'sale', null, 500),
      move('m', -1, 'giveaway'),
      move('m', -1, 'damaged'),
      move('m', 1, 'return'),
      move('m', -2, 'count_fix'),
    ])
    expect(statsFor(stats, 'm')).toEqual({ stock: 12, restocked: 20, sold: 5, givenAway: 1, damaged: 1, revenue: 2500, avgCost: 200 })
  })

  it('weights the average cost by how many units each restock brought in', () => {
    const s = statsFor(statsByVariant([move('m', 10, 'restock', 100), move('m', 30, 'restock', 200)]), 'm')
    expect(s.avgCost).toBe(175)
  })

  it('ignores restocks with no cost when averaging', () => {
    const s = statsFor(statsByVariant([move('m', 10, 'restock', 100), move('m', 5, 'restock', null)]), 'm')
    expect(s.avgCost).toBe(100)
    expect(s.stock).toBe(15)
  })

  it('gives empty stats for a variant with no moves', () => {
    expect(statsFor(statsByVariant([]), 'x')).toEqual({ stock: 0, restocked: 0, sold: 0, givenAway: 0, damaged: 0, revenue: 0, avgCost: null })
  })
})

describe('sumStats', () => {
  it('adds variants together and weights cost by restocked units', () => {
    const stats = statsByVariant([move('s', 10, 'restock', 100), move('l', 30, 'restock', 200), move('l', -3, 'sale', null, 400)])
    const total = sumStats([statsFor(stats, 's'), statsFor(stats, 'l')])
    expect(total.stock).toBe(37)
    expect(total.sold).toBe(3)
    expect(total.revenue).toBe(1200)
    expect(total.avgCost).toBe(175)
  })
})

describe('signedQty', () => {
  it('makes stock in positive and stock out negative', () => {
    expect(signedQty('restock', -4)).toBe(4)
    expect(signedQty('giveaway', 2)).toBe(-2)
    expect(signedQty('damaged', -2)).toBe(-2)
  })
  it('keeps the sign of a count fix', () => {
    expect(signedQty('count_fix', -3)).toBe(-3)
    expect(signedQty('count_fix', 3)).toBe(3)
  })
})

describe('unitCostOf', () => {
  it('spreads the total cost over every unit', () => expect(unitCostOf(5000, [{ qty: 10 }, { qty: 15 }])).toBe(200))
  it('rounds to paise', () => expect(unitCostOf(100, [{ qty: 3 }])).toBe(33.33))
  it('is null with no units or no cost', () => {
    expect(unitCostOf(100, [{ qty: 0 }])).toBeNull()
    expect(unitCostOf(0, [{ qty: 5 }])).toBeNull()
  })
})

describe('small helpers', () => {
  it('uses the variant price, falling back to the item price', () => {
    expect(variantPrice({ price: 500 }, { price: null })).toBe(500)
    expect(variantPrice({ price: 500 }, { price: 600 })).toBe(600)
  })
  it('flags low stock only when a level is set', () => {
    expect(isLowStock({ low_stock_at: 5 }, 5)).toBe(true)
    expect(isLowStock({ low_stock_at: 5 }, 6)).toBe(false)
    expect(isLowStock({ low_stock_at: null }, 0)).toBe(false)
  })
  it('works out the count fix', () => {
    expect(countFixFor(12, 10)).toBe(-2)
    expect(countFixFor(12, 12)).toBe(0)
  })
  it('parses variant labels', () => {
    expect(parseVariantLabels('S, M,  l ,M\nXL')).toEqual(['S', 'M', 'l', 'XL'])
    expect(parseVariantLabels('  ')).toEqual(['One size'])
  })
})

describe('sales helpers', () => {
  it('adds up takings across payment methods', () => {
    expect(saleTakings({ cash_amount: 1000, upi_amount: 1500.5, card_amount: 0 })).toBe(2500.5)
    // Website orders are paid online and count the same way
    expect(saleTakings({ cash_amount: 0, upi_amount: 0, card_amount: 0, online_amount: 899 })).toBe(899)
  })
  it('works out what units should have brought in', () => {
    expect(expectedTotal([{ qty: 3, price: 500 }, { qty: 2, price: 200 }, { qty: -1, price: 100 }])).toBe(1900)
  })
  it('works out units sold from an end-of-night count', () => {
    expect(soldFromCount(20, 12)).toEqual({ sold: 8 })
    expect(soldFromCount(5, 5)).toEqual({ sold: 0 })
    expect(soldFromCount(3, 4)).toEqual({ error: 'More remaining than went out.' })
    expect(soldFromCount(-1, 0)).toEqual({ error: 'Counts can’t be negative.' })
  })
  it('groups sales by show, newest first, with no-show sales on their own', () => {
    const groups = groupSalesByShow([
      { show_id: 'a', date: '2026-11-01' },
      { show_id: null, date: '2026-11-10' },
      { show_id: 'a', date: '2026-11-02' },
      { show_id: 'b', date: '2026-11-05' },
    ])
    expect(groups.map(g => [g.showId, g.sales.length])).toEqual([[null, 1], ['b', 1], ['a', 2]])
  })
})

describe('show kits', () => {
  const moves = [
    { kit_id: 'k', variant_id: 'm', qty: -3, reason: 'sale' },
    { kit_id: 'k', variant_id: 'm', qty: -1, reason: 'sale' },
    { kit_id: 'k', variant_id: 'l', qty: -2, reason: 'sale' },
    { kit_id: 'other', variant_id: 'm', qty: -5, reason: 'sale' },
    { kit_id: null, variant_id: 'm', qty: -9, reason: 'sale' },
    { kit_id: 'k', variant_id: 'm', qty: -1, reason: 'giveaway' },
  ]

  it('counts what each kit has sold', () => {
    expect(Object.fromEntries(kitSoldByVariant('k', moves))).toEqual({ m: 4, l: 2 })
  })

  it('knows what is left in the box', () => {
    expect(kitLeft(10, 4)).toBe(6)
    expect(kitLeft(3, 4)).toBe(0)
  })

  it('works out the close-out sales', () => {
    expect(closeoutSold(10, 4, 3, 1, 0)).toBe(2)
    expect(closeoutSold(10, 4, 6, 0, 0)).toBe(0)
    expect(closeoutSold(10, 4, 7, 0, 0)).toBe(-1)
  })

  it('tracks what is still out of the house in kits', () => {
    const kits = [{ id: 'k', status: 'open' }, { id: 'c', status: 'closed' }, { id: 'a', status: 'approved' }]
    const lines = [
      { kit_id: 'k', variant_id: 'm', taken: 10, returned: null },
      { kit_id: 'c', variant_id: 'm', taken: 5, returned: 3 },
      { kit_id: 'a', variant_id: 'm', taken: 8, returned: 2 },
    ]
    const kitMoves = [...moves, { kit_id: 'c', variant_id: 'm', qty: -1, reason: 'sale' }]
    // open kit: 10 - 4 sold = 6; closed kit: 5 - 1 sold - 3 back = 1 (a giveaway or loss waiting); approved: none
    expect(outInKits(kits, lines, kitMoves).get('m')).toBe(7)
  })
})

describe('crossedLowStock', () => {
  it('fires only when a sale takes stock from above the level to at or below it', () => {
    expect(crossedLowStock(5, -2, 5)).toBe(true)   // 7 -> 5
    expect(crossedLowStock(3, -1, 5)).toBe(false)  // already low before
    expect(crossedLowStock(6, -1, 5)).toBe(false)  // still above
    expect(crossedLowStock(0, -4, 0)).toBe(true)   // sold out
    expect(crossedLowStock(5, 2, 5)).toBe(false)   // stock coming in
    expect(crossedLowStock(1, -5, null)).toBe(false) // no level set
  })
})

describe('closeoutCounts', () => {
  const lines = [
    { variantId: 'm', taken: 10, sold: 4, price: 500 },
    { variantId: 'l', taken: 5, sold: 5, price: 500 },
  ]
  it('starts with everything not sold still remaining', () => {
    expect(closeoutCounts(lines, {}, {}).map(c => [c.returned, c.short, c.soldTotal])).toEqual([[6, 0, 4], [0, 0, 5]])
  })
  it('counts a shortfall as sold unless a reason is picked', () => {
    const [m] = closeoutCounts(lines, { m: 4 }, {})
    expect(m).toMatchObject({ returned: 4, short: 2, given: 0, lost: 0, soldTotal: 6 })
    const [g] = closeoutCounts(lines, { m: 4 }, { m: 'given' })
    expect(g).toMatchObject({ given: 2, lost: 0, soldTotal: 4 })
    const [x] = closeoutCounts(lines, { m: 3 }, { m: 'lost' })
    expect(x).toMatchObject({ lost: 3, soldTotal: 4 })
  })
  it('never counts more remaining than should be, or fewer than none', () => {
    expect(closeoutCounts(lines, { m: 99, l: -2 }, {}).map(c => c.returned)).toEqual([6, 0])
  })
})

describe('closeoutMoney', () => {
  const tapped = { cash: 900, upi: 800, card: 700 } // the card sale was an 800 tee sold for 700

  it('keeps a discount given at the stall instead of asking for it back as cash', () => {
    expect(closeoutMoney(tapped, [])).toEqual({ expected: 2400, suggested: tapped })
  })
  it('adds only items sold but not tapped, as cash at their price', () => {
    expect(closeoutMoney(tapped, [{ qty: 1, price: 800 }])).toEqual({ expected: 3200, suggested: { cash: 1700, upi: 800, card: 700 } })
  })
  it('keeps money taken over the list price, and tapped freebies, as they were', () => {
    expect(closeoutMoney({ cash: 1000, upi: 0, card: 0 }, []).expected).toBe(1000)
    expect(closeoutMoney({ cash: 0, upi: 0, card: 0 }, []).expected).toBe(0)
  })
  it('rounds to paise', () => {
    expect(closeoutMoney({ cash: 0.1, upi: 0.2, card: 0 }, []).expected).toBe(0.3)
  })
})

describe('atHome', () => {
  it('leaves out what is packed for a show', () => {
    const stats = statsByVariant([move('xl', 2, 'restock'), move('m', 9, 'restock')])
    const out = outInKits([{ id: 'k', status: 'open' }], [{ kit_id: 'k', variant_id: 'xl', taken: 2, returned: null }, { kit_id: 'k', variant_id: 'm', taken: 5, returned: null }], [])
    expect(atHome(stats, out, 'xl')).toBe(0)
    expect(atHome(stats, out, 'm')).toBe(4)
    expect(atHome(stats, out, 'never-stocked')).toBe(0)
  })
})

describe('nextMerchShow', () => {
  const today = '2026-12-29'
  const last = { id: 'last', show_date: '2026-12-28' }
  const tonight = { id: 'tonight', show_date: '2026-12-29' }
  const later = { id: 'later', show_date: '2026-12-31' }
  const all = [later, tonight, last, { id: 'undated', show_date: null }]
  const kit = (id: string, status: string) => ({ status, show: { id } })

  it('picks today’s show on the day itself, with or without a kit', () => {
    expect(nextMerchShow(all, [], today)?.id).toBe('tonight')
    expect(nextMerchShow(all, [kit('tonight', 'open')], today)?.id).toBe('tonight')
    expect(nextMerchShow(all, [kit('tonight', 'closed')], today)?.id).toBe('tonight')
  })
  it('moves on once today’s kit is approved', () => {
    expect(nextMerchShow(all, [kit('tonight', 'approved')], today)?.id).toBe('later')
  })
  it('keeps last night’s stall in reach after midnight until it’s closed', () => {
    expect(nextMerchShow(all, [kit('last', 'open')], today)?.id).toBe('last')
    expect(nextMerchShow(all, [kit('last', 'closed')], today)?.id).toBe('tonight')
    expect(nextMerchShow(all, [kit('last', 'open'), kit('tonight', 'open')], today)?.id).toBe('tonight')
  })
  it('does not let a kit packed early for a later show hide today’s', () => {
    expect(nextMerchShow(all, [kit('later', 'open')], today)?.id).toBe('tonight')
  })
  it('is empty with nothing coming up', () => {
    expect(nextMerchShow([last], [], today)).toBeNull()
  })
})
