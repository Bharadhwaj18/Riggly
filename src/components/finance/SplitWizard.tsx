'use client'

import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { useState, useTransition, useMemo } from 'react'
import { Check, ArrowRight, Download, X, Plus } from 'lucide-react'
import { splitShows, type ShowSplitInput, type SplitPayment } from '@/actions/finance'
import { describeSplitRule, splitRulesFrom } from '@/lib/finance/settings'
import { computeEntitlements, computeBalanceTopUp, computeShowSettlement, poolShowSettlements, routeSettlement, settlementMemberIds, type Payment } from '@/lib/finance/settlement'
import { Button } from '@/components/ui/Button'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { SegmentedTabs } from '@/components/ui/Chip'
import { useToast } from '@/components/ui/Toaster'
import { cn } from '@/lib/utils'
import { buildSplitReportPdf, type SplitReportLine, type SplitReportRow, type SplitReportShow } from '@/lib/pdf/financeReports'
import { AddTransactionModal } from '@/components/finance/AddTransactionModal'
import { netToSplit, pendingTotal, toComeIn, toPay } from '@/lib/finance/pending-entries'
import type { FinanceTransaction, PendingEntry } from '@/types/finance'
import type { Show } from '@/types/shows'
import type { SplitRunReport } from '@/types/split-run'
import { Select } from '@/components/ui/Select'
import { accountIdOf, accountValue } from '@/lib/finance/accounts'

interface Member { id: string; name: string }
interface Props {
  shows: Show[]
  members: Member[]
  /** Same members, but with the current user's own display name instead of "You" — used for anything that becomes a permanent record other people read later (a saved transaction description, the downloadable report), never for on-screen labels. */
  realNames: Member[]
  /** People not sharing in splits (Merch crew) who may still have paid for something: only for showing their name. */
  otherNames?: Member[]
  txnsByShow: Record<string, FinanceTransaction[]>
  /** Payments still pending per show. What's still to be paid is set aside before sharing; whoever holds the cash keeps holding it. */
  pendingByShow: Record<string, PendingEntry[]>
  memberBalances: Record<string, number>
  /** Each member's current tagged Band Fund balance (category 'fund' only) — used to decide who can safely absorb another payer's share without a real payment existing for it. */
  memberFundBalances: Record<string, number>
  /** Open band accounts and what each holds, as possible payers. Empty when band accounts are off. */
  accounts: { id: string; name: string; balance: number }[]
}

function round2(n: number) { return Math.round(n * 100) / 100 }

/** Sum of a show's own transactions, per member — credits positive, debits negative. */
function cashPositionsFor(txns: FinanceTransaction[]): Record<string, number> {
  const positions: Record<string, number> = {}
  for (const t of txns) {
    if (!t.member_id) continue
    positions[t.member_id] = round2((positions[t.member_id] ?? 0) + t.amount)
  }
  return positions
}

/** Whoever ended up holding the most cash for a show keeps the Band Fund's cut — no manual override. */
function holderFor(txns: FinanceTransaction[], fallback: string): string {
  const positions = cashPositionsFor(txns)
  const sorted = Object.entries(positions).sort((a, b) => b[1] - a[1])
  return sorted[0]?.[0] ?? fallback
}

/** The transaction description for one payment — used both when confirming and previewing. */
function descriptionFor(payment: Payment, nameOf: (id: string) => string, showTitles: string, fundName: string): string {
  return payment.from === payment.to
    ? `Covered own share from ${fundName} — ${showTitles}`
    : `Paid ${nameOf(payment.to)}'s share — ${showTitles}`
}

export function SplitWizard({ shows, members, realNames, otherNames = [], txnsByShow, pendingByShow, memberBalances, memberFundBalances, accounts }: Props) {
  const { money: fmt, settings: moneySettings } = useMoney()
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    if (shows.length !== 1) return new Set()
    const net = netToSplit(txnsByShow[shows[0].id] ?? [], pendingByShow[shows[0].id] ?? [])
    return net > 0 ? new Set([shows[0].id]) : new Set()
  })
  const [bandPct, setBandPct] = useState(moneySettings.fundPercent)
  // The workspace's sharing rules: cuts off the top, then equal / percentage / ratio / fixed amounts.
  const rules = splitRulesFrom(moneySettings, members.map(m => m.id))
  const isFixed = moneySettings.shareMode === 'fixed'
  const cutMemberIds = rules.cuts.map(c => c.memberId)
  const [involvedByShow, setInvolvedByShow] = useState<Record<string, Set<string>>>(
    Object.fromEntries(shows.map(s => [s.id, new Set(members.map(m => m.id))]))
  )
  const [isPending, startTransition] = useTransition()
  const toast = useToast()

  const selectedShows = shows.filter(s => selectedIds.has(s.id))

  // Every transaction, reimbursements included — a category:'reimbursement'
  // debit shrinks net and the equal split exactly like any other show
  // expense (see perShow's computeEntitlements call). What's special about
  // it is only that the fronter's guaranteed the full amount back on top
  // of their base cut, never subject to the absorption floor.
  const netForShow = (showId: string) => {
    return netToSplit(txnsByShow[showId] ?? [], pendingByShow[showId] ?? [])
  }

  // Per-show computation: ideal equal split, cash positions, guaranteed
  // reimbursements, and this show's capacity/amountOwed contribution.
  // Memoized since it feeds both the preview and submit.
  const perShow = useMemo(() => {
    return selectedShows.map(show => {
      const involved = [...(involvedByShow[show.id] ?? new Set())]
      const showTxns = txnsByShow[show.id] ?? []

      // Anyone who fronted money for this show needs to be paid back even
      // if they're not "involved" (not entitled to an equal-split cut) —
      // e.g. someone who covered fuel for a show they didn't perform in.
      // Everything below that computes cash positions/reimbursements runs
      // over this wider set; only the equal-split cut itself (memberShares,
      // via computeEntitlements) stays scoped to `involved`.
      const net = netForShow(show.id)
      const txnMemberIds = [...new Set(showTxns.filter(t => t.member_id).map(t => t.member_id as string))]
      // Anyone paid a cut off the top is owed money from this show too, played or not.
      const settlementIds = settlementMemberIds(involved, [...txnMemberIds, ...(net > 0 ? cutMemberIds : [])])

      // A `category: 'reimbursement'` expense (fuel, parking, a personal
      // cost for the show) is a debit like any other for the purposes of
      // net and the equal split — it shrinks net, and everyone's (incl.
      // Band Fund's) base cut is the standard % split of that already-
      // shrunk net, same as a normal show expense. What's special about it
      // is only that the fronter is guaranteed their money back in full,
      // added on top of their base cut. Any other fronted expense isn't
      // reimbursed per show at all — if it ever leaves someone's overall
      // balance negative, that's handled once, batch-wide, as a Balance
      // Top-up (see below), not here.
      const { memberShares, bandFundAmount } = computeEntitlements(net, involved, bandPct, {}, rules)
      const cashPositions = cashPositionsFor(showTxns)
      const bandFundHolderId = holderFor(showTxns, members[0]?.id ?? '')

      const guaranteedReimbursements: Record<string, number> = {}
      for (const id of settlementIds) {
        const guaranteed = round2(
          showTxns.filter(t => t.member_id === id && t.category === 'reimbursement' && t.amount < 0)
            .reduce((sum, t) => sum - t.amount, 0)
        )
        if (guaranteed > 0) guaranteedReimbursements[id] = guaranteed
      }

      const settlement = computeShowSettlement({
        involvedMemberIds: settlementIds,
        entitlements: memberShares,
        bandFundAmount,
        bandFundHolderId,
        cashPositions,
        reimbursements: guaranteedReimbursements,
      })

      return { show, net, involved, settlementIds, memberShares, bandFundAmount, bandFundHolderId, cashPositions, guaranteedReimbursements, settlement }
    })
    // netForShow derives purely from txnsByShow and pendingByShow, already listed below, and
    // `members` only supplies a fallback id — listing the function itself
    // would just churn on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedShows, involvedByShow, bandPct, txnsByShow, pendingByShow, moneySettings])

  // Anyone who fronted general (non-guaranteed) money somewhere in this
  // batch gets made whole once, using their real current Band Fund balance
  // — which already reflects every front and every collection across
  // every selected show, not a hypothetical "before this show" figure. If
  // that's still ≥ ₹0, their own money already covered it and nothing
  // needs to move; if it's negative, top it up to exactly ₹0. Deliberately
  // batch-wide, not per-show: someone who fronts money in one show and
  // collects it back in another, within the same batch, should net
  // against themselves before any of it counts as a real shortfall.
  const balanceTopUp = useMemo(() => {
    const frontedIds = new Set<string>()
    for (const p of perShow) {
      for (const id of p.settlementIds) {
        const generalPosition = round2((p.cashPositions[id] ?? 0) + (p.guaranteedReimbursements[id] ?? 0))
        if (generalPosition < 0) frontedIds.add(id)
      }
    }
    const result: Record<string, number> = {}
    for (const id of frontedIds) {
      const topUp = computeBalanceTopUp(memberBalances[id] ?? 0)
      if (topUp > 0) result[id] = topUp
    }
    return result
  }, [perShow, memberBalances])

  const pooled = useMemo(() => {
    const base = poolShowSettlements(perShow.map(p => p.settlement))
    const amountOwed = { ...base.amountOwed }
    for (const [id, amount] of Object.entries(balanceTopUp)) {
      amountOwed[id] = round2((amountOwed[id] ?? 0) + amount)
    }
    return { capacity: base.capacity, amountOwed }
  }, [perShow, balanceTopUp])
  // Auto mode's routed payments — a member's own spare capacity from this
  // batch, then their pre-existing Band Fund, cover their own share first;
  // whatever's left routes to whoever can pay it with the fewest, cleanest
  // transactions. See lib/finance/settlement.ts's routeSettlement.
  const payments = useMemo(
    () => routeSettlement(pooled.amountOwed, pooled.capacity, memberFundBalances),
    [pooled, memberFundBalances]
  )

  // Auto mode (default): the algorithm's own routed payments above. Manual mode: show each person's
  // amount owed and everyone's Band Fund, and let a person assign who pays whom themselves.
  const [pickedMode, setMode] = useState<'manual' | 'auto'>('auto')
  // Money sitting in a band account is paid out by hand, so Auto mode (which routes between members) steps aside.
  const hasAccountMoney = selectedShows.some(s => (txnsByShow[s.id] ?? []).some(t => t.account_id))
  const mode = hasAccountMoney ? 'manual' : pickedMode
  const accountBalanceOf = (value: string) => accounts.find(a => a.id === accountIdOf(value))?.balance ?? 0

  // Manual assignment scratchpad — recipientId -> one or more {payerId,
  // amount} rows, so a recipient's payment can be split across more than
  // one payer if needed, including paying themselves.
  interface Assignment { payerId: string; amount: number }
  const [assignmentsByRecipient, setAssignmentsByRecipient] = useState<Record<string, Assignment[]>>({})

  // Every calculation behind each person's amount, show by show — the full
  // audit trail behind the pooled amountOwed figure.
  interface BreakdownLine {
    showTitle: string
    entitlement: number
    cashPosition: number
    /** A category:'reimbursement' expense (fuel etc.) for this show, always paid back in full on top of the cut. */
    guaranteedReimbursed: number
    isBandFundHolder: boolean
    bandFundAmount: number
    /** What this show adds to their pooled amount owed — their cut, plus any guaranteed reimbursement. Doesn't include Balance Top-up, which isn't attributable to one show — see balanceTopUp. */
    owedFromShow: number
  }
  const breakdownByPerson = useMemo(() => {
    const map: Record<string, BreakdownLine[]> = {}
    for (const p of perShow) {
      for (const id of p.settlementIds) {
        const entitlement = p.memberShares[id] ?? 0
        const cashPosition = p.cashPositions[id] ?? 0
        const guaranteedReimbursed = p.guaranteedReimbursements[id] ?? 0
        const isBandFundHolder = id === p.bandFundHolderId
        ;(map[id] ??= []).push({
          showTitle: p.show.title,
          entitlement,
          cashPosition,
          guaranteedReimbursed,
          isBandFundHolder,
          bandFundAmount: p.bandFundAmount,
          owedFromShow: round2(entitlement + guaranteedReimbursed),
        })
      }
    }
    return map
  }, [perShow])

  const totalNet = perShow.reduce((s, p) => s + p.net, 0)
  const totalBandFund = perShow.reduce((s, p) => s + p.bandFundAmount, 0)

  // Everyone touched by any selected show, in a stable order — includes
  // anyone owed a reimbursement even if they weren't "involved" (no cut).
  const allInvolvedIds = members.map(m => m.id).filter(id => perShow.some(p => p.settlementIds.includes(id)))

  // Rounded to the whole rupee — real settlements are always whole-rupee
  // amounts, and `fmt()` only ever displays whole rupees too. Keeping this
  // fractional (e.g. 13714.29) while the UI shows "₹13,714" meant typing
  // exactly what you see could never satisfy the assigned-vs-owed check —
  // a sub-rupee residual stayed forever, invisibly blocking Confirm. The
  // real routing math (routeSettlement) still runs on the exact pooled
  // figures — only this manual-assignment/display helper rounds.
  const amountOwedFor = (id: string) => Math.round(pooled.amountOwed[id] ?? 0)

  const assignmentsFor = (recipientId: string): Assignment[] => {
    const existing = assignmentsByRecipient[recipientId]
    if (existing && existing.length > 0) return existing
    return [{ payerId: '', amount: amountOwedFor(recipientId) }]
  }

  const updateAssignment = (recipientId: string, index: number, patch: Partial<Assignment>) => {
    setAssignmentsByRecipient(prev => ({
      ...prev,
      [recipientId]: assignmentsFor(recipientId).map((a, i) => i === index ? { ...a, ...patch } : a),
    }))
  }
  const addAssignmentRow = (recipientId: string) => {
    setAssignmentsByRecipient(prev => ({
      ...prev,
      [recipientId]: [...assignmentsFor(recipientId), { payerId: '', amount: 0 }],
    }))
  }
  const removeAssignmentRow = (recipientId: string, index: number) => {
    setAssignmentsByRecipient(prev => {
      const rows = assignmentsFor(recipientId).filter((_, i) => i !== index)
      return { ...prev, [recipientId]: rows.length > 0 ? rows : [{ payerId: '', amount: 0 }] }
    })
  }

  // Each payer's real available money — same figure as the main Finance
  // page's Member Balances — minus everything currently assigned to them
  // (as payer, for any recipient, including themselves) so far. Updates
  // live as assignments change.
  const remainingFundFor = (memberId: string) => {
    const totalAssigned = allInvolvedIds
      .flatMap(id => assignmentsFor(id))
      .filter(a => a.payerId === memberId)
      .reduce((s, a) => s + (a.amount || 0), 0)
    return round2((accountIdOf(memberId) ? accountBalanceOf(memberId) : (memberBalances[memberId] ?? 0)) - totalAssigned)
  }

  // Manual mode's assignments, translated directly into payments — every
  // row (including a self-assignment) becomes one payment, exactly the
  // same shape routeSettlement produces for Auto mode.
  const manualPayments: Payment[] = allInvolvedIds.flatMap(id =>
    assignmentsFor(id)
      .filter(a => a.payerId && a.amount > 0)
      .map(a => ({ from: a.payerId, to: id, amount: round2(a.amount) }))
  )
  // Every recipient needs their full amount assigned to a payer (or payers)
  // before this can be confirmed.
  const manualFullyAssigned = allInvolvedIds.every(id => {
    const assigned = round2(assignmentsFor(id).reduce((s, a) => s + (a.payerId ? (a.amount || 0) : 0), 0))
    return Math.abs(amountOwedFor(id) - assigned) < 0.01
  })

  const toggleShow = (id: string) => {
    if (netForShow(id) <= 0) return
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }
  const toggleInvolved = (showId: string, memberId: string) => {
    setInvolvedByShow(prev => {
      const next = new Set(prev[showId] ?? [])
      if (next.has(memberId)) next.delete(memberId); else next.add(memberId)
      return { ...prev, [showId]: next }
    })
  }

  // A show with nobody ticked is fine: its whole net goes to the fund (see computeEntitlements).
  const showsReady = perShow.length > 0
  // Auto mode can always confirm once shows are ready — the algorithm
  // routes everything. Manual mode also needs every recipient's full
  // amount actually assigned to a payer first.
  const canConfirm = showsReady && (mode === 'auto' || manualFullyAssigned)
  const confirmBlocked = canConfirm ? null
    : !showsReady ? 'Pick at least one show to split first.'
    : 'Everyone owed money needs their full amount assigned to who pays them, under “Who gets what”.'

  const accountName = (id: string) => accounts.find(a => a.id === accountIdOf(id))?.name ?? 'Account'
  const nameOf = (id: string) => accountIdOf(id) ? accountName(id) : [...members, ...otherNames].find(m => m.id === id)?.name ?? 'Unknown'
  // "You" only ever makes sense to whoever's looking at the screen right
  // now — a saved transaction description gets read by every band member,
  // forever, so it always uses the real display name instead.
  const realNameOf = (id: string) => accountIdOf(id) ? accountName(id) : [...realNames, ...otherNames].find(m => m.id === id)?.name ?? 'Unknown'

  const [isDownloading, setIsDownloading] = useState(false)

  // Everything the Split Report PDF is built from — also what gets frozen
  // into Split History when the split is confirmed.
  const buildReport = (): SplitRunReport => {
      // Reflect whichever mode is active — the manual assignments if
      // that's what was actually decided, or the algorithm's routing.
      const activePayments = mode === 'auto' ? payments : manualPayments

      const rows: SplitReportRow[] = allInvolvedIds.map(id => {
        const lines: SplitReportLine[] = breakdownByPerson[id] ?? []
        const outgoing = activePayments.filter(p => p.from === id && p.to !== id)
        const self = activePayments.find(p => p.from === id && p.to === id)
        const incoming = activePayments.filter(p => p.to === id && p.from !== id)
        // Same logic as the Manual mode Band Fund balances panel: real
        // balance minus whatever they're paying out for anyone (including
        // themselves) — how much they still have spare, not a projected
        // final balance including what they're due to receive.
        const paidOut = round2(activePayments.filter(p => p.from === id).reduce((s, p) => s + p.amount, 0))
        const newFundBalance = round2((memberBalances[id] ?? 0) - paidOut)
        return {
          name: realNameOf(id),
          lines,
          owed: amountOwedFor(id),
          balanceTopUp: balanceTopUp[id] ?? 0,
          selfPaid: self?.amount ?? 0,
          outgoing: outgoing.map(p => ({ to: realNameOf(p.to), amount: p.amount })),
          incoming: incoming.map(p => ({ from: realNameOf(p.from), amount: p.amount })),
          newFundBalance,
        }
      })

      // One card per show — the exact same shape as the on-screen show
      // preview (title, net, its own transactions, each person's plain cut
      // and the plain Band Fund %), so the report reads as a full record
      // of every show that went into this split. Every name here is a real
      // display name — a downloaded report has no "current viewer" for
      // "You" to be relative to.
      const showDetails: SplitReportShow[] = perShow.map(p => ({
        showTitle: p.show.title,
        net: p.net,
        transactions: [
          ...(txnsByShow[p.show.id] ?? []).map(t => ({ description: t.description, memberName: t.member_id ? realNameOf(t.member_id) : null, amount: t.amount })),
          ...toPay(pendingByShow[p.show.id] ?? []).map(t => ({ description: `${t.description} (set aside, not paid yet)`, memberName: null, amount: t.amount })),
        ],
        cuts: p.settlementIds.map(id => ({ name: realNameOf(id), cut: p.memberShares[id] ?? 0, reimbursement: p.guaranteedReimbursements[id] ?? 0 })),
        bandFundHolderName: realNameOf(p.bandFundHolderId),
        bandFundAmount: p.bandFundAmount,
      }))

      // Every band member's Band Fund, not just whoever's involved in this
      // split — same spare-capacity formula as the involved-only rows
      // above, just over the full roster so someone who sat this batch out
      // still shows their current, unchanged balance.
      const allBalances = realNames.map(m => {
        const paidOut = round2(activePayments.filter(p => p.from === m.id).reduce((s, p) => s + p.amount, 0))
        return { name: m.name, balance: round2((memberBalances[m.id] ?? 0) - paidOut) }
      })

      const meta: SplitRunReport['meta'] = {
        mode,
        balancesBefore: realNames.map(m => ({ name: m.name, balance: round2(memberBalances[m.id] ?? 0) })),
        involvedByShow: perShow.map(p => ({ showTitle: p.show.title, names: p.involved.map(realNameOf) })),
      }
      return {
        showTitles: selectedShows.map(s => s.title), bandPct, shows: showDetails, rows, totalNet, totalBandFund, allBalances, meta,
        currency: moneySettings.currency, fundName: moneySettings.fundName, ruleText: describeSplitRule(moneySettings, bandPct, realNameOf),
      }
  }

  const handleSplit = () => {
    if (!canConfirm) return
    const shows_: ShowSplitInput[] = selectedShows.map(s => ({ showId: s.id, showTitle: s.title }))
    const showTitles = selectedShows.map(s => s.title).join(', ')
    const activePayments = mode === 'auto' ? payments : manualPayments
    const splitPayments: SplitPayment[] = activePayments
      .filter(p => p.amount > 0)
      .map(p => ({ from: p.from, to: p.to, amount: round2(p.amount), description: descriptionFor(p, realNameOf, showTitles, moneySettings.fundName) }))
    startTransition(async () => {
      const result = await splitShows(shows_, splitPayments, buildReport())
      if (result && 'error' in result && result.error) toast(result.error, 'error')
    })
  }

  const handleDownloadReport = () => {
    setIsDownloading(true)
    try {
      const r = buildReport()
      buildSplitReportPdf(r.showTitles, r.bandPct, r.shows, r.rows, r.totalNet, r.totalBandFund, r.allBalances, { currency: r.currency, fundName: r.fundName, ruleText: r.ruleText })
      toast('Report downloaded', 'success')
    } finally {
      setIsDownloading(false)
    }
  }

  const activePaymentsNow = mode === 'auto' ? payments : manualPayments
  const transferCount = activePaymentsNow.filter(p => p.from !== p.to && p.amount > 0).length
  const artistsTotal = totalNet - totalBandFund

  // Progress is derived from what's actually filled in, not a gate: every section stays on the
  // page, the stepper just shows where the split stands and jumps between them.
  const shownStep = selectedShows.length === 0 ? 1 : !canConfirm ? 3 : 4
  const steps: { id: string; label: string; done: boolean }[] = [
    { id: 'split-shows', label: 'Select shows', done: selectedShows.length > 0 },
    { id: 'split-fund', label: `${moneySettings.fundName} share`, done: selectedShows.length > 0 },
    { id: 'split-who', label: 'Who gets what', done: canConfirm },
    { id: 'split-review', label: 'Review & confirm', done: false },
  ]

  const card = 'rounded-2xl border border-brand-200 bg-white p-5 shadow-sm'

  return (
    <div className="space-y-5 pb-20 lg:pb-0">
      {/* Stepper — compressed to a progress bar on phones */}
      <nav aria-label="Split steps">
        <div className="lg:hidden">
          <div className="mb-1.5 flex items-center justify-between text-xs font-extrabold text-gray-900">
            <span>Step {shownStep} of 4</span>
            <span key={shownStep} className="animate-fade-up font-semibold text-gray-500">{steps[shownStep - 1].label}</span>
          </div>
          <div className="flex gap-1">
            {steps.map((s, i) => (
              <span key={s.id} className={cn('h-1.5 flex-1 rounded-full transition-colors duration-300', i + 1 <= shownStep ? 'bg-brand-400' : 'bg-brand-200')} />
            ))}
          </div>
        </div>
        <ol className="hidden items-center gap-2 lg:flex">
          {steps.map((s, i) => {
            const current = i + 1 === shownStep
            return (
              <li key={s.id} className="flex items-center gap-2">
                {i > 0 && <span className="h-0.5 w-5 bg-brand-200" />}
                <a
                  href={`#${s.id}`}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-xs font-extrabold transition-colors',
                    current ? 'bg-brand-400 text-white' : s.done ? 'bg-brand-100 text-brand-700' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  )}
                >
                  {s.done && !current ? '✓ ' : `${i + 1} · `}{s.label}
                </a>
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* 1 · Show selection */}
          <section id="split-shows" className={cn(card, 'scroll-mt-6')}>
            <SectionLabel className="mb-3">Select shows to split together</SectionLabel>
            <div className="space-y-2">
              {shows.map(s => {
                const selected = selectedIds.has(s.id)
                const net = netForShow(s.id)
                const txns = txnsByShow[s.id] ?? []
                const aside = toPay(pendingByShow[s.id] ?? [])
                const coming = toComeIn(pendingByShow[s.id] ?? [])
                const involved = involvedByShow[s.id] ?? new Set()
                const showData = perShow.find(p => p.show.id === s.id)

                const inAccount = txns.some(t => t.account_id)
                const splittable = net > 0
                return (
                  <div key={s.id} className={cn('rounded-xl border transition-colors', selected ? 'border-brand-400 bg-brand-50' : 'border-brand-200')}>
                    <button type="button" onClick={() => toggleShow(s.id)} disabled={!splittable}
                      className={cn('flex w-full items-center gap-3 px-4 py-3 text-left', !splittable && 'cursor-not-allowed opacity-60')}>
                      <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors',
                        !splittable ? 'border-gray-200 bg-gray-100' : selected ? 'border-brand-400 bg-brand-400' : 'border-gray-300')}>
                        {selected && splittable && <Check className="h-3 w-3 text-white" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cn('font-semibold', splittable ? 'text-gray-900' : 'text-gray-400')}>{s.title}</p>
                        {s.show_date && <p className="text-xs text-gray-500">
                          {new Date(s.show_date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}
                          {s.venue ? ` · ${s.venue}` : ''}
                        </p>}
                        {!splittable && <p className="text-xs text-red-500">Awaiting credit — can&apos;t split yet</p>}
                        {splittable && inAccount && <p className="text-xs text-gray-500">Some of this money is in a band account, which can pay out.</p>}
                      </div>
                      <p className={cn('text-sm font-bold tabular-nums', net < 0 ? 'text-red-500' : 'text-gray-800')}>
                        {net < 0 ? '−' : ''}{fmt(net)}
                      </p>
                    </button>

                    {selected && (
                      <div className="space-y-3 border-t border-brand-100 px-4 py-3">
                        {/* Transactions breakdown */}
                        {txns.length + aside.length > 0 && (
                          <div className="space-y-1 text-xs text-gray-500">
                            {txns.map(t => (
                              <div key={t.id} className="flex items-center justify-between gap-3">
                                <span className="min-w-0">{t.description} {t.member_id && <span className="text-gray-400">({nameOf(t.member_id)})</span>}</span>
                                <span className={cn('shrink-0 tabular-nums', t.amount >= 0 ? 'text-emerald-700' : 'text-red-500')}>
                                  {t.amount >= 0 ? '+' : '−'}{fmt(t.amount)}
                                </span>
                              </div>
                            ))}
                            {aside.map(p => (
                              <div key={p.id} className="flex items-center justify-between gap-3">
                                <span className="min-w-0">{p.description} <span className="font-semibold text-amber-700">(set aside, not paid yet)</span></span>
                                <span className="shrink-0 tabular-nums text-red-500">−{fmt(p.amount)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {coming.length > 0 && (
                          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                            {fmt(pendingTotal(coming))} hasn’t come in yet, so it isn’t shared here. If you split now, it goes to the {moneySettings.fundName} when it arrives.
                          </p>
                        )}

                        {/* Missed something? Add it straight to this show, right here. */}
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs text-gray-400">
                            {txns.length === 0 ? 'No expenses logged for this show yet.' : 'Missing an expense?'}
                          </p>
                          <AddTransactionModal members={members} shows={shows} lockedShow={{ id: s.id, title: s.title }} />
                        </div>

                        {/* Involved members */}
                        <div>
                          <p className="mb-1.5 text-xs font-semibold text-gray-500">Involved</p>
                          <div className="flex flex-wrap gap-1.5">
                            {members.map(m => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => toggleInvolved(s.id, m.id)}
                                className={cn('rounded-full px-3 py-1 text-xs font-bold transition-colors',
                                  involved.has(m.id) ? 'bg-brand-400 text-white' : 'bg-brand-100 text-gray-500 hover:bg-brand-200')}
                              >
                                {m.name}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Ideal equal split preview — the plain {bandPct}/{100-bandPct} split, plus
                            whatever anyone's owed back on top for a guaranteed (fuel etc.) reimbursement.
                            Includes anyone owed a reimbursement even if they're not "involved" (no cut) —
                            e.g. someone who fronted an expense for a show they didn't perform in. */}
                        {showData && showData.settlementIds.length > 0 && (
                          <div className="space-y-1 border-t border-brand-100 pt-2 text-xs">
                            {showData.settlementIds.map(id => {
                              const cut = showData.memberShares[id] ?? 0
                              const reimbursement = showData.guaranteedReimbursements[id] ?? 0
                              const notInvolved = !showData.involved.includes(id)
                              return (
                                <div key={id} className="flex items-center justify-between text-gray-600">
                                  <span>
                                    {nameOf(id)}
                                    {notInvolved && <span className="ml-1.5 text-[10px] font-medium text-gray-400">(not involved)</span>}
                                    {reimbursement > 0 && <span className="ml-1.5 text-[10px] font-medium text-sky-700">+{fmt(reimbursement)} paid from pocket</span>}
                                  </span>
                                  <span className="font-semibold tabular-nums">{fmt(cut + reimbursement)}</span>
                                </div>
                              )
                            })}
                            <div className="flex items-center justify-between pt-1 text-brand-600">
                              <span>{moneySettings.fundName} ({bandPct}%) <span className="text-gray-400">(kept by {nameOf(showData.bandFundHolderId)})</span></span>
                              <span className="font-semibold tabular-nums">{fmt(showData.bandFundAmount)}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-brand-50 px-4 py-2.5">
              <span className="text-sm font-medium text-gray-600">Total net</span>
              <span className="font-display text-lg font-bold text-gray-900">{fmt(totalNet)}</span>
            </div>
          </section>

          {/* 2 · Band fund slider */}
          <section id="split-fund" className={cn(card, 'scroll-mt-6')}>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <SectionLabel>{moneySettings.fundName} share</SectionLabel>
              <span className="font-display text-2xl font-bold text-gray-900">{isFixed ? fmt(totalBandFund) : `${bandPct}%`}</span>
            </div>
            {isFixed ? (
              <p className="text-sm text-gray-500">Everyone who played gets their fixed amount; the {fmt(totalBandFund)} left goes to the {moneySettings.fundName}.</p>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between gap-3 text-sm text-gray-500">
                  <span>{moneySettings.fundName} <span className="font-bold text-brand-600">{bandPct}%</span> = {fmt(totalBandFund)}</span>
                  <span>Artists <span className="font-bold text-emerald-700">{100 - bandPct}%</span> ({moneySettings.shareMode === 'percent' ? 'by percentage' : moneySettings.shareMode === 'ratio' ? 'by ratio' : 'equal split'})</span>
                </div>
                <input type="range" min={0} max={100} step={5} value={bandPct}
                  onChange={e => setBandPct(Number(e.target.value))}
                  aria-label={`${moneySettings.fundName} percentage`}
                  className="w-full cursor-pointer accent-brand-400" />
                <div className="mt-1 flex justify-between text-xs font-semibold text-gray-400"><span>0%</span><span>100%</span></div>
                {/* The ends of a thin slider are hard to hit on a phone, so both have a button of their own. */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[{ pct: 0, label: 'All to members' }, { pct: 100, label: `All to ${moneySettings.fundName}` }].map(o => (
                    <button key={o.pct} type="button" onClick={() => setBandPct(o.pct)} aria-pressed={bandPct === o.pct}
                      className={cn('min-h-11 rounded-xl border px-3 py-2 text-sm font-bold transition-colors',
                        bandPct === o.pct ? 'border-brand-400 bg-brand-400 text-white' : 'border-brand-200 bg-white text-gray-700 hover:bg-brand-50')}>
                      {o.pct}% · {o.label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-xs text-gray-600">
              How it&apos;s shared: {describeSplitRule(moneySettings, bandPct, nameOf)}. An admin can change this in Workspace settings → Money.
            </p>
          </section>

          {/* 3 · Who gets what — Manual / Auto mode switch */}
          {perShow.length > 0 && !hasAccountMoney && (
            <SegmentedTabs
              tabs={[{ value: 'auto', label: 'Auto' }, { value: 'manual', label: 'Manual' }]}
              value={mode}
              onChange={setMode}
            />
          )}

          {/* Manual mode — the plain numbers, plus assign your own payer(s) per recipient. */}
          {mode === 'manual' && perShow.length > 0 && (
            <section id="split-who" className={cn(card, 'scroll-mt-6')}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <SectionLabel>Who&apos;s supposed to get what</SectionLabel>
                <span className="text-xs text-gray-500">{fmt(artistsTotal)} to artists</span>
              </div>
              <div className="divide-y divide-brand-100">
                {allInvolvedIds.map(id => {
                  const owed = amountOwedFor(id)
                  const rows = assignmentsFor(id)
                  const assigned = round2(rows.reduce((s, a) => s + (a.payerId ? (a.amount || 0) : 0), 0))
                  const remaining = round2(owed - assigned)
                  const lines = breakdownByPerson[id] ?? []
                  const cut = round2(lines.reduce((s, l) => s + l.entitlement, 0))
                  const guaranteedReimbursement = round2(lines.reduce((s, l) => s + l.guaranteedReimbursed, 0))
                  const topUp = balanceTopUp[id] ?? 0

                  return (
                    <div key={id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-extrabold text-brand-700">
                          {nameOf(id).charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{nameOf(id)}</span>
                        <span className="text-sm font-bold tabular-nums text-emerald-700">Gets {fmt(owed)}</span>
                      </div>
                      {(guaranteedReimbursement > 0.01 || topUp > 0.01) && (
                        <p className="mt-1 pl-11 text-xs text-gray-400">
                          {fmt(cut)} cut
                          {guaranteedReimbursement > 0.01 && ` + ${fmt(guaranteedReimbursement)} paid from pocket (fuel etc.)`}
                          {topUp > 0.01 && ` + ${fmt(topUp)} balance top-up`}
                        </p>
                      )}
                      <div className="mt-2 space-y-1.5 pl-0 sm:pl-11">
                        {rows.map((row, i) => (
                          <div key={i} className="flex items-center gap-1.5">
                            <Select
                              value={row.payerId}
                              onChange={e => updateAssignment(id, i, { payerId: e.target.value })}
                              className="min-w-0 flex-1 rounded-lg border border-brand-200 bg-white px-2 py-2 text-xs text-gray-900 focus:border-brand-400 focus:outline-none"
                            >
                              <option value="">Paid by…</option>
                              {accounts.map(a => (
                                <option key={a.id} value={accountValue(a.id)}>{a.name} · {fmt(a.balance)}</option>
                              ))}
                              {members.map(m => (
                                <option key={m.id} value={m.id}>{m.id === id ? `${m.name} (self, from ${moneySettings.fundName})` : m.name}</option>
                              ))}
                            </Select>
                            <input
                              type="number"
                              value={row.amount || ''}
                              onChange={e => updateAssignment(id, i, { amount: Number(e.target.value) })}
                              placeholder="Amount"
                              className="w-24 rounded-lg border border-brand-200 bg-white px-2 py-2 text-xs tabular-nums text-gray-900 focus:border-brand-400 focus:outline-none"
                            />
                            {rows.length > 1 && (
                              <button type="button" onClick={() => removeAssignmentRow(id, i)} aria-label="Remove" className="shrink-0 text-gray-400 hover:text-red-500">
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-0.5">
                          <button type="button" onClick={() => addAssignmentRow(id)} className="flex items-center gap-1 text-xs font-bold text-brand-600 hover:underline">
                            <Plus className="h-3 w-3" /> Add payer
                          </button>
                          {Math.abs(remaining) > 0.01 && (
                            <span className={cn('text-xs font-semibold tabular-nums', remaining > 0 ? 'text-amber-600' : 'text-red-500')}>
                              {remaining > 0 ? `${fmt(remaining)} unassigned` : `${fmt(-remaining)} over-assigned`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <SectionLabel className="mb-2 mt-6">{moneySettings.fundName} balances</SectionLabel>
              <div className="divide-y divide-brand-100 rounded-xl border border-brand-100">
                {accounts.map(a => {
                  const remaining = remainingFundFor(accountValue(a.id))
                  return (
                    <div key={a.id} className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-sm font-medium text-gray-800">{a.name}</span>
                      <div className="text-right">
                        <span className={cn('text-sm font-bold tabular-nums', remaining < 0 ? 'text-red-500' : 'text-brand-600')}>{remaining < 0 ? '−' : ''}{fmt(remaining)}</span>
                        {Math.abs(remaining - a.balance) > 0.01 && <p className="text-[10px] text-gray-400">was {fmt(a.balance)}</p>}
                      </div>
                    </div>
                  )
                })}
                {members.map(m => {
                  const starting = memberBalances[m.id] ?? 0
                  const remaining = remainingFundFor(m.id)
                  return (
                    <div key={m.id} className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-sm font-medium text-gray-800">{m.name}</span>
                      <div className="text-right">
                        <span className={cn('text-sm font-bold tabular-nums', remaining < 0 ? 'text-red-500' : 'text-brand-600')}>
                          {remaining < 0 ? '−' : ''}{fmt(remaining)}
                        </span>
                        {Math.abs(remaining - starting) > 0.01 && (
                          <p className="text-[10px] text-gray-400">was {fmt(starting)}</p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <p className="mt-4 text-xs text-gray-400">
                Assign who pays whom above — {moneySettings.fundName} balances update as you go. Switch to Auto mode for the algorithm&apos;s own suggestion.
              </p>
            </section>
          )}

          {mode === 'auto' && (
          <>
          {/* Settlement */}
          {payments.length > 0 && (
            <section id="split-who" className={cn(card, 'scroll-mt-6')}>
              <SectionLabel className="mb-3">
                Settlement{selectedShows.length > 1 ? ' — pooled across all selected shows' : ''}
              </SectionLabel>
              <div className="divide-y divide-brand-100">
                {payments.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                    {p.from === p.to ? (
                      <span className="text-sm font-medium text-gray-800">{nameOf(p.from)} keeps their own share ({moneySettings.fundName})</span>
                    ) : (
                      <>
                        <span className="text-sm font-medium text-gray-800">{nameOf(p.from)}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                        <span className="text-sm font-medium text-gray-800">{nameOf(p.to)}</span>
                      </>
                    )}
                    <span className="ml-auto text-sm font-bold tabular-nums text-gray-900">{fmt(p.amount)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Complete breakdown — every number behind every payment above */}
          {allInvolvedIds.length > 0 && (
            <section className={card}>
              <SectionLabel className="mb-3">Complete breakdown</SectionLabel>
              <div className="space-y-3">
                {allInvolvedIds.map(id => {
                  const lines = breakdownByPerson[id] ?? []
                  const owed = amountOwedFor(id)
                  const topUp = balanceTopUp[id] ?? 0
                  const outgoing = payments.filter(p => p.from === id && p.to !== id)
                  const self = payments.find(p => p.from === id && p.to === id)
                  const incoming = payments.filter(p => p.to === id && p.from !== id)
                  const paidOut = round2(payments.filter(p => p.from === id).reduce((s, p) => s + p.amount, 0))

                  return (
                    <div key={id} className="rounded-xl border border-brand-100 bg-brand-50 p-4">
                      <p className="mb-2.5 text-sm font-semibold text-gray-900">{nameOf(id)}</p>
                      <div className="space-y-2 border-b border-brand-100 pb-2.5">
                        {lines.map((line, i) => (
                          <div key={i} className="text-xs">
                            <p className="mb-1 font-medium text-gray-500">{line.showTitle}</p>
                            <div className="space-y-0.5 pl-2 text-gray-600">
                              {line.entitlement > 0 ? (
                                <div className="flex items-center justify-between">
                                  <span>Equal share</span>
                                  <span className="tabular-nums">+{fmt(line.entitlement)}</span>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between text-gray-400">
                                  <span>Not involved in this show</span>
                                  <span className="tabular-nums">+{fmt(0)}</span>
                                </div>
                              )}
                              {line.guaranteedReimbursed > 0 && (
                                <div className="flex items-center justify-between text-sky-700">
                                  <span>Paid from pocket (fuel etc. — paid back in full)</span>
                                  <span className="tabular-nums">+{fmt(line.guaranteedReimbursed)}</span>
                                </div>
                              )}
                              {line.cashPosition < 0 && (
                                <div className="flex items-center justify-between text-gray-400">
                                  <span>Fronted from balance</span>
                                  <span className="tabular-nums">−{fmt(line.cashPosition)}</span>
                                </div>
                              )}
                              {line.cashPosition > 0 && (
                                <div className="flex items-center justify-between text-red-500">
                                  <span>Cash you handled for the show (needs to go back)</span>
                                  <span className="tabular-nums">−{fmt(line.cashPosition)}</span>
                                </div>
                              )}
                              {line.isBandFundHolder && (
                                <div className="flex items-center justify-between text-brand-600">
                                  <span>+ {moneySettings.fundName} share (you keep it)</span>
                                  <span className="tabular-nums">+{fmt(line.bandFundAmount)}</span>
                                </div>
                              )}
                              <div className="flex items-center justify-between border-t border-brand-100 pt-0.5 font-medium text-gray-700">
                                <span>Owed from this show</span>
                                <span className="tabular-nums text-emerald-700">+{fmt(line.owedFromShow)}</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {topUp > 0.01 && (
                        <div className="flex items-center justify-between pt-2.5 text-xs">
                          <span className="text-gray-500">Balance top-up <span className="text-gray-400">(brings their real balance back to {fmt(0)})</span></span>
                          <span className="tabular-nums font-medium text-emerald-700">+{fmt(topUp)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-2.5 text-sm font-semibold text-gray-900">
                        <span>Total owed</span>
                        <span className="tabular-nums text-emerald-700">{fmt(owed)}</span>
                      </div>
                      {paidOut > 0 && (
                        <div className="flex items-center justify-between pt-1 text-sm font-semibold text-gray-900">
                          <span>Total to pay out</span>
                          <span className="tabular-nums">{fmt(paidOut)}</span>
                        </div>
                      )}
                      <div className="mt-1.5 space-y-1">
                        {self && (
                          <p className="text-xs text-gray-500">Keeps {fmt(self.amount)} of their own share from {moneySettings.fundName}</p>
                        )}
                        {outgoing.map((p, i) => (
                          <p key={`out-${i}`} className="text-xs text-gray-500">
                            → Pays {nameOf(p.to)} {fmt(p.amount)}
                          </p>
                        ))}
                        {incoming.map((p, i) => (
                          <p key={`in-${i}`} className="text-xs text-gray-500">
                            ← Receives {fmt(p.amount)} from {nameOf(p.from)}
                          </p>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}
          </>
          )}

          {/* 4 · Review — on phones the summary and report button live here; on desktop they sit in the side rail */}
          <section id="split-review" className={cn(card, 'scroll-mt-6 lg:hidden')}>
            <SectionLabel className="mb-3">Review</SectionLabel>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-gray-500">Net from {selectedShows.length} show{selectedShows.length !== 1 ? 's' : ''}</dt><dd className="font-bold tabular-nums">{fmt(totalNet)}</dd></div>
              <div className="flex justify-between"><dt className="text-gray-500">{moneySettings.fundName} ({bandPct}%)</dt><dd className="font-bold tabular-nums">{fmt(totalBandFund)}</dd></div>
              <div className="flex justify-between"><dt className="text-gray-500">To artists</dt><dd className="font-bold tabular-nums">{fmt(artistsTotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-gray-500">Transfers</dt><dd className="font-bold tabular-nums">{transferCount}</dd></div>
            </dl>
            {showsReady && (
              <Button variant="secondary" className="mt-4 w-full" onClick={handleDownloadReport} loading={isDownloading}>
                <Download className="h-4 w-4" /> Download Report
              </Button>
            )}
            {mode === 'manual' && !manualFullyAssigned && (
              <p className="mt-3 text-xs text-amber-600">Assign every recipient a payer to confirm.</p>
            )}
          </section>
        </div>

        {/* Desktop side rail — stays in view while you work down the page */}
        <aside className="hidden space-y-3 lg:sticky lg:top-6 lg:block">
          <div className="rounded-2xl bg-hero p-4 text-hero-fg">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-sidebar-accent">Summary</p>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-hero-muted">Total from {selectedShows.length} show{selectedShows.length !== 1 ? 's' : ''}</dt><dd className="font-bold tabular-nums">{fmt(totalNet)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-hero-muted">{moneySettings.fundName} ({bandPct}%)</dt><dd className="font-bold tabular-nums">−{fmt(totalBandFund)}</dd></div>
              <div className="h-px bg-hero-line" />
              <div className="flex justify-between gap-3"><dt className="text-hero-muted">Shared by artists</dt><dd className="font-bold tabular-nums">{fmt(artistsTotal)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-hero-muted">Transfers</dt><dd className="font-bold tabular-nums">{transferCount}</dd></div>
            </dl>
          </div>
          <ReasonButton className="w-full" size="lg" onClick={handleSplit} loading={isPending} blocked={confirmBlocked}>
            Confirm split
          </ReasonButton>
          {showsReady && (
            <Button variant="secondary" className="w-full" onClick={handleDownloadReport} loading={isDownloading}>
              <Download className="h-4 w-4" /> Download report
            </Button>
          )}
          <p className="text-center text-xs text-gray-400">
            {mode === 'manual' && !manualFullyAssigned
              ? 'Assign every recipient a payer to confirm.'
              : 'Creates the payments you can mark paid later.'}
          </p>
        </aside>
      </div>

      {/* Phone confirm bar — sits just above the bottom tab bar */}
      <div className="fixed inset-x-0 bottom-[4.5rem] z-30 flex items-center gap-3 border-t border-brand-200 bg-white px-4 py-2.5 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-gray-500">Total {fmt(totalNet)}</p>
          <p className="truncate text-xs text-gray-500">{transferCount} transfer{transferCount !== 1 ? 's' : ''} · fund +{fmt(totalBandFund)}</p>
        </div>
        <ReasonButton onClick={handleSplit} loading={isPending} blocked={confirmBlocked}>
          Confirm split
        </ReasonButton>
      </div>
    </div>
  )
}
