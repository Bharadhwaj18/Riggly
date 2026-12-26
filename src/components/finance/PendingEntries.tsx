'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarClock, Trash2 } from 'lucide-react'
import { deletePendingEntry, settlePendingEntry } from '@/actions/pending-entries'
import { AddTransactionModal } from '@/components/finance/AddTransactionModal'
import { useFinanceExtras, useMoney } from '@/components/finance/FinanceSettingsContext'
import { useToast } from '@/components/ui/Toaster'
import { pendingTotal, setAsideInSplit, toComeIn, toPay } from '@/lib/finance/pending-entries'
import { todayISO } from '@/lib/shows'
import { cn } from '@/lib/utils'
import type { PendingEntry } from '@/types/finance'
import type { Show } from '@/types/shows'
import type { Budget } from '@/types/budget'
import { CREDIT_TEXT, DEBIT_TEXT } from './money'

interface Props {
  entries: PendingEntry[]
  members: { id: string; name: string; isYou?: boolean }[]
  shows: Show[]
  budgets?: Budget[]
  currentUserId: string
  /** Can this person change anything in Finance? Without it the list is only for reading. */
  canEdit: boolean
  /** Inside a show's own card: no card of its own, and no show name on each row. */
  inShow?: boolean
}

const shortDate = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))

/** Payments that haven't happened yet. Nothing here counts in a balance until it's marked as paid. */
export function PendingEntries({ entries, members, shows, budgets, currentUserId, canEdit, inShow }: Props) {
  const { money, settings, canApprove, needsApproval } = useMoney()
  const { accounts } = useFinanceExtras()
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState<PendingEntry | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [gone, setGone] = useState<Set<string>>(new Set())
  const [, startTransition] = useTransition()
  if (entries.length === 0) return null

  const today = todayISO()
  const run = (id: string, fn: () => Promise<{ error?: string }>, done: string) => {
    setBusy(id)
    startTransition(async () => {
      const res = await fn()
      setBusy(null)
      if (res.error) { toast(res.error, 'error'); return }
      toast(done, 'success')
      setGone(prev => new Set(prev).add(id))
      window.setTimeout(() => router.refresh(), 220)
    })
  }
  const out = toPay(entries), coming = toComeIn(entries)
  const totals = [out.length > 0 && `${money(pendingTotal(out))} to pay`, coming.length > 0 && `${money(pendingTotal(coming))} to come in`].filter(Boolean).join(' · ')

  return (
    <section aria-label="Pending payments" className={inShow ? 'mb-3 rounded-xl border border-dashed border-amber-300 p-3' : 'rounded-2xl border border-brand-200 bg-white p-5 shadow-sm'}>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="flex items-center gap-2 font-sans text-sm font-extrabold text-gray-900"><CalendarClock className="h-4 w-4 text-amber-600" /> Pending payments</h2>
        <span className="text-xs font-bold tabular-nums text-gray-600">{totals}</span>
      </div>
      <ul className="divide-y divide-brand-100">
        {entries.map(e => {
          const isIn = e.amount > 0
          const show = shows.find(s => s.id === e.show_id)
          const aside = setAsideInSplit(e, show?.split_at)
          const who = e.account_id ? accounts.find(a => a.id === e.account_id)?.name ?? 'the band account' : members.find(m => m.id === e.member_id)?.name ?? 'someone'
          const whoText = isIn ? `To ${who === 'You' ? 'you' : who}` : who === 'You' ? 'You’ll pay' : `${who} will pay`
          const late = e.date < today
          // With approval on, you can still change or remove one you added; marking it paid is for admins and treasurers.
          const canChange = canEdit && (!needsApproval || e.created_by === currentUserId)
          const settleBlocked = needsApproval || (e.account_id && !canApprove) ? 'Only an admin or treasurer can mark this one as paid.' : null
          return (
            <li key={e.id} className={cn('py-2.5', busy === e.id && 'opacity-60', gone.has(e.id) && 'animate-row-out')}>
              <div className="flex items-start gap-3">
                <button type="button" disabled={!canChange} onClick={() => setEditing(e)} className="min-w-0 flex-1 text-left">
                  <span className={cn('block break-words text-sm font-semibold text-gray-900', canChange && 'hover:text-brand-700')}>{e.description}</span>
                  <span className="mt-0.5 block text-xs text-gray-500">
                    {[whoText, !inShow && show?.title].filter(Boolean).join(' · ')} · <span className={late ? 'font-bold text-amber-700' : undefined}>{late ? 'was due' : 'due'} {e.date === today ? 'today' : shortDate(e.date)}</span>
                  </span>
                  {aside && <span className="mt-0.5 block text-xs text-gray-500">Set aside when the show was split</span>}
                </button>
                <span className={cn('shrink-0 text-sm font-extrabold tabular-nums', isIn ? CREDIT_TEXT : DEBIT_TEXT)}>{isIn ? '+' : '−'}{money(e.amount)}</span>
              </div>
              {canEdit && (
                <div className="mt-2 flex items-center justify-end gap-1">
                  {canChange && (
                    <button type="button" disabled={busy === e.id} aria-label={`Delete ${e.description}`} className="rounded-lg p-2.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                      onClick={() => { if (window.confirm(`Delete “${e.description}”?${aside ? ` The ${money(e.amount)} set aside for it stays in the ${settings.fundName}.` : ''}`)) run(e.id, () => deletePendingEntry(e.id), 'Deleted') }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                  <button type="button" disabled={busy === e.id} aria-disabled={!!settleBlocked} title={settleBlocked || undefined}
                    onClick={() => settleBlocked ? toast(settleBlocked, 'info') : run(e.id, () => settlePendingEntry(e.id), isIn ? 'Marked as received' : 'Marked as paid')}
                    className={cn('min-h-10 rounded-lg bg-brand-100 px-4 text-xs font-extrabold text-gray-800 hover:bg-brand-200 disabled:opacity-50', settleBlocked && 'cursor-not-allowed opacity-60')}>
                    {isIn ? 'Mark as received' : 'Mark as paid'}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {editing && <AddTransactionModal key={editing.id} members={members} shows={shows} budgets={budgets} pendingEntry={editing} open onOpenChange={o => { if (!o) setEditing(null) }} />}
    </section>
  )
}
