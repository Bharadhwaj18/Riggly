import { describe, expect, it } from 'vitest'
import { orderDetails, phoneForCopy, shippingLabel } from './copy'

const order = {
  website_order_id: 'abcdef1234567', customer_name: 'Asha Rao', email: 'asha@example.com', phone: '+91 98765 43210',
  address: '12, 4th Cross', city: 'Bengaluru', state: 'Karnataka', pincode: '560038',
}

describe('phoneForCopy', () => {
  it('leaves ten digits for an Indian number', () => {
    for (const p of ['9876543210', '+91 98765 43210', '91-98765-43210', '098765 43210']) expect(phoneForCopy(p)).toBe('9876543210')
  })
  it('keeps the country code on other numbers', () => expect(phoneForCopy('+44 20 7946 0958')).toBe('+442079460958'))
  it('leaves anything else as typed', () => {
    expect(phoneForCopy('98765 43210 / 91234 56789')).toBe('98765 43210 / 91234 56789')
    expect(phoneForCopy('9876543210 (Pavan)')).toBe('9876543210 (Pavan)')
  })
})

describe('order text', () => {
  it('lays out a label', () => expect(shippingLabel(order)).toBe('Asha Rao\n12, 4th Cross\nBengaluru, Karnataka 560038\nPhone: 9876543210'))
  it('skips what is missing', () => expect(shippingLabel({ ...order, address: null, city: null, state: null, phone: null })).toBe('Asha Rao\n560038'))
  it('adds the items and order number', () => expect(orderDetails(order, [{ item: 'Tee', label: 'L', qty: 2 }])).toBe(
    'Asha Rao\n12, 4th Cross\nBengaluru, Karnataka 560038\nPhone: 9876543210\nEmail: asha@example.com\n\n2 × Tee (L)\n\nOrder #abcdef12'))
})
