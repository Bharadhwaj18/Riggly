import { describe, expect, it } from 'vitest'
import { netToSplit, pendingProblem, pendingTotal, setAsideInSplit, toComeIn, toPay } from './pending-entries'

const SPLIT = '2026-01-10T10:00:00+00:00'

describe('payments still pending', () => {
  it('takes off what’s still to be paid before a split, but never adds what hasn’t come in', () => {
    expect(netToSplit([{ amount: 1000 }, { amount: -100 }], [{ amount: -140 }, { amount: 500 }])).toBe(760)
    expect(netToSplit([], [{ amount: 500 }])).toBe(0)
    expect(netToSplit([{ amount: 0.3 }], [{ amount: -0.1 }])).toBe(0.2)
  })
  it('totals each direction as a plain amount', () => {
    const list = [{ amount: -140 }, { amount: -10.5 }, { amount: 500 }]
    expect([pendingTotal(toPay(list)), pendingTotal(toComeIn(list))]).toEqual([150.5, 500])
  })
  it('knows which ones a split already set aside', () => {
    expect(setAsideInSplit({ amount: -140, created_at: '2026-01-09T00:00:00Z' }, SPLIT)).toBe(true)
    expect(setAsideInSplit({ amount: 140, created_at: '2026-01-09T00:00:00Z' }, SPLIT)).toBe(false)
    expect(setAsideInSplit({ amount: -140, created_at: '2026-01-11T00:00:00Z' }, SPLIT)).toBe(false)
    expect(setAsideInSplit({ amount: -140, created_at: '2026-01-09T00:00:00Z' }, null)).toBe(false)
  })
  it('refuses kinds that have already been paid', () => {
    expect(pendingProblem('reimbursement')).toMatch(/already paid/)
    expect(pendingProblem('split')).toMatch(/can’t be pending/)
    expect(pendingProblem('travel')).toBeNull()
    expect(pendingProblem(null)).toBeNull()
  })
})
