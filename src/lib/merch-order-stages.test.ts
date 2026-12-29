import { expect, it } from 'vitest'
import { backStep, canMove, indiaDay, needsSending, nextStep } from './merch-order-stages'

const o = (status: string, shipped_at: string | null = null) => ({ status, shipped_at, packed_at: null })

it('walks an order through every stage, asking for the courier once', () => {
  expect(nextStep(o('paid'))).toMatchObject({ to: 'packed', ship: false })
  expect(nextStep(o('packed'))).toMatchObject({ to: 'shipped', ship: true })
  expect(nextStep(o('shipped', '2026-01-01'))).toMatchObject({ to: 'delivered', ship: false })
  expect(nextStep(o('delivered', '2026-01-01'))).toBeNull()
  expect(nextStep(o('cancelled'))).toBeNull()
})
it('doesn’t email the customer again when a sent order was moved back', () => {
  expect(nextStep(o('packed', '2026-01-01'))).toMatchObject({ to: 'shipped', ship: false })
})
it('goes back one stage', () => {
  expect([backStep(o('paid')), backStep(o('packed')), backStep(o('delivered')), backStep(o('cancelled'))]).toEqual([null, 'paid', 'shipped', null])
})
it('can still ship before the stages SQL has been run', () => {
  const old = { status: 'paid', shipped_at: null }
  expect(nextStep(old)).toMatchObject({ to: 'shipped', ship: true })
  expect(backStep({ status: 'shipped', shipped_at: '2026-01-01' })).toBeNull()
})
it('only allows real stages', () => {
  expect([canMove('paid', 'packed'), canMove('paid', 'paid'), canMove('paid', 'cancelled'), canMove('cancelled', 'paid')]).toEqual([true, false, false, false])
})
it('counts pending and packed as still to send', () => {
  expect(['paid', 'packed', 'shipped', 'delivered', 'cancelled'].filter(status => needsSending({ status }))).toEqual(['paid', 'packed'])
})
it('uses the day in India', () => {
  expect(indiaDay('2026-01-01T20:00:00Z')).toBe('2026-01-02')
  expect(indiaDay('2026-01-01T10:00:00Z')).toBe('2026-01-01')
})
