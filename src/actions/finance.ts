'use server'

import { changesHowItCounts, countedInSplit } from '@/lib/finance/late-entries'
import { accountColumn, validateTransactionWrite, type TransactionInput } from '@/lib/finance/entry-rules'
import { categoryLabel, formatMoney } from '@/lib/finance/settings'
import { loadAllHistory, type HistoryRow } from '@/lib/finance/ledger'
import { statementTotals, type StatementRow, type StatementTotals } from '@/lib/finance/statement'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { allRows } from '@/lib/supabase/all-rows'
import { todayISO } from '@/lib/shows'
import { getCachedAllProfilesWithCrew, getCachedFinanceAccounts, getCachedFinanceProjects, getCachedFinanceSettings } from '@/lib/data'
import { accountIdOf, holderName, isAccountValue } from '@/lib/finance/accounts'
import { getWorkspaceContext, isCurrentTreasurer, isFinanceApprover, requireWorkspaceId } from '@/lib/workspace'
import { sendNotification, sendNotificationToAll } from '@/actions/notifications'
import type { Json } from '@/types/database'
import type { SplitRunReport, SplitRunPayment, SplitRunShow } from '@/types/split-run'

/** An amount in the workspace's currency, for notification text. */
async function moneyText(n: number) {
  return formatMoney(n, (await getCachedFinanceSettings()).currency)
}

async function requireTreasurer(): Promise<string | null> {
  if (!(await isCurrentTreasurer())) return 'Only a treasurer can do this.'
  return null
}

/** With approval on, is this person's entry going to wait for an admin or treasurer? */
async function needsApproval(): Promise<boolean> {
  const [ctx, settings] = await Promise.all([getWorkspaceContext(), getCachedFinanceSettings()])
  return !!ctx && settings.features.approvals && !isFinanceApprover(ctx.current)
}

const APPROVAL_ONLY = 'While treasurer approval is on, only an admin or treasurer can change or delete entries.'

/** Owners, admins and treasurers: the people who run the band's accounts. */
async function isApprover(): Promise<boolean> {
  const ctx = await getWorkspaceContext()
  return !!ctx && isFinanceApprover(ctx.current)
}
const ACCOUNT_ONLY = 'Only an admin or treasurer can change what’s in an account.'

export async function addTransaction(data: TransactionInput): Promise<{ error?: string; pending?: boolean; id?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  // "Paid by / Received by" is optional in the form — Band Fund was removed
  // as a choice there entirely (it never physically holds cash), so a blank
  // selection unambiguously means "whoever's submitting this."
  data = { ...data, account_id: data.account_id ?? null, member_id: data.account_id ? null : data.member_id ?? user.id }

  const validationError = await validateTransactionWrite(supabase, data)
  if (validationError) return { error: validationError }

  // Entries in an account are the treasurer's to make. Anyone else can ask: it always waits for approval,
  // whether or not treasurer approval is switched on.
  if ((await needsApproval()) || (data.account_id && !(await isApprover()))) return submitForApproval(supabase, user.id, data)
  const { account_id: addAccountId, ...addRow } = data

  const { data: inserted, error } = await supabase.from('finance_transactions').insert({
    ...addRow,
    ...accountColumn(addAccountId, false),
    workspace_id: await requireWorkspaceId(),
    date: data.date ?? todayISO(),
    recorded_by: user.id,
  }).select('id').single()
  if (error) return { error: error.message }

  // Money coming in is worth telling the whole band about — an expense
  // (negative amount) isn't, that's just routine bookkeeping.
  if (data.amount > 0) {
    const { data: actor } = await supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle()
    await sendNotificationToAll({
      title: `${actor?.display_name ?? 'Someone'} logged a credit of ${await moneyText(data.amount)}`,
      body: data.description,
      link: '/finance',
      type: 'transaction_credit',
    })
  }

  revalidatePath('/finance')
  revalidatePath('/finance/split')
  revalidatePath('/finance/history')
  return { id: inserted.id }
}

/**
 * Puts back an entry that was just deleted (the "Undo" on the delete toast). Same rules as a new entry, but it
 * doesn't tell the band about it a second time, and it never waits for approval: only people who could delete it can undo it.
 */
export async function restoreTransaction(data: TransactionInput): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  if (await needsApproval()) return { error: APPROVAL_ONLY }
  if (data.account_id && !(await isApprover())) return { error: ACCOUNT_ONLY }

  data = { ...data, account_id: data.account_id ?? null, member_id: data.account_id ? null : data.member_id ?? user.id }
  const validationError = await validateTransactionWrite(supabase, data, 'counted')
  if (validationError) return { error: validationError }

  const { account_id: restoreAccountId, ...restoreRow } = data
  const { error } = await supabase.from('finance_transactions').insert({
    ...restoreRow,
    ...accountColumn(restoreAccountId, false),
    workspace_id: await requireWorkspaceId(),
    date: data.date ?? todayISO(),
    recorded_by: user.id,
  })
  if (error) return { error: error.message }

  revalidatePath('/finance')
  revalidatePath('/finance/split')
  revalidatePath('/finance/history')
  return {}
}

export async function updateTransaction(id: string, data: TransactionInput): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  if (await needsApproval()) return { error: APPROVAL_ONLY }
  if (data.account_id && !(await isApprover())) return { error: 'Only an admin or treasurer can put an entry in an account. Add it as a new entry and it waits for approval.' }

  data = { ...data, account_id: data.account_id ?? null, member_id: data.account_id ? null : data.member_id ?? user.id }

  const { data: existing } = await supabase.from('finance_transactions').select('transfer_id, account_id, member_id, amount, show_id, category, created_at, pending_since').eq('id', id).maybeSingle()
  // An entry the split used keeps its amount, show and whose money; the name, category and date can still change.
  // One added after the split wasn't part of it, so all of it can change.
  let lockedToSplit = false
  if (existing?.show_id) {
    const { data: show } = await supabase.from('shows').select('split_at').eq('id', existing.show_id).maybeSingle()
    if (countedInSplit(existing, show?.split_at)) {
      lockedToSplit = true
      if (Number(existing.amount) !== Number(data.amount) || existing.show_id !== (data.show_id ?? null)
        || (existing.member_id ?? null) !== (data.member_id ?? null) || (existing.account_id ?? null) !== (data.account_id ?? null)) {
        return { error: 'This show has already been split, so the amount, show and whose money can’t change. You can still change the name, category and date.' }
      }
      if (changesHowItCounts(existing.category, data.category)) {
        return { error: 'This show has already been split, so this entry can’t change to or from that kind.' }
      }
    }
  }

  const validationError = await validateTransactionWrite(supabase, data, lockedToSplit ? 'counted' : existing ? { created_at: existing.pending_since ?? existing.created_at } : undefined)
  if (validationError) return { error: validationError }

  if (existing?.transfer_id) return { error: 'A move can’t be edited. Undo it and move the money again.' }
  if (existing?.account_id && !(await isApprover())) return { error: ACCOUNT_ONLY }

  const { account_id: updateAccountId, ...updateRow } = data
  const accountsOn = (await getCachedFinanceSettings()).features.accounts
  const { error } = await supabase.from('finance_transactions').update({
    ...updateRow,
    ...accountColumn(updateAccountId, accountsOn),
    date: data.date ?? todayISO(),
  }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  revalidatePath('/finance/split')
  revalidatePath('/finance/history')
  return {}
}

export async function deleteTransaction(id: string): Promise<{ error?: string }> {
  if (await needsApproval()) return { error: APPROVAL_ONLY }
  const supabase = await createClient()
  // Undoing one side of a move undoes both, so the two never get out of step. (No transfer column yet: plain delete.)
  const { data: row } = await supabase.from('finance_transactions').select('transfer_id, account_id').eq('id', id).maybeSingle()
  if ((row?.account_id || row?.transfer_id) && !(await isApprover())) return { error: ACCOUNT_ONLY }
  const del = supabase.from('finance_transactions').delete()
  const { error } = row?.transfer_id ? await del.eq('transfer_id', row.transfer_id) : await del.eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  revalidatePath('/finance/split')
  revalidatePath('/finance/history')
  return {}
}

// Quick inline "+ New show..." creation from AddTransactionModal — just the
// bare minimum fields. Full show CRUD (fee, TDS, notes, delete) lives in
// '@/actions/shows', since Shows is now its own base entity, not
// finance-specific.
export async function addShow(data: {
  title: string
  show_date?: string | null
  venue?: string | null
}): Promise<{ error?: string; id?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const { data: inserted, error } = await supabase
    .from('shows')
    .insert({ ...data, created_by: user.id, workspace_id: await requireWorkspaceId(), })
    .select('id')
    .single()
  if (error) return { error: error.message }
  revalidatePath('/finance')
  revalidatePath('/finance/split')
  revalidatePath('/shows')
  return { id: inserted?.id }
}

export interface ShowSplitInput {
  showId: string
  showTitle: string
}

export interface SplitPayment {
  /** who's paying — gets debited. A member id, or "acct:<id>" when a band account pays. */
  from: string
  /** who this covers — never credited; the moment it's paid it's personal money, out of scope for this app */
  to: string
  amount: number
  description: string
}

/**
 * Confirms a batch split — one or more shows at once. Every payment (who
 * pays whom how much, already fully resolved by the caller — see
 * lib/finance/settlement.ts's routeSettlement, or a treasurer's manual
 * assignment) resolves to exactly one debit on the payer, eventually.
 * Nobody is ever credited: this section only tracks Band Fund, and money
 * paid out to someone becomes their personal money the instant it's paid,
 * out of scope from then on.
 *
 * A self-payment (from === to, someone covering their own share from their
 * own Band Fund) is a same-person internal transfer — nothing physically
 * needs to change hands, so it's written immediately as a real debit, same
 * as before. A payer-to-recipient payment is real money someone still has
 * to actually hand over, so it's held as a `pending_payments` row instead —
 * it only becomes a real finance_transactions debit once the payer marks
 * it paid (see markPendingPaymentPaid in actions/pending-payments.ts). The
 * show is still marked split immediately either way; Band Fund balances
 * just reflect only what's actually been paid so far.
 */
export async function splitShows(shows: ShowSplitInput[], payments: SplitPayment[], report: SplitRunReport): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const permissionError = await requireTreasurer()
  if (permissionError) return { error: permissionError }

  const workspaceId = await requireWorkspaceId()

  // A payout from a band account waits to be marked paid, like any other. The account must be this workspace's and open.
  const accounts = await getCachedFinanceAccounts()
  for (const p of payments) {
    const id = accountIdOf(p.from)
    if (isAccountValue(p.from) && !accounts.some(a => a.id === id && !a.archived)) return { error: 'One of the accounts paying out is archived or missing.' }
  }

  // Everything this split creates carries its id, so the split can be undone as a whole later.
  const runId = crypto.randomUUID()
  const real = payments.filter(p => p.amount > 0).map(p => ({ ...p, id: crypto.randomUUID() }))

  // Freeze this run — the full report plus who pays whom — so Split History
  // is a record of the split itself, not a re-derivation from live data.
  const ids = [...new Set(real.flatMap(p => [p.from, p.to]))].filter(id => !isAccountValue(id))
  const [{ data: people }, { data: showRows }] = await Promise.all([
    supabase.from('profiles').select('id, display_name').in('id', ids),
    supabase.from('shows').select('id, show_date').in('id', shows.map(s => s.showId)),
  ])
  const nameOf = (id: string) => isAccountValue(id)
    ? (accounts.find(a => a.id === accountIdOf(id))?.name ?? 'Account')
    : (people?.find(p => p.id === id)?.display_name ?? 'Member')
  const runPayments: SplitRunPayment[] = real.map(p => ({
    from: p.from, to: p.to, fromName: nameOf(p.from), toName: nameOf(p.to), amount: p.amount,
    ...(p.from === p.to ? { kind: 'self' as const } : { kind: 'transfer' as const, pendingId: p.id }),
  }))
  const runShows: SplitRunShow[] = shows.map((s, i) => ({
    id: s.showId,
    title: report.shows[i]?.showTitle ?? s.showTitle,
    date: showRows?.find(r => r.id === s.showId)?.show_date ?? null,
    net: report.shows[i]?.net,
  }))

  // Saved in one step by the database: all of it or none of it, and only if every show is still unsplit and still
  // comes to what was reviewed.
  const { error } = await supabase.rpc('confirm_split', {
    p_ws: workspaceId,
    p_run: runId,
    p_shows: runShows as unknown as Json,
    p_payments: real.map(p => ({
      id: p.id,
      from_member: isAccountValue(p.from) ? null : p.from,
      from_account: accountIdOf(p.from),
      to_member: p.to,
      amount: p.amount,
      description: p.description,
    })),
    p_record: {
      band_pct: report.bandPct,
      total_net: report.totalNet,
      total_band_fund: report.totalBandFund,
      shows: runShows,
      payments: runPayments,
      report,
    } as unknown as Json,
  })
  if (error) {
    if (/confirm_split/.test(error.message) && /does not exist|schema cache|Could not find/.test(error.message)) {
      return { error: 'Splitting isn’t switched on in the database yet. Run the finance totals SQL first.' }
    }
    return { error: error.message }
  }

  // Told only once the split is saved, so nobody hears about a payment that doesn't exist. One that can't be sent
  // must not make a saved split look failed.
  await Promise.allSettled(real
    // Don't ping yourself about your own debt; an account has no one to ping.
    .filter(p => p.from !== p.to && p.from !== user.id && !isAccountValue(p.from))
    .map(async p => sendNotification({
      recipientId: p.from,
      title: `You owe ${await moneyText(p.amount)}`,
      body: p.description,
      // Carries the payment, so the notification itself can offer "Mark paid".
      link: `/finance?pay=${p.id}`,
      type: 'payment_owed',
    })))

  revalidatePath('/finance')
  revalidatePath('/finance/split')
  redirect('/finance')
}

/**
 * Takes a split back while none of its payments have been paid, so a missed expense can be added and the show split
 * again. The database removes its unpaid payments, its "kept own share" entries and its history record, and puts the
 * shows back to unsplit, all in one step. Anyone who was told they owe money hears that they no longer do.
 */
export async function undoSplit(runId: string): Promise<{ error?: string }> {
  const permissionError = await requireTreasurer()
  if (permissionError) return { error: permissionError }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  // Who to tell, read before the payments are gone.
  const [{ data: run }, { data: owed }] = await Promise.all([
    supabase.from('split_runs').select('shows').eq('id', runId).maybeSingle(),
    supabase.from('pending_payments').select('from_member, amount').eq('split_run_id', runId).is('paid_at', null),
  ])

  const { error } = await supabase.rpc('undo_split', { p_run: runId })
  if (error) {
    if (/undo_split/.test(error.message) && /does not exist|schema cache|Could not find/.test(error.message)) {
      return { error: 'Undoing a split isn’t switched on in the database yet. Run the undo split SQL first.' }
    }
    return { error: error.message }
  }

  const titles = ((run?.shows ?? []) as unknown as SplitRunShow[]).map(s => s.title).join(', ')
  for (const p of owed ?? []) {
    if (!p.from_member || p.from_member === user.id) continue
    await sendNotification({
      recipientId: p.from_member,
      title: 'Split undone',
      body: `You no longer owe ${await moneyText(p.amount)}${titles ? ` for ${titles}` : ''}. It may be split again.`,
      link: '/finance',
      type: 'payment_owed',
    })
  }

  revalidatePath('/finance', 'layout')
  revalidatePath('/shows', 'layout')
  return {}
}

/** What the History table shows, for a date range and (optionally) one holder: newest recorded first, balances included. */
export async function exportTransactions(filters: {
  dateFrom?: string
  dateTo?: string
  memberId?: string | 'all' | 'fund'
}): Promise<{ data?: StatementRow[]; totals?: StatementTotals; error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const workspaceId = await requireWorkspaceId()
  const holder = !filters.memberId || filters.memberId === 'all' ? null : filters.memberId === 'fund' ? 'none' : filters.memberId
  const [accounts, profiles, projects, settings] = await Promise.all([
    getCachedFinanceAccounts(), getCachedAllProfilesWithCrew(), getCachedFinanceProjects(), getCachedFinanceSettings(),
  ])

  let entries: HistoryRow[], shows: { id: string; title: string }[]
  try {
    [entries, shows] = await Promise.all([
      loadAllHistory(supabase, workspaceId, { holder }),
      allRows((from, to) => supabase.from('shows').select('id, title', { count: 'exact' }).eq('workspace_id', workspaceId).order('id').range(from, to)),
    ])
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Couldn’t read the entries. Try again.' }
  }
  // The balances come worked out over every entry, so narrowing to the dates afterwards leaves them right.
  entries = entries.filter(t => (!filters.dateFrom || t.date >= filters.dateFrom) && (!filters.dateTo || t.date <= filters.dateTo))

  const names = new Map(profiles.map(p => [p.id, p.display_name ?? 'Member']))
  const showTitles = new Map(shows.map(s => [s.id, s.title]))
  const projectNames = new Map(projects.map(p => [p.id, p.name]))

  return {
    data: entries.map(t => ({
      date: t.date,
      description: t.description,
      member: holderName(t, accounts, id => (id === null ? 'Unattributed' : names.get(id) ?? 'Unknown')),
      amount: t.amount,
      member_balance: t.after_holder,
      fund_after: t.after_total,
      show: t.show_id ? showTitles.get(t.show_id) ?? 'Deleted show' : '',
      category: t.category ? categoryLabel(settings, t.category) : '',
      project: t.project_id ? projectNames.get(t.project_id) ?? 'Deleted project' : '',
      tags: t.tags ?? [],
    })),
    totals: statementTotals(entries),
  }
}

// ---- Treasurer approval ------------------------------------------------------------------

async function approverIds(supabase: Awaited<ReturnType<typeof createClient>>, workspaceId: string): Promise<string[]> {
  const { data } = await supabase.from('workspace_members').select('user_id, role, permissions').eq('workspace_id', workspaceId)
  return (data ?? [])
    .filter(m => m.role === 'owner' || m.role === 'admin' || (m.permissions && typeof m.permissions === 'object' && !Array.isArray(m.permissions) && (m.permissions as Record<string, unknown>).treasurer === true))
    .map(m => m.user_id)
}

async function submitForApproval(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, data: TransactionInput): Promise<{ error?: string; pending?: boolean }> {
  const workspaceId = await requireWorkspaceId()
  const { error } = await supabase.from('finance_requests').insert({
    workspace_id: workspaceId,
    submitted_by: userId,
    member_id: data.member_id,
    ...accountColumn(data.account_id, false),
    amount: data.amount,
    description: data.description,
    category: data.category ?? null,
    show_id: data.show_id ?? null,
    budget_id: data.budget_id ?? null,
    project_id: data.project_id ?? null,
    tags: data.tags ?? [],
    date: data.date ?? todayISO(),
  })
  if (error) return { error: /finance_requests/.test(error.message) ? 'Approvals aren’t switched on in the database yet. Run the finance approvals SQL first.' : error.message }

  const { data: actor } = await supabase.from('profiles').select('display_name').eq('id', userId).maybeSingle()
  const who = actor?.display_name ?? 'Someone'
  for (const id of await approverIds(supabase, workspaceId)) {
    if (id === userId) continue
    await sendNotification({
      recipientId: id,
      title: `${who} added ${await moneyText(data.amount)} for approval`,
      body: data.description,
      link: '/finance',
      type: 'finance_request',
    })
  }
  revalidatePath('/finance')
  return { pending: true }
}

/** An admin or treasurer approves a waiting entry: it becomes a normal entry and starts counting. */
export async function approveFinanceRequest(id: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: request } = await supabase.from('finance_requests').select('submitted_by, amount, description').eq('id', id).maybeSingle()
  const { error } = await supabase.rpc('approve_finance_request', { p_id: id })
  if (error) return { error: error.message }
  if (request) {
    await sendNotification({
      recipientId: request.submitted_by,
      title: `Approved: ${await moneyText(request.amount)}`,
      body: request.description,
      link: '/finance',
      type: 'finance_request_decided',
    })
  }
  revalidatePath('/finance', 'layout')
  return {}
}

/** An admin or treasurer turns a waiting entry down. The person who added it is told why. */
export async function rejectFinanceRequest(id: string, reason: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: request } = await supabase.from('finance_requests').select('submitted_by, amount, description').eq('id', id).maybeSingle()
  if (!request) return { error: 'That entry is no longer waiting.' }
  const { error } = await supabase.from('finance_requests').delete().eq('id', id)
  if (error) return { error: error.message }
  await sendNotification({
    recipientId: request.submitted_by,
    title: `Not approved: ${await moneyText(request.amount)} · ${request.description}`,
    body: reason.trim() || 'An admin or treasurer turned this entry down.',
    link: '/finance',
    type: 'finance_request_decided',
  })
  revalidatePath('/finance')
  return {}
}

/** Take back an entry you sent that hasn't been approved yet. */
export async function withdrawFinanceRequest(id: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('finance_requests').delete().eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/finance')
  return {}
}

/**
 * Marks a show as split without running a split, for when its money was already shared out some other way (or it
 * shows as unsplit by mistake). No payments are created. As after a real split, later entries go to the Band
 * Fund. `split: false` is the Undo right after marking it. Owners, admins and treasurers only.
 */
export async function setShowSplit(showId: string, split: boolean): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }
  if (!(await isApprover())) return { error: 'Only an admin or treasurer can mark a show as split.' }

  const { data: show } = await supabase.from('shows').select('id').eq('id', showId).eq('workspace_id', await requireWorkspaceId()).maybeSingle()
  if (!show) return { error: 'That show is no longer there.' }

  const { error } = await supabase.from('shows').update({ split_at: split ? new Date().toISOString() : null }).eq('id', showId)
  if (error) return { error: error.message }

  revalidatePath(`/shows/${showId}`)
  revalidatePath('/shows')
  revalidatePath('/finance', 'layout')
  return {}
}
