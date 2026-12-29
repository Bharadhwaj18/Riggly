// Offline merch orders: what a new order needs before it can be saved, and what to say about its emails.
// Free of the database so it can be tested on its own. The phone app has the same file; keep them in step.

export type OrderPayment = 'paid' | 'unpaid' | 'giveaway'
export type OrderMethod = 'cash' | 'upi' | 'card'

export interface OrderCustomer {
  name: string
  phone: string
  email: string
  address: string
  city: string
  state: string
  pincode: string
}

export interface OfflineOrderInput {
  /** Made once per form, so saving twice adds one order. */
  key: string
  customer: OrderCustomer
  lines: { variantId: string; qty: number }[]
  total: number
  payment: OrderPayment
  method: OrderMethod
  heldBy?: string | null
  proofPaths?: string[]
}

/** What happened to the customer's email: sent, tried and failed, they gave no address, or this workspace sends none. */
export type EmailOutcome = 'sent' | 'failed' | 'no_address' | 'off'

/** Couriers an order can ship with (the band website has the same list). */
export const CARRIERS = ['India Post', 'Delhivery'] as const
export type Carrier = (typeof CARRIERS)[number]

/** The courier a name means. Orders shipped before there was a choice were all India Post, so that is the default. */
export function carrierFrom(value: unknown): Carrier {
  return /delhivery/i.test(String(value ?? '')) ? 'Delhivery' : 'India Post'
}

/** A hint for the tracking number box. */
export function trackingHint(carrier: Carrier): string {
  return carrier === 'Delhivery' ? 'Tracking (waybill) number' : 'e.g. EK123456789IN'
}

export const EMPTY_CUSTOMER: OrderCustomer = { name: '', phone: '', email: '', address: '', city: '', state: '', pincode: '' }

/** What's missing or wrong in the customer's details, or null. */
export function customerProblem(c: OrderCustomer): string | null {
  if (!c.name.trim()) return 'Add the customer’s name.'
  if (!c.phone.trim() && !c.email.trim()) return 'Add a phone number or an email.'
  if (c.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) return 'That email doesn’t look right.'
  if (!c.address.trim()) return 'Add the address to ship to.'
  if (!c.city.trim()) return 'Add the city.'
  if (!c.pincode.trim()) return 'Add the pincode.'
  return null
}

/** Why an order can't be saved yet, or null. `proofs` is how many UPI photos have been added. */
export function orderProblem(o: Pick<OfflineOrderInput, 'customer' | 'lines' | 'total' | 'payment' | 'method'>, proofs: number): string | null {
  if (!o.lines.some(l => l.qty > 0)) return 'Pick what they’re getting first.'
  const details = customerProblem(o.customer)
  if (details) return details
  if (o.payment !== 'giveaway' && !(o.total > 0)) return 'Add the amount, or make it a giveaway.'
  if (o.payment === 'paid' && o.method === 'upi' && proofs === 0) return 'Add a photo of the UPI payment first.'
  return null
}

const EMAIL_NOTES: Record<EmailOutcome, string> = {
  sent: 'The customer has been emailed.',
  failed: 'The email couldn’t be sent, so let the customer know yourself.',
  no_address: 'There’s no email for this customer, so let them know yourself.',
  off: 'This workspace doesn’t send customer emails, so let them know yourself.',
}
export const emailNote = (e: EmailOutcome | undefined): string => (e ? EMAIL_NOTES[e] : '')

type DeletableOrder = { source: string; payment: string; status: string; refund_in_finance: boolean }

/** Why an order can't be deleted yet, or null. A website order's customer has to hear about it, which cancelling does. */
export function deleteOrderBlocked(o: DeletableOrder): string | null {
  return o.source === 'website' && o.status !== 'cancelled' ? 'Cancel this website order first, so the customer is told. Then you can delete it.' : null
}

/** What deleting an order does, for the "are you sure?" question. */
export function deleteOrderNote(o: DeletableOrder): string {
  const does = o.status === 'cancelled'
    ? o.refund_in_finance ? 'Its money stays in Finance, so take the refund off there if you haven’t yet.' : 'Its stock is already back.'
    : o.payment === 'paid' ? 'Its stock goes back and any money approved for it comes out of Finance. The customer isn’t told.'
      : `Its stock goes back${o.status === 'shipped' || o.status === 'delivered' ? ', even though it was shipped' : ''}. The customer isn’t told.`
  return `${does} This can’t be undone.`
}
