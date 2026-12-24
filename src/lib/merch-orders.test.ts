import { describe, expect, it } from 'vitest'
import { orderRef } from './copy'
import { carrierFrom, customerProblem, orderProblem, deleteOrderBlocked, deleteOrderNote } from './merch-orders'

const customer = { name: 'Asha', phone: '9876543210', email: '', address: '12, 4th Cross', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' }
const order = { customer, lines: [{ variantId: 'v', qty: 1 }], total: 800, payment: 'paid' as const, method: 'cash' as const }

describe('customerProblem', () => {
  it('accepts a phone or an email', () => {
    expect(customerProblem(customer)).toBeNull()
    expect(customerProblem({ ...customer, phone: '', email: 'a@b.in' })).toBeNull()
    expect(customerProblem({ ...customer, phone: '' })).toMatch(/phone number or an email/)
  })
  it('catches a mistyped email', () => expect(customerProblem({ ...customer, email: 'asha@gmail' })).toMatch(/doesn’t look right/))
  it('needs somewhere to ship to', () => {
    expect(customerProblem({ ...customer, address: ' ' })).toMatch(/address/)
    expect(customerProblem({ ...customer, pincode: '' })).toMatch(/pincode/)
  })
})

describe('orderProblem', () => {
  it('needs items', () => expect(orderProblem({ ...order, lines: [{ variantId: 'v', qty: 0 }] }, 0)).toMatch(/Pick what/))
  it('needs a UPI photo only when UPI was paid', () => {
    expect(orderProblem({ ...order, method: 'upi' }, 0)).toMatch(/photo/)
    expect(orderProblem({ ...order, method: 'upi' }, 1)).toBeNull()
    expect(orderProblem({ ...order, method: 'upi', payment: 'unpaid' }, 0)).toBeNull()
  })
  it('needs an amount unless it’s a giveaway', () => {
    expect(orderProblem({ ...order, total: 0 }, 0)).toMatch(/amount/)
    expect(orderProblem({ ...order, total: 0, payment: 'giveaway' }, 0)).toBeNull()
  })
})

describe('orderRef', () => {
  it('shortens made-up ids and keeps real order numbers', () => {
    expect(orderRef('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe('0f8fad5b')
    expect(orderRef('TAR-GW-2412-001')).toBe('TAR-GW-2412-001')
  })
})

describe('carrierFrom', () => {
  it('knows both couriers whatever the spelling', () => {
    expect(carrierFrom('Delhivery')).toBe('Delhivery')
    expect(carrierFrom('  delhivery ')).toBe('Delhivery')
    expect(carrierFrom('India Post')).toBe('India Post')
    expect(carrierFrom('indiapost')).toBe('India Post')
  })
  it('falls back to India Post when there is no choice', () => {
    expect(carrierFrom(undefined)).toBe('India Post')
    expect(carrierFrom('')).toBe('India Post')
    expect(carrierFrom('Blue Dart')).toBe('India Post')
  })
})

describe('deleting an order', () => {
  const order = { source: 'offline', payment: 'paid', status: 'paid', refund_in_finance: false }
  it('makes website orders be cancelled first', () => {
    expect(deleteOrderBlocked({ ...order, source: 'website' })).toMatch(/Cancel/)
    expect(deleteOrderBlocked({ ...order, source: 'website', status: 'shipped' })).toMatch(/Cancel/)
    expect(deleteOrderBlocked({ ...order, source: 'website', status: 'cancelled' })).toBeNull()
    expect(deleteOrderBlocked(order)).toBeNull()
  })
  it('says what happens to the stock and the money', () => {
    expect(deleteOrderNote(order)).toMatch(/stock goes back.*out of Finance/)
    expect(deleteOrderNote({ ...order, payment: 'giveaway', status: 'shipped' })).toMatch(/stock goes back, even though it was shipped/)
    expect(deleteOrderNote({ ...order, status: 'cancelled' })).toMatch(/already back/)
    expect(deleteOrderNote({ ...order, status: 'cancelled', refund_in_finance: true })).toMatch(/stays in Finance/)
  })
})
