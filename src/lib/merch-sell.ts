// Logging merch that goes out one at a time, away from a show: a sale, a family sale (at cost) or a giveaway.
// The rules behind the form, kept free of React and the database so they can be tested on their own.

import { atHome, outInKits, statsByVariant, statsFor, variantPrice, type MerchItem, type MerchKit, type MerchKitLine, type MerchMove, type MerchVariant } from '@/lib/merch'

/** How it went out. Giveaways are stock changes, not sales, so only the first two are stored on a sale. */
export type SellKind = 'normal' | 'family' | 'giveaway'
export type SaleType = Exclude<SellKind, 'giveaway'>

export interface SellSize {
  id: string
  label: string
  price: number
  /** What one cost to make, on average; null when no restock recorded a cost. */
  cost: number | null
  /** At home, not counting what's packed for a show. */
  left: number
}
export interface SellItem { id: string; name: string; sizes: SellSize[] }

/** One row of the form. An empty itemId or sizeId hasn't been picked yet. */
export interface SellLine { itemId: string; sizeId: string; qty: number }
export const emptyLine = (): SellLine => ({ itemId: '', sizeId: '', qty: 1 })

/** What can be picked in the form: current items and sizes, with their price, cost and how many are at home. */
export function sellItems({ items, variants, moves, kits, kitLines }: {
  items: Pick<MerchItem, 'id' | 'name' | 'price' | 'archived_at'>[]
  variants: Pick<MerchVariant, 'id' | 'item_id' | 'label' | 'price' | 'archived_at'>[]
  moves: Pick<MerchMove, 'variant_id' | 'qty' | 'reason' | 'unit_cost' | 'unit_price' | 'kit_id'>[]
  kits: Pick<MerchKit, 'id' | 'status'>[]
  kitLines: Pick<MerchKitLine, 'kit_id' | 'variant_id' | 'taken' | 'returned'>[]
}): SellItem[] {
  const stats = statsByVariant(moves)
  const out = outInKits(kits, kitLines, moves)
  return items.filter(i => !i.archived_at).map(i => ({
    id: i.id,
    name: i.name,
    sizes: variants.filter(v => v.item_id === i.id && !v.archived_at).map(v => ({
      id: v.id, label: v.label, price: variantPrice(i, v), cost: statsFor(stats, v.id).avgCost, left: atHome(stats, out, v.id),
    })),
  })).filter(i => i.sizes.length > 0)
}

/**
 * A line's price or cost: its size's, or before a size is picked, the one every size shares, so the total moves as soon
 * as an item is chosen. Undefined when it can't be known yet.
 */
function each<K extends 'price' | 'cost'>(items: SellItem[], line: SellLine, key: K): SellSize[K] | undefined {
  const sizes = items.find(i => i.id === line.itemId)?.sizes ?? []
  if (line.sizeId) return sizes.find(s => s.id === line.sizeId)?.[key]
  return sizes.every(s => s[key] === sizes[0][key]) ? sizes[0]?.[key] : undefined
}
const round2 = (n: number) => Math.round(n * 100) / 100

/** Picking an item: when it only comes in one size, that size is picked too. */
export function pickItem(items: SellItem[], itemId: string): SellLine {
  const sizes = items.find(i => i.id === itemId)?.sizes ?? []
  return { itemId, sizeId: sizes.length === 1 ? sizes[0].id : '', qty: 1 }
}

/** The lines as units per size, the way they're saved: rows for the same size are added together. */
export function sellUnits(lines: SellLine[]): { variantId: string; qty: number }[] {
  const out = new Map<string, number>()
  for (const l of lines) if (l.sizeId && l.qty > 0) out.set(l.sizeId, (out.get(l.sizeId) ?? 0) + l.qty)
  return [...out].map(([variantId, qty]) => ({ variantId, qty }))
}

/**
 * The amounts to show: `full` at the usual prices, and `amount` to fill in for this kind of sale. A family sale costs
 * what the items cost to make; `amount` is null when one of them has no recorded cost, so it has to be typed in.
 */
export function sellTotals(items: SellItem[], lines: SellLine[], kind: SellKind): { full: number; amount: number | null } {
  let full = 0
  let cost: number | null = 0
  for (const l of lines) {
    full += l.qty * (each(items, l, 'price') ?? 0)
    const c = each(items, l, 'cost')
    if (c !== undefined) cost = cost === null || c === null ? null : cost + l.qty * c
  }
  full = round2(full)
  return { full, amount: kind === 'giveaway' ? 0 : kind === 'family' ? (cost === null ? null : round2(cost)) : full }
}

/** Sizes with more going out than there are at home. It's only a warning: the count may be what's wrong. */
export function sellShort(items: SellItem[], lines: SellLine[]): { name: string; label: string; short: number }[] {
  return sellUnits(lines).flatMap(u => {
    const item = items.find(i => i.sizes.some(s => s.id === u.variantId))
    const size = item?.sizes.find(s => s.id === u.variantId)
    return item && size && u.qty > size.left ? [{ name: item.name, label: size.label, short: u.qty - Math.max(0, size.left) }] : []
  })
}

/** What still needs doing before it can be saved, or null. */
export function sellProblem(lines: SellLine[], kind: SellKind, amount: string): string | null {
  const picked = lines.filter(l => l.itemId)
  if (!picked.length) return 'Pick an item first.'
  if (picked.some(l => !l.sizeId)) return 'Pick a size.'
  if (kind === 'giveaway') return null
  const n = Number(amount)
  if (amount.trim() === '' || !Number.isFinite(n) || n < 0) return 'Enter how much they paid.'
  return n === 0 ? 'If they paid nothing, log it as a giveaway.' : null
}

/** What one unit sold for, for the stock log: a family sale's is its cost, so reports don't count a profit on it. */
export const soldPrice = (type: SaleType, price: number, cost: number | null): number => (type === 'family' && cost !== null ? cost : price)
