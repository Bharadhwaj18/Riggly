import type { Database } from './database'

// The canonical "show" entity — one row per gig, whatever else hangs off
// it (a setlist via setlists.show_id, finance transactions via
// finance_transactions.show_id). Used across Shows, Setlists, and Finance.
export type Show = Database['public']['Tables']['shows']['Row']
export type ShowInsert = Omit<Show, 'id' | 'created_at' | 'updated_at' | 'created_by' | 'updated_by' | 'split_at'>
export type ShowUpdate = Partial<ShowInsert>

// The booking pipeline a private-show inquiry moves through before/after it
// becomes a confirmed gig. Free-text-but-app-controlled, same convention as
// finance_transactions.category (see the workspace money settings in lib/finance/settings.ts).
export const BOOKING_STATUSES = ['Inquiry', 'Quotation Shared', 'Confirmed', 'Advance Received', 'Completed'] as const
export type BookingStatus = typeof BOOKING_STATUSES[number]

// An enquiry that never became a show. Kept (with its date, venue, contact, quote and notes) but outside
// the pipeline above: hidden from upcoming/played, stats, the calendar, Today and reminders, and listed
// under its own "Didn't happen" tab on Shows.
export const DIDNT_HAPPEN = 'Didn’t happen'
export const ALL_SHOW_STATUSES: readonly string[] = [...BOOKING_STATUSES, DIDNT_HAPPEN]
export const didntHappen = (s: { booking_status: string | null }) => s.booking_status === DIDNT_HAPPEN

// What kind of show it is — every value seen across the full show history
// (backfilled from the original booking sheet). Free-text-but-app-controlled,
// same convention as BOOKING_STATUSES.
export const SHOW_FORMATS = ['Wedding/Private event', 'Music Festivals', 'College Gig', 'Corporate events', 'Mall/Public event', 'Ticketed event'] as const
export type ShowFormat = typeof SHOW_FORMATS[number]
