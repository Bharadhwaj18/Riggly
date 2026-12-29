// Which details of an order can be edited after it's placed, and what's wrong with a change.

export const EDITABLE = ['customer_name', 'phone', 'email', 'address', 'city', 'state', 'pincode', 'carrier', 'tracking_number', 'notes'] as const
export type OrderChanges = Partial<Record<(typeof EDITABLE)[number], string>>

/** Only the details that can be edited, so nothing else (like an amount) is ever sent along. */
export function pickChanges(changes: OrderChanges): Record<string, string> {
  return Object.fromEntries(EDITABLE.flatMap(k => (typeof changes?.[k] === 'string' ? [[k, changes[k] as string]] : [])))
}

/** What's different from what's saved. */
export function changesFrom(before: Partial<Record<(typeof EDITABLE)[number], string | null>>, after: OrderChanges): OrderChanges {
  return Object.fromEntries(EDITABLE.filter(k => after[k] !== undefined && after[k]!.trim() !== (before[k] ?? '').trim()).map(k => [k, after[k]!.trim()]))
}

export function changesProblem(changes: OrderChanges): string | null {
  const c = pickChanges(changes)
  if (c.customer_name !== undefined && !c.customer_name.trim()) return 'Add the customer’s name.'
  if (c.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) return 'That email doesn’t look right.'
  return null
}
