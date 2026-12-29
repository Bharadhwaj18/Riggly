import { describe, expect, it } from 'vitest'
import { emptyLine, pickItem, sellItems, sellProblem, sellShort, sellTotals, sellUnits, soldPrice, type SellItem } from './merch-sell'

const items: SellItem[] = [
  { id: 'tee', name: 'Tee', sizes: [{ id: 'm', label: 'M', price: 800, cost: 266.67, left: 3 }, { id: 'l', label: 'L', price: 900, cost: 300, left: 0 }] },
  { id: 'tote', name: 'Tote', sizes: [{ id: 'one', label: 'One size', price: 500, cost: null, left: 5 }] },
]
const line = (itemId: string, sizeId: string, qty = 1) => ({ itemId, sizeId, qty })

describe('sellItems', () => {
  const variant = (id: string, item_id: string, o: object = {}) => ({ id, item_id, label: id, price: null, archived_at: null, ...o })
  const move = (variant_id: string, qty: number, reason: string, unit_cost: number | null = null) => ({ variant_id, qty, reason, unit_cost, unit_price: null, kit_id: null })
  it('gives each size its price, average cost and what is at home, leaving out what is packed for a show', () => {
    expect(sellItems({
      items: [{ id: 'tee', name: 'Tee', price: 800, archived_at: null }],
      variants: [variant('m', 'tee'), variant('xl', 'tee', { price: 900 })],
      moves: [move('m', 10, 'restock', 200), move('m', 10, 'restock', 300), move('m', -1, 'sale'), move('xl', 2, 'restock')],
      kits: [{ id: 'k', status: 'open' }],
      kitLines: [{ kit_id: 'k', variant_id: 'm', taken: 4, returned: null }],
    })).toEqual([{ id: 'tee', name: 'Tee', sizes: [{ id: 'm', label: 'm', price: 800, cost: 250, left: 15 }, { id: 'xl', label: 'xl', price: 900, cost: null, left: 2 }] }])
  })
  it('leaves out archived items and sizes, and items with nothing to pick', () => {
    const old = '2026-01-01'
    expect(sellItems({
      items: [{ id: 'a', name: 'A', price: 1, archived_at: old }, { id: 'b', name: 'B', price: 1, archived_at: null }],
      variants: [variant('a1', 'a'), variant('b1', 'b', { archived_at: old })], moves: [], kits: [], kitLines: [],
    })).toEqual([])
  })
})

describe('pickItem', () => {
  it('picks the size too when there is only one', () => {
    expect(pickItem(items, 'tote')).toEqual(line('tote', 'one'))
    expect(pickItem(items, 'tee')).toEqual(line('tee', ''))
  })
})

describe('sellTotals', () => {
  const lines = [line('tee', 'm', 3), line('tee', 'l')]
  it('uses the usual prices for a sale, cost for family, and nothing for a giveaway', () => {
    expect(sellTotals(items, lines, 'normal')).toEqual({ full: 3300, amount: 3300 })
    expect(sellTotals(items, lines, 'family')).toEqual({ full: 3300, amount: 1100.01 })
    expect(sellTotals(items, lines, 'giveaway')).toEqual({ full: 3300, amount: 0 })
  })
  it('suggests no family amount when any item has no recorded cost, in either order', () => {
    expect(sellTotals(items, [line('tote', 'one'), line('tee', 'm')], 'family').amount).toBeNull()
    expect(sellTotals(items, [line('tee', 'm'), line('tote', 'one')], 'family').amount).toBeNull()
  })
  it('counts an item before its size is picked, when every size is the same price', () => {
    const same: SellItem[] = [{ id: 'cap', name: 'Cap', sizes: [{ id: 's', label: 'S', price: 400, cost: 100, left: 1 }, { id: 'b', label: 'L', price: 400, cost: 100, left: 1 }] }]
    expect(sellTotals(same, [line('cap', '', 2)], 'normal')).toEqual({ full: 800, amount: 800 })
    expect(sellTotals(same, [line('cap', '', 2)], 'family').amount).toBe(200)
  })
  it('waits for the size when prices differ, and ignores empty rows', () => {
    expect(sellTotals(items, [line('tee', ''), emptyLine()], 'normal')).toEqual({ full: 0, amount: 0 })
  })
})

describe('sellUnits and sellShort', () => {
  it('adds rows for the same size together', () => {
    expect(sellUnits([line('tee', 'm', 2), line('tee', 'm', 2), emptyLine()])).toEqual([{ variantId: 'm', qty: 4 }])
  })
  it('says which sizes there are not enough of', () => {
    expect(sellShort(items, [line('tee', 'm', 2), line('tee', 'm', 2), line('tee', 'l'), line('tote', 'one', 5)]))
      .toEqual([{ name: 'Tee', label: 'M', short: 1 }, { name: 'Tee', label: 'L', short: 1 }])
  })
})

describe('sellProblem', () => {
  it('asks for what is missing, one thing at a time', () => {
    expect(sellProblem([emptyLine()], 'normal', '')).toBe('Pick an item first.')
    expect(sellProblem([line('tee', '')], 'normal', '800')).toBe('Pick a size.')
    expect(sellProblem([line('tee', 'm')], 'family', '')).toBe('Enter how much they paid.')
    expect(sellProblem([line('tee', 'm')], 'normal', '-5')).toBe('Enter how much they paid.')
    expect(sellProblem([line('tee', 'm')], 'normal', '0')).toMatch(/giveaway/)
    expect(sellProblem([line('tee', 'm')], 'normal', '750')).toBeNull()
  })
  it('needs no amount for a giveaway', () => {
    expect(sellProblem([line('tee', 'm')], 'giveaway', '')).toBeNull()
  })
})

describe('soldPrice', () => {
  it('is the cost for family, and the usual price otherwise or when the cost is not known', () => {
    expect(soldPrice('normal', 800, 300)).toBe(800)
    expect(soldPrice('family', 800, 300)).toBe(300)
    expect(soldPrice('family', 800, null)).toBe(800)
  })
})
