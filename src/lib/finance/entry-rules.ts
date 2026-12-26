import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { getCachedFinanceSettings } from '@/lib/data'
import { lateEntryProblem } from './late-entries'

// What every entry has to pass before it's saved, whether it has been paid or is still pending.

export interface TransactionInput {
  /** A member's pocket. Null with an account_id: the entry belongs to that account instead. */
  member_id: string | null
  /** A band account (bank account, cash box). Never together with a member. */
  account_id?: string | null
  amount: number
  description: string
  category?: string | null
  show_id?: string | null
  budget_id?: string | null
  date?: string
  tags?: string[]
  project_id?: string | null
}

/**
 * The account column for a write. Sent only when an account is involved (or when accounts are on and an entry is
 * moving back to a member), so a workspace that never uses accounts never touches the column.
 */
export function accountColumn(accountId: string | null | undefined, accountsOn: boolean): { account_id?: string | null } {
  if (accountId) return { account_id: accountId }
  return accountsOn ? { account_id: null } : {}
}

/**
 * Shared by add and update. A debit is always allowed to take a member's
 * balance below zero, show-tagged or not — there's no up-front check for
 * it. A negative balance just means they're owed a reimbursement; the
 * Finance page flags it live (anyone currently below ₹0), and a show-tagged
 * front also gets made whole automatically when that show is split (see
 * lib/finance/settlement.ts's computeBalanceTopUp).
 */
export async function validateTransactionWrite(
  supabase: SupabaseClient<Database>,
  data: TransactionInput,
  /** 'counted': the split already used this entry, so its show stays as it is. A date: when the entry being changed was made. */
  existing?: 'counted' | { created_at: string }
): Promise<string | null> {
  if (data.tags && (data.tags.length > 10 || data.tags.some(t => typeof t !== 'string' || !t.trim() || t.length > 40))) {
    return 'Use up to 10 tags, each under 40 characters.'
  }

  if (data.account_id) {
    if (!(await getCachedFinanceSettings()).features.accounts) return 'Band accounts are switched off for this workspace.'
    if (data.category === 'reimbursement') return 'Money paid from someone’s pocket is paid back to a person, not an account.'
    const { data: account } = await supabase.from('finance_accounts').select('archived_at').eq('id', data.account_id).maybeSingle()
    if (!account) return 'That account is no longer there.'
    if (account.archived_at) return 'That account is archived. Pick another, or bring it back first.'
  }

  // A budget only ever tracks Misc spending: a debit with no show attached.
  if (data.budget_id && (data.amount >= 0 || data.show_id || data.category === 'reimbursement')) {
    return 'Only Misc expenses (not show-related, not a credit) can be tagged to a budget.'
  }

  // A show that's already been split still takes entries: they go to the Band Fund, and nobody's share changes.
  if (data.show_id && existing !== 'counted') {
    const { data: show } = await supabase.from('shows').select('split_at').eq('id', data.show_id).maybeSingle()
    const problem = lateEntryProblem(show?.split_at, data.category, existing?.created_at)
    if (problem) return problem
  }

  return null
}
