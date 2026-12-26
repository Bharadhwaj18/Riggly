import { PAYOUT_KEYS, REIMBURSEMENT_KEY } from './settings'

// A show can still get entries after it's been split. The split itself never changes: everyone keeps the share they
// got, and a late entry goes into (or comes out of) the Band Fund.

/** `pending_since`: it was pending first, since then. A split after that already set it aside. */
interface Entry { created_at: string; category: string | null; pending_since?: string | null }

/** Did the split use this entry (or create it, for a payout)? Then its amount, show and holder can't change any more. */
export function countedInSplit(entry: Entry, splitAt: string | null | undefined): boolean {
  if (!splitAt) return false
  return PAYOUT_KEYS.has(entry.category ?? '') || Date.parse(entry.pending_since ?? entry.created_at) <= Date.parse(splitAt)
}

/** Why an entry can't go onto this show, or null if it can. `createdAt` is set when an entry that already exists is moved there. */
export function lateEntryProblem(splitAt: string | null | undefined, category: string | null | undefined, createdAt?: string): string | null {
  if (!splitAt) return null
  if (category === REIMBURSEMENT_KEY) return 'This show is already split, so nobody would be paid back. Pick another kind, and choose who paid.'
  if (createdAt && Date.parse(createdAt) <= Date.parse(splitAt)) return 'This entry is older than that show’s split, so it can’t be moved onto it.'
  return null
}

/** Paid-from-pocket and payout entries are counted differently, so a locked entry can't become one or stop being one. */
export function changesHowItCounts(before: string | null | undefined, after: string | null | undefined): boolean {
  const special = (c: string | null | undefined) => c === REIMBURSEMENT_KEY || PAYOUT_KEYS.has(c ?? '')
  return (before ?? null) !== (after ?? null) && (special(before) || special(after))
}

/** What late entries added to the Band Fund (minus means they took from it). */
export function lateTotal(entries: (Entry & { amount: number })[], splitAt: string | null | undefined): number {
  if (!splitAt) return 0
  return Math.round(entries.filter(e => !countedInSplit(e, splitAt)).reduce((n, e) => n + e.amount, 0) * 100) / 100
}
