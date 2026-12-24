'use client'

import { useFinanceExtras, useMoney } from '@/components/finance/FinanceSettingsContext'
import { categoryLabel } from '@/lib/finance/settings'
import { accountValue, holderName } from '@/lib/finance/accounts'
import { Fragment, useEffect, useEffectEvent, useOptimistic, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Search, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { historyQuery, type HistoryFilters, type HistoryPage } from '@/lib/finance/ledger'
import { AddTransactionModal } from './AddTransactionModal'
import { ShowMore } from './ShowMore'
import { Chip } from '@/components/ui/Chip'
import { CountUp } from '@/components/ui/CountUp'
import { StatusPill } from '@/components/ui/StatusPill'
import { deleteTransaction, restoreTransaction } from '@/actions/finance'
import { canUndoDelete, transactionToInput } from '@/lib/finance/restore'
import { useToast } from '@/components/ui/Toaster'
import { CREDIT_TEXT, DEBIT_TEXT } from './money'
import type { FinanceTransaction } from '@/types/finance'
import type { Show } from '@/types/shows'
import type { Budget } from '@/types/budget'
import { Select } from '@/components/ui/Select'

interface Member { id: string; name: string }
interface Props {
  /** The entries on screen, and the count and totals of everything that matches. */
  page: HistoryPage
  filters: HistoryFilters
  /** What appears anywhere in the ledger, so only filters that find something are offered. */
  used: { categories: string[]; tags: string[]; projects: string[] }
  members: Member[]
  shows: Show[]
  budgets?: Budget[]
  showTitleById: Record<string, string>
}

const fieldCls = 'compact-field rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400'
const thCls = 'py-2.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500'

interface RowProps {
  transaction: FinanceTransaction
  members: Member[]
  shows: Show[]
  budgets?: Budget[]
  payerName: string
  badge?: { label: string; kind: 'show' | 'category' }
  afterFundTotal?: number
  afterMemberBalance?: number
}

function TransactionTableRow({ transaction: t, members, shows, budgets, payerName, badge, afterFundTotal, afterMemberBalance }: RowProps) {
  const { money: fmt, signed: fmtSigned, canChangeEntries, canApprove } = useMoney()
  const [editOpen, setEditOpen] = useState(false)
  const [isDeleting, startDeleteTransition] = useTransition()
  const [leaving, setLeaving] = useState(false)
  const toast = useToast()
  const isCredit = t.amount >= 0
  // A move is two linked entries: it isn't edited, only undone (which removes both).
  const isMove = !!t.transfer_id
  // What's in an account (and any move) is for admins and treasurers to change.
  const inAccount = !!t.account_id || isMove
  const canEdit = canChangeEntries && !isMove && (!inAccount || canApprove)
  const canDelete = canChangeEntries && (!inAccount || canApprove)
  const dateStr = new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    // Always asks first. An ordinary entry also gets an Undo on the toast afterwards.
    if (!window.confirm(isMove ? 'Undo this move? Both sides of it are removed.' : `Delete “${t.description}”?`)) return
    // The row fades out first, then the delete runs and the list refreshes without it.
    setLeaving(true)
    window.setTimeout(() => startDeleteTransition(async () => {
      const result = await deleteTransaction(t.id)
      if (result.error) { toast(result.error, 'error'); setLeaving(false); return }
      if (canUndoDelete(t)) {
        toast('Entry deleted', 'info', { label: 'Undo', onClick: () => { void restoreTransaction(transactionToInput(t)).then(r => { if (r.error) toast(r.error, 'error') }) } })
      }
    }), 200)
  }

  return (
    <tr
      className={cn(
        'animate-row-in',
        canEdit && 'cursor-pointer transition-colors hover:bg-brand-50',
        isDeleting && 'pointer-events-none opacity-40',
        leaving && 'animate-row-out pointer-events-none'
      )}
      onClick={() => canEdit && setEditOpen(true)}
    >
      {/* Date: own column on sm+; hidden on mobile, shown in description subline */}
      <td className="hidden whitespace-nowrap py-3 pl-4 pr-3 text-[13px] text-gray-500 sm:table-cell">
        {dateStr}
      </td>
      <td className="w-full max-w-0 py-3 pl-4 pr-2 sm:w-auto sm:max-w-[260px] sm:pl-0">
        <div className="flex items-center gap-2">
          <p className="line-clamp-2 min-w-0 break-words text-[13px] font-bold leading-tight text-gray-900 sm:truncate sm:text-sm">{t.description}</p>
          {/* Desktop: badge beside the description */}
          {badge && (
            <StatusPill tone={badge.kind === 'show' ? 'green' : 'gray'} className="hidden max-w-[45%] shrink-0 truncate sm:inline-flex">
              {badge.label}
            </StatusPill>
          )}
        </div>
        {/* Mobile subline: date + member + badge */}
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px] leading-snug text-gray-500 sm:hidden">
          <span>{dateStr}</span>
          <span>&middot;</span>
          <span>{payerName}</span>
          {badge && <span className="rounded bg-gray-100 px-1 py-0.5 font-semibold text-gray-600">{badge.label}</span>}
          {t.tags?.length > 0 && t.tags.map(tag => (
            <span key={tag} className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700">#{tag}</span>
          ))}
        </p>
        {t.tags?.length > 0 && (
          <p className="mt-1 hidden flex-wrap gap-1 sm:flex">
            {t.tags.map(tag => <span key={tag} className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700">#{tag}</span>)}
          </p>
        )}
      </td>
      {/* Member: own column on sm+; hidden on mobile, in subline above */}
      <td className="hidden whitespace-nowrap py-3 pr-3 text-[13px] text-gray-700 sm:table-cell">{payerName}</td>
      <td className="whitespace-nowrap py-3 pr-3 text-right">
        <span className={cn('text-[13px] font-extrabold tabular-nums sm:text-sm', isCredit ? CREDIT_TEXT : DEBIT_TEXT)}>
          {isCredit ? '+' : '−'}{fmt(t.amount)}
        </span>
      </td>
      <td className="hidden whitespace-nowrap py-3 pr-3 text-right md:table-cell">
        {afterMemberBalance !== undefined
          ? <span className={cn('text-xs font-medium tabular-nums', afterMemberBalance < 0 ? 'text-red-700' : 'text-gray-500')}>{fmtSigned(afterMemberBalance)}</span>
          : <span className="text-xs text-gray-400">-</span>}
      </td>
      <td className="whitespace-nowrap py-3 pr-2 text-right">
        {afterFundTotal !== undefined
          ? <span className={cn('text-xs font-semibold tabular-nums', afterFundTotal < 0 ? 'text-red-700' : 'text-gray-600')}>{fmtSigned(afterFundTotal)}</span>
          : <span className="text-xs text-gray-400">-</span>}
      </td>
      <td className="py-3 pl-1 pr-3" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          onClick={handleDelete}
          disabled={isDeleting || !canDelete}
          hidden={!canDelete}
          aria-label={isMove ? 'Undo move' : 'Delete entry'}
          className="rounded-md p-1 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <div onClick={e => e.stopPropagation()}>
          <AddTransactionModal
            members={members}
            shows={shows}
            budgets={budgets}
            transaction={t}
            open={editOpen}
            onOpenChange={setEditOpen}
          />
        </div>
      </td>
    </tr>
  )
}

const monthKey = (iso: string) => iso.slice(0, 7)
const monthLabel = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

export function FinanceHistoryList({ page, filters, used, members, shows, budgets, showTitleById }: Props) {
  const { money: fmt, signed: fmtSigned, settings: moneySettings } = useMoney()
  const { projects, accounts } = useFinanceExtras()
  const router = useRouter()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()
  // A filter shows as picked straight away, while its entries are on their way.
  const [active, setActive] = useOptimistic(filters)
  const [query, setQuery] = useState(filters.q)
  const [searched, setSearched] = useState(filters.q)

  const apply = (change: Partial<HistoryFilters>) => {
    const next = { ...active, q: query, ...change }
    setSearched(next.q.trim())
    startTransition(() => {
      setActive(next)
      router.replace(`${pathname}${historyQuery(next)}`, { scroll: false })
    })
  }
  // Typing searches once it pauses, not on every letter.
  const search = useEffectEvent(() => apply({}))
  useEffect(() => {
    if (query.trim() === searched) return
    const timer = setTimeout(search, 300)
    return () => clearTimeout(timer)
  }, [query, searched])
  // Opening plain History again (from the menu, say) clears the search box too.
  const [seenQ, setSeenQ] = useState(filters.q)
  if (filters.q !== seenQ) {
    setSeenQ(filters.q)
    if (!filters.q && searched) { setSearched(''); setQuery('') }
  }

  // Only offer filters for categories, tags and projects that actually have entries.
  const categoryKeys = [...used.categories].sort((a, b) => categoryLabel(moneySettings, a).localeCompare(categoryLabel(moneySettings, b)))
  const usedTags = [...used.tags].sort((a, b) => a.localeCompare(b))
  const usedProjects = projects.filter(p => used.projects.includes(p.id))

  const nameOf = (id: string | null) => id === null ? 'Unattributed' : (members.find(m => m.id === id)?.name ?? 'Unknown')
  const holderOf = (t: FinanceTransaction) => holderName(t, accounts, nameOf)

  const { rows } = page
  const total = page.money_in - page.money_out
  const isFiltered = historyQuery(filters) !== ''

  return (
    <div className="space-y-4">
      {/* Totals for whatever is shown below */}
      <div className="grid grid-cols-3 divide-x divide-brand-200 rounded-2xl border border-brand-200 bg-white">
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500">Money in</p>
          <p className={cn('font-display text-lg font-bold tabular-nums sm:text-2xl', CREDIT_TEXT)}><CountUp value={page.money_in} format={fmt} /></p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500">Money out</p>
          <p className={cn('font-display text-lg font-bold tabular-nums sm:text-2xl', DEBIT_TEXT)}><CountUp value={page.money_out} format={fmt} /></p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500">{isFiltered ? 'Net of these' : `${moneySettings.fundName} now`}</p>
          <p className={cn('font-display text-lg font-bold tabular-nums sm:text-2xl', total < 0 ? DEBIT_TEXT : 'text-gray-900')}>{fmtSigned(total)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5">
          <Chip active={!active.dir} onClick={() => apply({ dir: null })}>All</Chip>
          <Chip active={active.dir === 'in'} onClick={() => apply({ dir: 'in' })}>Money in</Chip>
          <Chip active={active.dir === 'out'} onClick={() => apply({ dir: 'out' })}>Money out</Chip>
        </div>
        <Select value={active.holder ?? ''} onChange={e => apply({ holder: e.target.value || null })} className={cn(fieldCls, 'shrink-0')} aria-label="Member">
          <option value="">Everyone</option>
          <option value="none">Unattributed</option>
          {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          {accounts.map(a => <option key={a.id} value={accountValue(a.id)}>{a.name} (account)</option>)}
        </Select>
        <Select value={active.kind ?? ''} onChange={e => apply({ kind: (e.target.value || null) as HistoryFilters['kind'] })} className={cn(fieldCls, 'shrink-0')} aria-label="Type">
          <option value="">All types</option>
          <option value="general">General</option>
          <option value="show">Shows</option>
        </Select>
        {categoryKeys.length > 0 && (
          <Select value={active.category ?? ''} onChange={e => apply({ category: e.target.value || null })} className={cn(fieldCls, 'shrink-0')} aria-label="Category">
            <option value="">All categories</option>
            {categoryKeys.map(c => <option key={c} value={c}>{categoryLabel(moneySettings, c)}</option>)}
          </Select>
        )}
        {usedTags.length > 0 && (
          <Select value={active.tag ?? ''} onChange={e => apply({ tag: e.target.value || null })} className={cn(fieldCls, 'shrink-0')} aria-label="Tag">
            <option value="">All tags</option>
            {usedTags.map(t => <option key={t} value={t}>#{t}</option>)}
          </Select>
        )}
        {moneySettings.features.projects && usedProjects.length > 0 && (
          <Select value={active.project ?? ''} onChange={e => apply({ project: e.target.value || null })} className={cn(fieldCls, 'shrink-0')} aria-label="Project">
            <option value="">All projects</option>
            {usedProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
        <div className="relative order-first min-w-0 basis-full sm:order-none sm:ml-auto sm:basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-300" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search entries…"
            aria-label="Search entries"
            className={cn(fieldCls, 'w-full pl-9')}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-brand-200 py-16 text-center text-sm text-gray-500">
          {isFiltered ? 'No entries match these filters.' : 'No entries yet.'}
        </div>
      ) : (
        <div className={cn('overflow-x-auto rounded-2xl border border-brand-200 bg-white transition-opacity', isPending && 'opacity-60')} aria-busy={isPending}>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-brand-100 bg-gray-50">
                <th className={cn(thCls, 'hidden pl-4 pr-3 sm:table-cell')}>Date</th>
                <th className={cn(thCls, 'pl-4 pr-2 sm:pl-0')}>Description</th>
                <th className={cn(thCls, 'hidden pr-3 sm:table-cell')}>Member</th>
                <th className={cn(thCls, 'pr-3 text-right')}>Amount</th>
                <th className={cn(thCls, 'hidden pr-3 text-right md:table-cell')}>Mem. bal.</th>
                <th className={cn(thCls, 'pr-2 text-right')}>Fund after</th>
                <th className="py-2.5 pl-1 pr-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {rows.map((t, i) => {
                const showTitle = t.show_id ? showTitleById[t.show_id] : null
                const badge = showTitle
                  ? { label: showTitle, kind: 'show' as const }
                  : t.category
                    ? { label: categoryLabel(moneySettings, t.category), kind: 'category' as const }
                    : undefined
                const startsMonth = i === 0 || monthKey(rows[i - 1].date) !== monthKey(t.date)
                return (
                  <Fragment key={t.id}>
                    {startsMonth && (
                      <tr className="bg-gray-50">
                        <td colSpan={7} className="px-4 py-2 font-display text-sm font-bold text-brand-400 dark:text-emerald-400">{monthLabel(t.date)}</td>
                      </tr>
                    )}
                    <TransactionTableRow
                      transaction={t}
                      members={members}
                      shows={shows}
                      budgets={budgets}
                      payerName={holderOf(t)}
                      badge={badge}
                      afterFundTotal={t.after_total}
                      afterMemberBalance={t.after_holder ?? undefined}
                    />
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <ShowMore shown={rows.length} count={page.count} />
    </div>
  )
}
