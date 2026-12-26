import { describe, expect, it } from 'vitest'
import { changesHowItCounts, countedInSplit, lateEntryProblem, lateTotal } from './late-entries'

const SPLIT = '2026-01-10T10:00:00+00:00'
const before = '2026-01-10T09:59:59.9+00:00'
const after = '2026-01-10T10:00:01+00:00'

describe('entries on a show that’s been split', () => {
  it('takes new entries, in or out', () => {
    expect(lateEntryProblem(SPLIT, 'travel')).toBeNull()
    expect(lateEntryProblem(SPLIT, null)).toBeNull()
  })
  it('refuses paid-from-pocket ones, since only a split pays those back', () => {
    expect(lateEntryProblem(SPLIT, 'reimbursement')).toMatch(/nobody would be paid back/)
    expect(lateEntryProblem(null, 'reimbursement')).toBeNull()
  })
  it('refuses to move an older entry on, but not a newer one', () => {
    expect(lateEntryProblem(SPLIT, 'travel', before)).toMatch(/older than/)
    expect(lateEntryProblem(SPLIT, 'travel', after)).toBeNull()
  })
  it('locks what the split used and its payouts, not what came later', () => {
    expect(countedInSplit({ created_at: before, category: 'show_fee' }, SPLIT)).toBe(true)
    expect(countedInSplit({ created_at: SPLIT, category: 'show_fee' }, SPLIT)).toBe(true)
    expect(countedInSplit({ created_at: after, category: 'split' }, SPLIT)).toBe(true)
    expect(countedInSplit({ created_at: after, category: 'travel' }, SPLIT)).toBe(false)
    expect(countedInSplit({ created_at: before, category: 'split' }, null)).toBe(false)
  })
  it('counts one that was still to be paid when the show was split, since it was set aside', () => {
    const paid = { created_at: after, category: 'travel', pending_since: before }
    expect(countedInSplit(paid, SPLIT)).toBe(true)
    expect(lateTotal([{ ...paid, amount: -140 }], SPLIT)).toBe(0)
    expect(countedInSplit({ ...paid, pending_since: after }, SPLIT)).toBe(false)
  })
  it('won’t let a locked entry change to a kind that’s counted differently', () => {
    expect(changesHowItCounts('travel', 'food')).toBe(false)
    expect(changesHowItCounts('travel', 'reimbursement')).toBe(true)
    expect(changesHowItCounts('split', null)).toBe(true)
    expect(changesHowItCounts('split', 'split')).toBe(false)
  })
  it('adds up only what came after the split', () => {
    const e = (amount: number, created_at: string, category: string | null = null) => ({ amount, created_at, category })
    expect(lateTotal([e(1000, before), e(-800, after, 'split'), e(500.1, after), e(-200.05, after)], SPLIT)).toBe(300.05)
    expect(lateTotal([e(1000, after)], null)).toBe(0)
  })
})
