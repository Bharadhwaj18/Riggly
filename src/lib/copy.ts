/** Text we put on the clipboard. The phone app has the same file; keep them in step. */

/**
 * A phone number the way forms want it: digits only, and no +91 or leading 0 on an Indian number. Anything that
 * isn't one plain number (two numbers, a note beside it) is copied as it was typed.
 */
export function phoneForCopy(phone: string): string {
  const raw = phone.trim()
  if (!/^\+?[\d\s().-]+$/.test(raw)) return raw
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  if (digits.length > 13) return raw
  return raw.startsWith('+') ? `+${digits}` : digits
}

export interface OrderForCopy {
  website_order_id: string
  customer_name: string
  email: string | null
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  pincode: string | null
}

/** The order number people see: the first part of a made-up id, or a real one (like a giveaway number) as it is. */
export const orderRef = (id: string): string => (/^[A-Z]{2,}-/.test(id) ? id : id.slice(0, 8))

/** Name, address and phone, laid out as they'd go on a parcel. */
export function shippingLabel(o: OrderForCopy): string {
  const region = [o.state, o.pincode].filter(Boolean).join(' ')
  return [
    o.customer_name,
    o.address?.trim(),
    [o.city, region].filter(Boolean).join(', '),
    o.phone && `Phone: ${phoneForCopy(o.phone)}`,
  ].filter(Boolean).join('\n')
}

/** The label plus the email, what was bought and the order number, for whoever is packing. */
export function orderDetails(o: OrderForCopy, lines: { item: string | null; label: string | null; qty: number }[]): string {
  return [
    [shippingLabel(o), o.email && `Email: ${o.email}`].filter(Boolean).join('\n'),
    lines.map(l => `${l.qty} × ${l.item ?? 'Item'}${l.label ? ` (${l.label})` : ''}`).join('\n'),
    `Order #${orderRef(o.website_order_id)}`,
  ].filter(Boolean).join('\n\n')
}
