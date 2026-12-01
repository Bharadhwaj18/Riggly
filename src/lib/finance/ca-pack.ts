/**
 * The year-end pack for a CA: everything about one financial year (April to March) worked out from what the
 * app records. Pure functions, so the screen, the Excel file, the PDFs and the tests all read the same numbers.
 */
import { computeTds } from './tds'
import { isPayout, isTransfer } from './totals'
import { REIMBURSEMENT_KEY } from './settings'
import type { SplitRunPayment, SplitRunReport, SplitRunShow } from '@/types/split-run'

export interface PackEntry {
  id: string
  date: string
  amount: number
  category: string | null
  description: string
  member_id: string | null
  show_id: string | null
  account_id: string | null
  created_at: string
}

export interface PackShow {
  id: string
  title: string
  show_date: string | null
  venue: string | null
  poc_name: string | null
  fee: number | null
  fee_received: boolean
  payment_reference: string | null
  tds_applicable: boolean
  tds_percentage: number | null
  tds_amount: number | null
  tds_filed: boolean
  tds_certificate_received: boolean
  split_at: string | null
}

export interface PackRun {
  id: string
  created_at: string
  reconstructed: boolean | null
  shows: SplitRunShow[]
  payments: SplitRunPayment[]
  report: SplitRunReport | null
}

export interface PackPending {
  from_member: string | null
  from_account: string | null
  to_member: string
  amount: number
  description: string
  created_at: string
}

export interface PackInput {
  entries: PackEntry[]
  shows: PackShow[]
  runs: PackRun[]
  /** Split payments not yet marked paid. */
  pending: PackPending[]
  memberNames: Record<string, string>
  accountNames: Record<string, string>
  categoryLabel: (key: string | null) => string
  /** Today, YYYY-MM-DD. */
  today: string
}

const round2 = (n: number) => Math.round(n * 100) / 100

// ---- Financial year -------------------------------------------------------

/** The year an April-to-March financial year starts in: 2026 for any date from 1 Apr 2026 to 31 Mar 2027. */
export function fyStartYear(date: string) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7))
  return m >= 4 ? y : y - 1
}
export function fyRange(startYear: number): [string, string] {
  return [`${startYear}-04-01`, `${startYear + 1}-03-31`]
}
export function fyLabel(startYear: number) {
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`
}
/** Every financial year that has something in it, newest first, always including the current one. */
export function availableYears(input: Pick<PackInput, 'entries' | 'runs' | 'today'>) {
  const years = new Set<number>([fyStartYear(input.today)])
  for (const e of input.entries) years.add(fyStartYear(e.date))
  for (const r of input.runs) years.add(fyStartYear(istDate(r.created_at)))
  return [...years].sort((a, b) => b - a)
}

/** A timestamp's date in India. */
export function istDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

// ---- Pieces --------------------------------------------------------------

export type EntryKind = 'Income' | 'Expense' | 'Split payout' | 'Moved money'
export function entryKind(e: Pick<PackEntry, 'amount' | 'category'>): EntryKind {
  if (isTransfer(e)) return 'Moved money'
  if (isPayout(e)) return 'Split payout'
  return e.amount >= 0 ? 'Income' : 'Expense'
}

/** TDS on a show: the amount written on the show, or worked out from the rate and what was received. */
export function showTds(show: PackShow, received: number) {
  if (!show.tds_applicable) return 0
  if (show.tds_amount !== null && show.tds_amount !== undefined) return round2(show.tds_amount)
  return round2(computeTds(received, show.tds_percentage ?? 0).tdsAmount)
}

export interface EarningLine {
  member: string
  splitDate: string
  shows: string
  /** Their share of the show's money: income for them. */
  share: number
  /** Money they spent for the band and got back: not income. */
  reimbursed: number
  note?: string
}

export interface ShowLine {
  date: string
  title: string
  venue: string
  contact: string
  bookedFee: number | null
  received: number
  tdsPercent: number | null
  tds: number
  gross: number
  certificateReceived: string
  tdsFiled: string
  expenses: number
  net: number
  bandFund: number | null
  splitDate: string
  paymentRef: string
}

export interface FundLogLine {
  splitDate: string
  shows: string
  holder: string
  before: number
  after: number
  change: number
  source: 'Recorded at the split' | 'Worked out from entries'
}

export interface HolderBalance { holder: string; opening: number; closing: number; change: number }

export interface CaPack {
  year: number
  label: string
  from: string
  to: string
  summary: {
    showIncomeReceived: number
    tds: number
    grossShowIncome: number
    otherIncome: { label: string; amount: number }[]
    totalIncomeReceived: number
    expenses: { label: string; amount: number }[]
    totalExpenses: number
    net: number
    splits: number
    sharesToMembers: number
    reimbursedToMembers: number
    bandFundAdded: number
    showsPlayed: number
  }
  earnings: EarningLine[]
  earningsByMember: { member: string; share: number; reimbursed: number; splits: number }[]
  shows: ShowLine[]
  expenses: PackEntry[]
  ledger: PackEntry[]
  fundLog: FundLogLine[]
  /** The whole Band Fund (every holder added up) after each split, for the line chart. */
  fundTotals: { splitDate: string; shows: string; total: number }[]
  /** April to March, one per month: money received and spent. */
  monthly: { month: string; income: number; expenses: number }[]
  balances: HolderBalance[]
  open: {
    feesNotReceived: { date: string; title: string; fee: number | null }[]
    unpaidSplitPayments: { date: string; from: string; to: string; amount: number; description: string }[]
    tdsCertificates: { date: string; title: string; tds: number }[]
    tdsNotFiled: { date: string; title: string; tds: number }[]
  }
}

function sumBy<T>(items: T[], keyOf: (t: T) => string, amountOf: (t: T) => number) {
  const m = new Map<string, number>()
  for (const t of items) m.set(keyOf(t), round2((m.get(keyOf(t)) ?? 0) + amountOf(t)))
  return [...m.entries()].map(([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount)
}

/** What each member and band account held, counting entries that pass `include`. Reimbursements are left out of a member's, as on the Finance page. */
function holdings(input: PackInput, include: (e: PackEntry) => boolean) {
  const out = new Map<string, number>()
  for (const e of input.entries) {
    if (!include(e)) continue
    if (e.account_id) {
      const k = `acct:${e.account_id}`
      out.set(k, round2((out.get(k) ?? 0) + e.amount))
    } else if (e.member_id && e.category !== REIMBURSEMENT_KEY) {
      out.set(e.member_id, round2((out.get(e.member_id) ?? 0) + e.amount))
    }
  }
  return out
}

function holderName(input: PackInput, key: string) {
  return key.startsWith('acct:') ? (input.accountNames[key.slice(5)] ?? 'Band account') : (input.memberNames[key] ?? 'Former member')
}

// ---- The pack ------------------------------------------------------------

export function buildCaPack(input: PackInput, year: number): CaPack {
  const [from, to] = fyRange(year)
  const inYear = (d: string | null | undefined) => !!d && d >= from && d <= to
  const entries = input.entries.filter(e => inYear(e.date)).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
  const runs = input.runs.filter(r => inYear(istDate(r.created_at))).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const real = entries.filter(e => !isPayout(e) && !isTransfer(e))
  const income = real.filter(e => e.amount >= 0)
  const expenses = real.filter(e => e.amount < 0)

  // Which split each show was shared out in, and the fund's part of it.
  const runOfShow = new Map<string, PackRun>()
  for (const r of input.runs) for (const s of r.shows) {
    const prev = runOfShow.get(s.id)
    if (!prev || prev.created_at < r.created_at) runOfShow.set(s.id, r)
  }

  // Shows played this year with any money on them.
  const byShow = new Map<string, PackEntry[]>()
  for (const e of input.entries) if (e.show_id && !isPayout(e) && !isTransfer(e)) byShow.set(e.show_id, [...(byShow.get(e.show_id) ?? []), e])
  const showLines: ShowLine[] = input.shows
    .filter(s => inYear(s.show_date) && (byShow.has(s.id) || s.fee !== null))
    .sort((a, b) => (a.show_date ?? '').localeCompare(b.show_date ?? ''))
    .map(s => {
      const list = byShow.get(s.id) ?? []
      const received = round2(list.filter(e => e.amount > 0).reduce((t, e) => t + e.amount, 0))
      const spent = round2(-list.filter(e => e.amount < 0).reduce((t, e) => t + e.amount, 0))
      const tds = showTds(s, received)
      const run = runOfShow.get(s.id)
      const runShow = run?.report?.shows.find(x => x.showTitle === s.title)
      return {
        date: s.show_date ?? '',
        title: s.title,
        venue: s.venue ?? '',
        contact: s.poc_name ?? '',
        bookedFee: s.fee,
        received,
        tdsPercent: s.tds_applicable ? s.tds_percentage : null,
        tds,
        gross: round2(received + tds),
        certificateReceived: s.tds_applicable ? (s.tds_certificate_received ? 'Yes' : 'No') : '',
        tdsFiled: s.tds_applicable ? (s.tds_filed ? 'Yes' : 'No') : '',
        expenses: spent,
        net: round2(received - spent),
        bandFund: runShow ? round2(runShow.bandFundAmount) : null,
        splitDate: run ? istDate(run.created_at) : s.split_at ? istDate(s.split_at) : '',
        paymentRef: s.payment_reference ?? '',
      }
    })

  // What each person got from the splits made this year.
  const earnings: EarningLine[] = []
  for (const r of runs) {
    const date = istDate(r.created_at)
    if (r.report) {
      for (const s of r.report.shows) for (const c of s.cuts) {
        if (c.cut === 0 && c.reimbursement === 0) continue
        earnings.push({ member: c.name, splitDate: date, shows: s.showTitle, share: round2(c.cut), reimbursed: round2(c.reimbursement) })
      }
      for (const row of r.report.rows) {
        if (row.balanceTopUp > 0) earnings.push({ member: row.name, splitDate: date, shows: r.report.showTitles.join(', '), share: 0, reimbursed: round2(row.balanceTopUp), note: 'Paid back for money spent for the band' })
      }
    } else {
      // Older splits kept only who paid whom.
      for (const p of r.payments) {
        earnings.push({ member: p.toName, splitDate: date, shows: r.shows.map(s => s.title).join(', '), share: round2(p.amount), reimbursed: 0, note: 'From old records: amount paid, not the worked-out share' })
      }
    }
  }
  const byMember = new Map<string, { share: number; reimbursed: number; runs: Set<string> }>()
  for (const l of earnings) {
    const m = byMember.get(l.member) ?? { share: 0, reimbursed: 0, runs: new Set<string>() }
    m.share = round2(m.share + l.share); m.reimbursed = round2(m.reimbursed + l.reimbursed); m.runs.add(`${l.splitDate}|${l.shows}`)
    byMember.set(l.member, m)
  }
  const earningsByMember = [...byMember.entries()].map(([member, m]) => ({ member, share: m.share, reimbursed: m.reimbursed, splits: m.runs.size })).sort((a, b) => b.share - a.share)

  // Band Fund: each holder before and after every split, and the year's opening and closing.
  const fundLog: FundLogLine[] = []
  for (const r of runs) {
    const date = istDate(r.created_at)
    const shows = r.shows.map(s => s.title).join(', ')
    const recordedBefore = r.report?.meta?.balancesBefore
    const recordedAfter = r.report?.allBalances
    let before: Map<string, number>, after: Map<string, number>, source: FundLogLine['source']
    if (recordedBefore && recordedAfter) {
      before = new Map(recordedBefore.map(b => [b.name, b.balance]))
      after = new Map(recordedAfter.map(b => [b.name, b.balance]))
      source = 'Recorded at the split'
    } else {
      const t = new Date(r.created_at).getTime()
      const named = (m: Map<string, number>) => new Map([...m.entries()].map(([k, v]) => [holderName(input, k), v]))
      before = named(holdings(input, e => new Date(e.created_at).getTime() < t - 1000))
      after = recordedAfter ? new Map(recordedAfter.map(b => [b.name, b.balance])) : named(holdings(input, e => new Date(e.created_at).getTime() <= t + 120000))
      source = 'Worked out from entries'
    }
    for (const holder of new Set([...before.keys(), ...after.keys()])) {
      const b = round2(before.get(holder) ?? 0), a = round2(after.get(holder) ?? 0)
      if (b === 0 && a === 0) continue
      fundLog.push({ splitDate: date, shows, holder, before: b, after: a, change: round2(a - b), source })
    }
  }
  const opening = holdings(input, e => e.date < from)
  const closing = holdings(input, e => e.date <= to)
  const balances: HolderBalance[] = [...new Set([...opening.keys(), ...closing.keys()])]
    .map(k => ({ holder: holderName(input, k), opening: opening.get(k) ?? 0, closing: closing.get(k) ?? 0, change: round2((closing.get(k) ?? 0) - (opening.get(k) ?? 0)) }))
    .filter(b => b.opening !== 0 || b.closing !== 0)
    .sort((a, b) => b.closing - a.closing)

  const showIncomeReceived = round2(income.filter(e => e.category === 'show_fee').reduce((t, e) => t + e.amount, 0))
  const tds = round2(showLines.reduce((t, s) => t + s.tds, 0))
  const totalIncomeReceived = round2(income.reduce((t, e) => t + e.amount, 0))
  const totalExpenses = round2(-expenses.reduce((t, e) => t + e.amount, 0))
  const nameOf = (id: string | null) => (id ? input.memberNames[id] ?? 'Former member' : '')

  return {
    year, label: fyLabel(year), from, to,
    summary: {
      showIncomeReceived,
      tds,
      grossShowIncome: round2(showIncomeReceived + tds),
      otherIncome: sumBy(income.filter(e => e.category !== 'show_fee'), e => input.categoryLabel(e.category), e => e.amount),
      totalIncomeReceived,
      expenses: sumBy(expenses, e => input.categoryLabel(e.category), e => -e.amount),
      totalExpenses,
      net: round2(totalIncomeReceived - totalExpenses),
      splits: runs.length,
      sharesToMembers: round2(earnings.reduce((t, l) => t + l.share, 0)),
      reimbursedToMembers: round2(earnings.reduce((t, l) => t + l.reimbursed, 0)),
      bandFundAdded: round2(runs.reduce((t, r) => t + (r.report?.totalBandFund ?? 0), 0)),
      showsPlayed: showLines.length,
    },
    earnings,
    earningsByMember,
    shows: showLines,
    expenses,
    ledger: entries,
    fundLog,
    fundTotals: runs.map(r => {
      const date = istDate(r.created_at)
      const shows = r.shows.map(s => s.title).join(', ')
      const total = fundLog.filter(l => l.splitDate === date && l.shows === shows).reduce((t, l) => t + l.after, 0)
      return { splitDate: date, shows, total: round2(total) }
    }),
    monthly: Array.from({ length: 12 }, (_, i) => {
      const y = i < 9 ? year : year + 1, m = ((i + 3) % 12) + 1
      const month = `${y}-${String(m).padStart(2, '0')}`
      const inMonth = real.filter(e => e.date.startsWith(month))
      return {
        month,
        income: round2(inMonth.filter(e => e.amount >= 0).reduce((t, e) => t + e.amount, 0)),
        expenses: round2(-inMonth.filter(e => e.amount < 0).reduce((t, e) => t + e.amount, 0)),
      }
    }),
    balances,
    open: {
      feesNotReceived: input.shows
        .filter(s => !s.fee_received && s.fee !== null && s.fee > 0 && !!s.show_date && s.show_date <= input.today && !byShow.get(s.id)?.some(e => e.amount > 0))
        .map(s => ({ date: s.show_date ?? '', title: s.title, fee: s.fee })),
      unpaidSplitPayments: input.pending.map(p => ({
        date: istDate(p.created_at),
        from: p.from_account ? (input.accountNames[p.from_account] ?? 'Band account') : nameOf(p.from_member),
        to: nameOf(p.to_member), amount: round2(p.amount), description: p.description,
      })),
      tdsCertificates: showLines.filter(s => s.certificateReceived === 'No').map(s => ({ date: s.date, title: s.title, tds: s.tds })),
      tdsNotFiled: showLines.filter(s => s.tdsFiled === 'No').map(s => ({ date: s.date, title: s.title, tds: s.tds })),
    },
  }
}

/** One person's part of the pack, for the statement they can hand their own CA. */
export function memberStatement(pack: CaPack, member: string) {
  const lines = pack.earnings.filter(l => l.member === member)
  return {
    member,
    lines,
    share: round2(lines.reduce((t, l) => t + l.share, 0)),
    reimbursed: round2(lines.reduce((t, l) => t + l.reimbursed, 0)),
    fund: pack.balances.find(b => b.holder === member) ?? null,
    unpaid: pack.open.unpaidSplitPayments.filter(p => p.to === member),
  }
}
