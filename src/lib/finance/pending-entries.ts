import { REIMBURSEMENT_KEY, PAYOUT_KEYS } from './settings'

// Payments that haven't happened yet: what the band still has to pay (minus) or is still owed (plus). They're kept
// apart from the real entries, so nobody's balance counts them until they're marked paid.

interface Pending { amount: number; show_id?: string | null }

const round2 = (n: number) => Math.round(n * 100) / 100

/** Only what's still to be paid is set aside by a split. Money that hasn't come in can't be shared out yet. */
export const toPay = <T extends Pending>(entries: T[]): T[] => entries.filter(e => e.amount < 0)
export const toComeIn = <T extends Pending>(entries: T[]): T[] => entries.filter(e => e.amount > 0)

/** What a list adds up to, as a positive number. */
export const pendingTotal = (entries: Pending[]) => round2(Math.abs(entries.reduce((n, e) => n + e.amount, 0)))

/** What there is to split for a show: its real entries, less what still has to be paid for it. */
export const netToSplit = (entries: { amount: number }[], pending: Pending[]) =>
  round2([...entries, ...toPay(pending)].reduce((n, e) => n + e.amount, 0))

/** Did the show's split already set this aside? Then its amount, show and holder can't change any more. */
export function setAsideInSplit(entry: { amount: number; created_at: string }, splitAt: string | null | undefined): boolean {
  return !!splitAt && entry.amount < 0 && Date.parse(entry.created_at) <= Date.parse(splitAt)
}

/** Why an entry of this kind can't be pending, or null if it can. */
export function pendingProblem(category: string | null | undefined): string | null {
  if (category === REIMBURSEMENT_KEY) return 'Paid from pocket means someone has already paid, so it can’t be pending.'
  if (PAYOUT_KEYS.has(category ?? '') || category === 'transfer' || category === 'correction') return 'This kind of entry can’t be pending.'
  return null
}
