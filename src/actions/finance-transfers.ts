'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { todayISO } from '@/lib/shows'
import { getWorkspaceContext, isFinanceApprover } from '@/lib/workspace'
import { getCachedAllProfiles, getCachedFinanceAccounts, getCachedFinanceSettings } from '@/lib/data'
import { holderColumns, moveDescriptions, validateMove } from '@/lib/finance/transfers'

function friendly(message: string) {
  if (/move_money/.test(message) && /does not exist|schema cache|Could not find/.test(message)) {
    return 'Moving money isn’t switched on in the database yet. Run the finance moves SQL first.'
  }
  return message
}

/**
 * Transfers funds between any two places money can live: a band account or a member's pocket, in any combination.
 * It isn't income or spending. Both sides are saved together by the database, so they can't get out of step.
 */
export async function moveMoney(input: { from: string; to: string; amount: number; note?: string; date?: string }): Promise<{ error?: string }> {
  const invalid = validateMove(input.from, input.to, input.amount)
  if (invalid) return { error: invalid }
  const ctx = await getWorkspaceContext()
  if (!ctx) return { error: 'Not authenticated' }
  if (!isFinanceApprover(ctx.current)) return { error: 'Only an admin or treasurer can move money.' }

  const from = holderColumns(input.from)!
  const to = holderColumns(input.to)!
  // Member to member needs no band account, so only a transfer that touches one needs the accounts feature on.
  if ((from.account || to.account) && !(await getCachedFinanceSettings()).features.accounts) return { error: 'Band accounts are switched off for this workspace.' }
  const [accounts, profiles] = await Promise.all([getCachedFinanceAccounts(), getCachedAllProfiles()])
  // Saved descriptions use real names, never "You": other people read them later.
  const nameOf = (h: { account: string | null; member: string | null }) =>
    h.account ? (accounts.find(a => a.id === h.account)?.name ?? 'an account') : (profiles.find(p => p.id === h.member)?.display_name?.trim() || 'a member')
  const text = moveDescriptions(nameOf(from), nameOf(to), input.note)

  const supabase = await createClient()
  const { error } = await supabase.rpc('move_money', {
    p_ws: ctx.current.workspace.id,
    // The empty side of each place is sent as an explicit null. Leaving it out makes the database API look for a
    // function with fewer parameters, find none, and report that move_money doesn't exist.
    p_from_account: from.account, p_from_member: from.member,
    p_to_account: to.account, p_to_member: to.member,
    p_amount: input.amount, p_from_desc: text.out, p_to_desc: text.in, p_date: input.date ?? todayISO(),
  })
  if (error) return { error: friendly(error.message) }

  revalidatePath('/finance', 'layout')
  return {}
}
