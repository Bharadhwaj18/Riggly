'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCachedFinanceSettings } from '@/lib/data'
import { accountColumn, validateTransactionWrite, type TransactionInput } from '@/lib/finance/entry-rules'
import { changesHowItCounts } from '@/lib/finance/late-entries'
import { pendingProblem, setAsideInSplit } from '@/lib/finance/pending-entries'
import { formatMoney } from '@/lib/finance/settings'
import { getWorkspaceContext, isFinanceApprover, requireWorkspaceId } from '@/lib/workspace'
import { todayISO } from '@/lib/shows'
import { sendNotificationToAll } from '@/actions/notifications'

// Payments that haven't happened yet. They sit apart from the real entries until someone marks them paid.
// Who may add, change or settle one is checked by the database (see 20261226200000_late_and_pending_entries.sql).

const GONE = 'You can’t change this payment, or it isn’t pending any more.'

function refresh() {
  revalidatePath('/finance')
  revalidatePath('/finance/split')
  revalidatePath('/finance/history')
  revalidatePath('/shows/[id]', 'page')
}

function holder(data: TransactionInput, userId: string): TransactionInput {
  return { ...data, account_id: data.account_id ?? null, member_id: data.account_id ? null : data.member_id ?? userId }
}

/** The columns by name, so nothing else in the request can be written. */
function columns(data: TransactionInput, accountsOn: boolean) {
  return {
    member_id: data.member_id, ...accountColumn(data.account_id, accountsOn), amount: data.amount, description: data.description, category: data.category ?? null,
    show_id: data.show_id ?? null, budget_id: data.budget_id ?? null, project_id: data.project_id ?? null, tags: data.tags ?? [], date: data.date ?? todayISO(),
  }
}

export async function addPendingEntry(input: TransactionInput): Promise<{ error?: string; id?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  const data = holder(input, user.id)
  const problem = pendingProblem(data.category) ?? await validateTransactionWrite(supabase, data)
  if (problem) return { error: problem }

  const { data: row, error } = await supabase.from('pending_entries')
    .insert({ ...columns(data, false), workspace_id: await requireWorkspaceId(), created_by: user.id }).select('id').single()
  if (error) return { error: error.message }
  refresh()
  return { id: row.id }
}

export async function updatePendingEntry(id: string, input: TransactionInput): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  const { data: existing } = await supabase.from('pending_entries').select('amount, show_id, member_id, account_id, category, created_at').eq('id', id).maybeSingle()
  if (!existing) return { error: GONE }
  const data = holder(input, user.id)

  // A split already took this off what it shared out, so changing it now would leave the split wrong.
  if (existing.show_id) {
    const { data: show } = await supabase.from('shows').select('split_at').eq('id', existing.show_id).maybeSingle()
    if (setAsideInSplit(existing, show?.split_at) && (Number(existing.amount) !== Number(data.amount) || existing.show_id !== (data.show_id ?? null))) {
      return { error: 'This was set aside when the show was split, so the amount and show can’t change. If it came to more or less, add the difference as its own entry.' }
    }
  }
  if (changesHowItCounts(existing.category, data.category)) return { error: pendingProblem(data.category) ?? GONE }
  const problem = pendingProblem(data.category) ?? await validateTransactionWrite(supabase, data)
  if (problem) return { error: problem }

  const accountsOn = (await getCachedFinanceSettings()).features.accounts
  const { data: changed, error } = await supabase.from('pending_entries').update(columns(data, accountsOn)).eq('id', id).select('id')
  if (error) return { error: error.message }
  if (!changed?.length) return { error: GONE }
  refresh()
  return {}
}

/** It's been paid (or has come in): it becomes a real entry and starts counting. */
export async function settlePendingEntry(id: string, date?: string): Promise<{ error?: string; id?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  const { data: entry } = await supabase.from('pending_entries').select('amount, description').eq('id', id).maybeSingle()
  const { data, error } = await supabase.rpc('settle_pending_entry', { p_id: id, p_date: date ?? todayISO() })
  if (error) return { error: error.message }
  // Same as logging it directly: money coming in is worth telling the band about.
  if (entry && entry.amount > 0) {
    const [{ data: actor }, settings] = await Promise.all([supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(), getCachedFinanceSettings()])
    await sendNotificationToAll({
      title: `${actor?.display_name ?? 'Someone'} logged a credit of ${formatMoney(entry.amount, settings.currency)}`,
      body: entry.description, link: '/finance', type: 'transaction_credit',
    })
  }
  refresh()
  return { id: data }
}

/** An entry that was logged but hasn't really been paid: it stops counting until it is. */
export async function makeEntryPending(id: string): Promise<{ error?: string; id?: string }> {
  const [ctx, settings] = await Promise.all([getWorkspaceContext(), getCachedFinanceSettings()])
  if (!ctx) return { error: 'Not authenticated' }
  if (settings.features.approvals && !isFinanceApprover(ctx.current)) return { error: 'While treasurer approval is on, only an admin or treasurer can change entries.' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('make_entry_pending', { p_id: id })
  if (error) return { error: error.message }
  refresh()
  return { id: data }
}

export async function deletePendingEntry(id: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('pending_entries').delete().eq('id', id).select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: GONE }
  refresh()
  return {}
}
