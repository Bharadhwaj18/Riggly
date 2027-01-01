import type { SupabaseClient } from '@supabase/supabase-js'

// A guest is someone trying the demo band without an account (a Supabase anonymous sign-in). They get their own demo
// band and nothing else: the database refuses real bands, invites and uploads (20261226300000_guest_demo.sql), and
// deletes the guest and their demo after a few days.

export const GUEST_DEMO_DAYS = 3
export const SIGN_UP_PATH = '/login?mode=signup'

export const isGuest = (user: { is_anonymous?: boolean } | null | undefined): boolean => user?.is_anonymous === true

/** Who's signed in, for showing on screen. A guest has no email (it arrives as an empty string). */
export const signedInAs = (email: string | null | undefined): string => email?.trim() || 'Guest (no account)'
export const signedInInitial = (email: string | null | undefined): string => signedInAs(email)[0].toUpperCase()

/** Why this person can't upload, or null if they can. Checked before an upload so a guest isn't shown a database error. */
export async function guestUploadProblem(supabase: Pick<SupabaseClient, 'auth'>): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession()
  return isGuest(session?.user) ? 'Photos and files can’t be uploaded without an account. Make a free one to try it.' : null
}

/** What to do when the no-account sign-in fails: send them to sign up if it's switched off, or say why it didn't work. */
export function guestStartProblem(error: { code?: string; status?: number; message: string }): { signUp: true } | { message: string } {
  if (error.code === 'anonymous_provider_disabled' || /anonymous sign-ins are disabled/i.test(error.message)) return { signUp: true }
  if (error.status === 429 || error.code === 'over_request_rate_limit') return { message: 'A lot of demos were just opened from your network. Try again in a while, or make a free account.' }
  return { message: 'Couldn’t open the demo. Check your internet and try again.' }
}
