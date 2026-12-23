import { describe, expect, it } from 'vitest'
import { byId, historyFromParams, historyQuery, summariseSums, type CategorySum } from './ledger'
import { summarise } from './totals'

const id = '11111111-2222-4333-8444-555555555555'

describe('summariseSums', () => {
  it('matches adding up the entries one by one', () => {
    const entries = [
      { amount: 1000, category: 'fund' }, { amount: -250.5, category: 'fund' }, { amount: -40, category: null },
      { amount: -300, category: 'split' }, { amount: 75, category: 'balance_reimbursement' }, { amount: 500, category: 'transfer' }, { amount: -9, category: 'correction' },
    ]
    const sums = new Map<string | null, CategorySum>()
    for (const e of entries) {
      const s = sums.get(e.category) ?? { category: e.category, money_in: 0, money_out: 0, entries: 0 }
      sums.set(e.category, { ...s, entries: s.entries + 1, money_in: s.money_in + Math.max(e.amount, 0), money_out: s.money_out + Math.max(-e.amount, 0) })
    }
    expect(summariseSums([...sums.values()])).toEqual(summarise(entries))
  })
})

describe('history address', () => {
  it('goes to the address and back', () => {
    const filters = { dir: 'out' as const, kind: 'show' as const, holder: `acct:${id}`, category: 'food', tag: 'goa tour', project: id, q: 'cab & fuel' }
    const back = historyFromParams(Object.fromEntries(new URLSearchParams(historyQuery(filters, 300))))
    expect(back).toEqual({ filters, show: 300 })
  })
  it('ignores anything unexpected', () => {
    expect(historyFromParams({ dir: 'sideways', who: 'x', project: 'y', show: '-5' })).toEqual({ filters: { dir: null, kind: null, holder: null, category: null, tag: null, project: null, q: '' }, show: 100 })
    expect(historyFromParams({ show: 'abc' }).show).toBe(100)
  })
  it('is empty with no filters', () => expect(historyQuery(historyFromParams({}).filters)).toBe(''))
})

it('byId rounds to paise', () => expect(byId([{ id: 'a', n: 0.1 + 0.2 }], r => r.n)).toEqual({ a: 0.3 }))
