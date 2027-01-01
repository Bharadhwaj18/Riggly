/**
 * Reports: everything about any stretch of time (a month, a quarter, a financial year, all time, your own dates) or
 * about a few chosen shows, worked out from what the app records. Pure functions, so the screen, the Excel/PDF/CSV
 * downloads and the tests all read the same numbers.
 */
import { computeTds } from './tds'
import { balancesAfter } from './statement'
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
  tags: string[]
  project_id: string | null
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
  id: string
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

const round2 = (n: number) => Math.round(n * 100) / 100 + 0 // + 0 turns -0 into 0

// ---- Dates --------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0')
const utc = (d: string) => new Date(`${d}T00:00:00Z`)
const isoOf = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => isoOf(new Date(utc(d).getTime() + n * 86400000))
export const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86400000)
const monthEnd = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`
const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1
const monthFromIndex = (i: number) => ({ y: Math.floor(i / 12), m: (i % 12) + 1 })

/** A timestamp's date in India. */
export function istDate(ts: string) {
  return new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}
export const fmtDate = (d: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(d))
export const monthLong = (key: string) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(utc(`${key}-01`))
const monthShort = (key: string) => new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(utc(`${key}-01`))
const dayShort = (d: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utc(d))

// ---- Financial year (April to March) -------------------------------------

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

// ---- Periods ---------------------------------------------------------------

export type PeriodKey = 'this-month' | 'last-month' | 'this-quarter' | 'this-fy' | 'last-fy' | 'this-year' | 'all' | 'custom' | 'shows'

export const PERIOD_PRESETS: { key: PeriodKey; label: string }[] = [
  { key: 'this-month', label: 'This month' },
  { key: 'last-month', label: 'Last month' },
  { key: 'this-quarter', label: 'This quarter' },
  { key: 'this-fy', label: 'This financial year' },
  { key: 'last-fy', label: 'Last financial year' },
  { key: 'this-year', label: 'This calendar year' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Pick dates' },
  { key: 'shows', label: 'Pick shows' },
]

export const ALL_FROM = '0000-01-01'
export const ALL_TO = '9999-12-31'

export interface ReportRange {
  from: string
  to: string
  /** e.g. "December 2026", "FY 2026-27", "3 shows". */
  label: string
  /** When set, only these shows (and what's recorded against them), whatever the dates. */
  showIds?: string[]
}

export function resolvePeriod(key: PeriodKey, today: string, custom: { from: string; to: string } = { from: '', to: '' }, showIds: string[] = []): ReportRange {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7))
  const month = (yy: number, mm: number): ReportRange => ({ from: `${yy}-${pad(mm)}-01`, to: monthEnd(yy, mm), label: monthLong(`${yy}-${pad(mm)}`) })
  switch (key) {
    case 'this-month': return month(y, m)
    case 'last-month': return m === 1 ? month(y - 1, 12) : month(y, m - 1)
    case 'this-quarter': {
      const q = Math.floor((m - 1) / 3) * 3 + 1
      return { from: `${y}-${pad(q)}-01`, to: monthEnd(y, q + 2), label: `${monthShort(`${y}-${pad(q)}`)} to ${monthShort(`${y}-${pad(q + 2)}`)} ${y}` }
    }
    case 'this-fy': { const s = fyStartYear(today); const [from, to] = fyRange(s); return { from, to, label: fyLabel(s) } }
    case 'last-fy': { const s = fyStartYear(today) - 1; const [from, to] = fyRange(s); return { from, to, label: fyLabel(s) } }
    case 'this-year': return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) }
    case 'all': return { from: ALL_FROM, to: ALL_TO, label: 'All time' }
    case 'custom': {
      const from = custom.from || ALL_FROM, to = custom.to || ALL_TO
      return { from, to, label: `${custom.from ? fmtDate(custom.from) : 'the start'} to ${custom.to ? fmtDate(custom.to) : 'today'}` }
    }
    case 'shows': return { from: ALL_FROM, to: ALL_TO, label: `${showIds.length} show${showIds.length === 1 ? '' : 's'}`, showIds }
  }
}

/** The stretch just before, for "up 12% on last month". Null where there's nothing to compare with. */
export function previousRange(range: ReportRange, key: PeriodKey): { range: ReportRange; word: string } | null {
  if (key === 'all' || key === 'shows' || range.from === ALL_FROM || range.to === ALL_TO) return null
  const n = monthIndex(range.to) - monthIndex(range.from) + 1
  const aligned = range.from.endsWith('-01') && range.to === monthEnd(Number(range.to.slice(0, 4)), Number(range.to.slice(5, 7)))
  const word = key === 'this-month' ? 'last month' : key === 'this-quarter' ? 'last quarter' : key === 'this-fy' ? 'last financial year' : key === 'this-year' ? 'last year'
    : key === 'last-month' ? 'the month before' : key === 'last-fy' ? 'the year before' : 'the period before'
  if (aligned) {
    const { y, m } = monthFromIndex(monthIndex(range.from) - n)
    return { range: { from: `${y}-${pad(m)}-01`, to: addDays(range.from, -1), label: word }, word }
  }
  const len = daysBetween(range.from, range.to) + 1
  const to = addDays(range.from, -1)
  return { range: { from: addDays(to, -(len - 1)), to, label: word }, word }
}

/** "1 April 2026 to 31 March 2027", or "All time". */
export function rangeText(r: Pick<ReportRange, 'from' | 'to' | 'showIds'>) {
  if (r.showIds) return 'Selected shows, whatever their dates'
  if (r.from === ALL_FROM && r.to === ALL_TO) return 'All time'
  return `${r.from === ALL_FROM ? 'the start' : fmtDate(r.from)} to ${r.to === ALL_TO ? 'today' : fmtDate(r.to)}`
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

export interface Filters { memberId?: string; category?: string }

/** Entries left after the person, category and show filters (not the dates). */
export function pickEntries<T extends Pick<PackEntry, 'member_id' | 'category' | 'show_id'>>(entries: T[], f: Filters & { showIds?: string[] }): T[] {
  const set = f.showIds?.length ? new Set(f.showIds) : null
  return entries.filter(e => (!f.memberId || e.member_id === f.memberId) && (!f.category || e.category === f.category) && (!set || (!!e.show_id && set.has(e.show_id))))
}

export interface EarningLine {
  member: string
  splitDate: string
  shows: string
  showId: string | null
  /** Their share of the show's money: income for them. */
  share: number
  /** Money they spent for the band and got back: not income. */
  reimbursed: number
  note?: string
}

export interface ShowLine {
  id: string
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
  entries: number
}

export interface ShowShare { showId: string; show: string; date: string; person: string; share: number; reimbursed: number }

export interface SplitLine {
  id: string
  date: string
  shows: string
  totalNet: number
  bandFund: number
  transfers: number
  paid: number
  pending: number
  rebuilt: boolean
}

export interface SplitPaymentLine {
  splitDate: string
  shows: string
  from: string
  to: string
  amount: number
  status: 'Paid' | 'Pending' | 'Kept (own share)'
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

export interface SeriesPoint { key: string; label: string; long: string; income: number; expenses: number }

export interface TdsLine { id: string; date: string; title: string; received: number; percent: number | null; tds: number; gross: number; certificate: boolean; filed: boolean }

export interface Report {
  label: string
  from: string
  to: string
  range: ReportRange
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
  series: { granularity: 'week' | 'month'; points: SeriesPoint[] }
  earnings: EarningLine[]
  earningsByMember: { member: string; share: number; reimbursed: number; splits: number }[]
  shows: ShowLine[]
  showShares: ShowShare[]
  expenses: PackEntry[]
  ledger: PackEntry[]
  /** What the holder and the whole fund had after each entry, by entry id. */
  ledgerBalances: ReturnType<typeof balancesAfter>
  splits: SplitLine[]
  splitPayments: SplitPaymentLine[]
  fundLog: FundLogLine[]
  /** The whole Band Fund (every holder added up) after each split, for the line chart. */
  fundTotals: { splitDate: string; shows: string; total: number }[]
  balances: HolderBalance[]
  /** Everything not settled yet, as of today and whatever period is picked. */
  open: {
    feesNotReceived: { date: string; title: string; fee: number | null }[]
    unpaidSplitPayments: { date: string; from: string; to: string; amount: number; description: string }[]
    tdsCertificates: { date: string; title: string; tds: number }[]
    tdsNotFiled: { date: string; title: string; tds: number }[]
    negativeBalances: { holder: string; balance: number }[]
  }
  tds: TdsLine[]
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

const mondayOf = (d: string) => addDays(d, -((utc(d).getUTCDay() + 6) % 7))

function totalsOf(list: PackEntry[]) {
  return {
    income: round2(list.filter(e => e.amount >= 0).reduce((t, e) => t + e.amount, 0)),
    expenses: round2(-list.filter(e => e.amount < 0).reduce((t, e) => t + e.amount, 0)),
  }
}

/** Money in and out in weeks (for a month or less) or months (for anything longer). */
function seriesFor(real: PackEntry[], range: ReportRange): Report['series'] {
  const open = !!range.showIds || range.from === ALL_FROM
  const dates = real.map(e => e.date).sort()
  if (open && dates.length === 0) return { granularity: 'month', points: [] }
  const from = open ? dates[0] : range.from
  const to = open ? dates[dates.length - 1] : range.to
  if (daysBetween(from, to) <= 45) {
    const points: SeriesPoint[] = []
    for (let d = mondayOf(from); d <= to; d = addDays(d, 7)) {
      const inWeek = real.filter(e => e.date >= d && e.date < addDays(d, 7))
      points.push({ key: d, label: dayShort(d), long: `Week of ${dayShort(d)}`, ...totalsOf(inWeek) })
    }
    return { granularity: 'week', points }
  }
  const points: SeriesPoint[] = []
  const first = monthIndex(from), last = monthIndex(to)
  for (let i = first; i <= last; i++) {
    const { y, m } = monthFromIndex(i)
    const key = `${y}-${pad(m)}`
    points.push({ key, label: last - first >= 12 ? `${monthShort(key)} ${String(y).slice(2)}` : monthShort(key), long: monthLong(key), ...totalsOf(real.filter(e => e.date.startsWith(key))) })
  }
  return { granularity: 'month', points }
}

// ---- The report -----------------------------------------------------------

export interface ReportOptions {
  /** A member who isn't an admin or treasurer sees only their own shares and Band Fund. */
  onlyMember?: { id: string; name: string }
}

export function buildReport(input: PackInput, range: ReportRange, filters: Filters = {}, options: ReportOptions = {}): Report {
  const showSet = range.showIds?.length ? new Set(range.showIds) : null
  const inRange = (d: string | null | undefined) => !!d && d >= range.from && d <= range.to
  const personName = options.onlyMember?.name ?? (filters.memberId ? input.memberNames[filters.memberId] ?? 'Former member' : undefined)
  const personOk = (name: string) => !personName || name === personName
  const sort = (a: PackEntry, b: PackEntry) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at)

  const entries = pickEntries(input.entries, { ...filters, showIds: range.showIds }).filter(e => showSet || inRange(e.date)).sort(sort)
  const real = entries.filter(e => !isPayout(e) && !isTransfer(e))
  const income = real.filter(e => e.amount >= 0)
  const expenses = real.filter(e => e.amount < 0)
  const runs = input.runs
    .filter(r => (showSet ? r.shows.some(s => showSet.has(s.id)) : inRange(istDate(r.created_at))))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  const idOfTitle = (r: PackRun, title: string) => r.shows.find(s => s.title === title)?.id ?? null
  const showOk = (id: string | null) => !showSet || (!!id && showSet.has(id))

  // Which split each show was shared out in, and the fund's part of it.
  const runOfShow = new Map<string, PackRun>()
  for (const r of input.runs) for (const s of r.shows) {
    const prev = runOfShow.get(s.id)
    if (!prev || prev.created_at < r.created_at) runOfShow.set(s.id, r)
  }

  // Every show's own money, whatever the dates on the entries.
  const byShow = new Map<string, PackEntry[]>()
  for (const e of input.entries) if (e.show_id && !isPayout(e) && !isTransfer(e)) byShow.set(e.show_id, [...(byShow.get(e.show_id) ?? []), e])
  const receivedOf = (id: string) => round2((byShow.get(id) ?? []).filter(e => e.amount > 0).reduce((t, e) => t + e.amount, 0))

  // What each person got from the splits in scope.
  const earnings: EarningLine[] = []
  for (const r of runs) {
    const date = istDate(r.created_at)
    if (r.report) {
      for (const s of r.report.shows) for (const c of s.cuts) {
        const showId = idOfTitle(r, s.showTitle)
        if ((c.cut === 0 && c.reimbursement === 0) || !personOk(c.name) || !showOk(showId)) continue
        earnings.push({ member: c.name, splitDate: date, shows: s.showTitle, showId, share: round2(c.cut), reimbursed: round2(c.reimbursement) })
      }
      for (const row of r.report.rows) {
        if (row.balanceTopUp > 0 && personOk(row.name) && !showSet) {
          earnings.push({ member: row.name, splitDate: date, shows: r.report.showTitles.join(', '), showId: null, share: 0, reimbursed: round2(row.balanceTopUp), note: 'Paid back for money spent for the band' })
        }
      }
    } else {
      // Older splits kept only who paid whom.
      for (const p of r.payments) {
        if (!personOk(p.toName)) continue
        earnings.push({ member: p.toName, splitDate: date, shows: r.shows.map(s => s.title).join(', '), showId: r.shows[0]?.id ?? null, share: round2(p.amount), reimbursed: 0, note: 'From old records: amount paid, not the worked-out share' })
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

  // Shows in scope, one line each.
  const sharesOf = (s: PackShow) => {
    const rs = runOfShow.get(s.id)?.report?.shows.find(x => x.showTitle === s.title)
    return (rs?.cuts ?? []).filter(c => c.cut !== 0 || c.reimbursement !== 0)
  }
  const showLines: ShowLine[] = input.shows
    .filter(s => (showSet ? showSet.has(s.id) : inRange(s.show_date)) && (byShow.has(s.id) || s.fee !== null))
    .filter(s => !filters.memberId || (byShow.get(s.id) ?? []).some(e => e.member_id === filters.memberId) || sharesOf(s).some(c => c.name === personName))
    .sort((a, b) => (a.show_date ?? '').localeCompare(b.show_date ?? ''))
    .map(s => {
      const list = byShow.get(s.id) ?? []
      const received = receivedOf(s.id)
      const tds = showTds(s, received)
      const run = runOfShow.get(s.id)
      const runShow = run?.report?.shows.find(x => x.showTitle === s.title)
      const spent = round2(-list.filter(e => e.amount < 0).reduce((t, e) => t + e.amount, 0))
      return {
        id: s.id,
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
        entries: list.length,
      }
    })
  const showShares: ShowShare[] = []
  for (const line of showLines) {
    const s = input.shows.find(x => x.id === line.id)!
    for (const c of sharesOf(s)) if (personOk(c.name)) showShares.push({ showId: s.id, show: s.title, date: line.date, person: c.name, share: round2(c.cut), reimbursed: round2(c.reimbursement) })
  }

  // The splits themselves, and who has been paid.
  const unpaidIds = new Set(input.pending.map(p => p.id))
  const splits: SplitLine[] = []
  const splitPayments: SplitPaymentLine[] = []
  let bandFundAdded = 0
  for (const r of runs) {
    const date = istDate(r.created_at)
    const titles = r.shows.map(s => s.title).join(', ')
    const payments = r.payments.filter(p => personOk(p.fromName) || personOk(p.toName))
    const involved = payments.length > 0 || earnings.some(l => l.splitDate === date && (l.shows === titles || r.shows.some(s => s.title === l.shows)))
    const fund = round2((r.report?.shows ?? []).filter(s => showOk(idOfTitle(r, s.showTitle))).reduce((t, s) => t + s.bandFundAmount, 0))
    bandFundAdded = round2(bandFundAdded + fund)
    if (personName && !involved) continue
    const transfers = r.payments.filter(p => p.kind === 'transfer')
    const pendingCount = transfers.filter(p => p.pendingId && unpaidIds.has(p.pendingId)).length
    splits.push({
      id: r.id, date, shows: titles, totalNet: round2(r.shows.filter(s => showOk(s.id)).reduce((t, s) => t + s.net, 0)), bandFund: fund,
      transfers: transfers.length, paid: transfers.length - pendingCount, pending: pendingCount, rebuilt: !!r.reconstructed,
    })
    for (const p of payments) {
      splitPayments.push({
        splitDate: date, shows: titles, from: p.fromName, to: p.toName, amount: round2(p.amount),
        status: p.kind === 'self' ? 'Kept (own share)' : p.pendingId && unpaidIds.has(p.pendingId) ? 'Pending' : 'Paid',
      })
    }
  }

  // Band Fund: each holder before and after every split, and the period's opening and closing.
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
      if (!personOk(holder)) continue
      const b = round2(before.get(holder) ?? 0), a = round2(after.get(holder) ?? 0)
      if (b === 0 && a === 0) continue
      fundLog.push({ splitDate: date, shows, holder, before: b, after: a, change: round2(a - b), source })
    }
  }
  const opening = holdings(input, e => e.date < range.from)
  const closing = holdings(input, e => e.date <= range.to)
  const balances: HolderBalance[] = [...new Set([...opening.keys(), ...closing.keys()])]
    .map(k => ({ holder: holderName(input, k), opening: opening.get(k) ?? 0, closing: closing.get(k) ?? 0, change: round2((closing.get(k) ?? 0) - (opening.get(k) ?? 0)) }))
    .filter(b => (b.opening !== 0 || b.closing !== 0) && personOk(b.holder))
    .sort((a, b) => b.closing - a.closing)
  const nowHeld = holdings(input, () => true)

  // Still open, as of today.
  const nameOf = (id: string | null) => (id ? input.memberNames[id] ?? 'Former member' : '')
  const tdsAll: TdsLine[] = input.shows.filter(s => s.tds_applicable).sort((a, b) => (a.show_date ?? '').localeCompare(b.show_date ?? '')).map(s => {
    const received = receivedOf(s.id), tdsAmount = showTds(s, received)
    return { id: s.id, date: s.show_date ?? '', title: s.title, received, percent: s.tds_percentage, tds: tdsAmount, gross: round2(received + tdsAmount), certificate: s.tds_certificate_received, filed: s.tds_filed }
  })
  const unpaidSplitPayments = input.pending.map(p => ({
    date: istDate(p.created_at),
    from: p.from_account ? (input.accountNames[p.from_account] ?? 'Band account') : nameOf(p.from_member),
    to: nameOf(p.to_member), amount: round2(p.amount), description: p.description,
  })).filter(p => !personName || p.from === personName || p.to === personName)

  const showIncomeReceived = round2(income.filter(e => e.category === 'show_fee').reduce((t, e) => t + e.amount, 0))
  const tdsInPeriod = round2(showLines.reduce((t, s) => t + s.tds, 0))
  const totalIncomeReceived = round2(income.reduce((t, e) => t + e.amount, 0))
  const totalExpenses = round2(-expenses.reduce((t, e) => t + e.amount, 0))

  return {
    label: range.label, from: range.from, to: range.to, range,
    summary: {
      showIncomeReceived,
      tds: tdsInPeriod,
      grossShowIncome: round2(showIncomeReceived + tdsInPeriod),
      otherIncome: sumBy(income.filter(e => e.category !== 'show_fee'), e => input.categoryLabel(e.category), e => e.amount),
      totalIncomeReceived,
      expenses: sumBy(expenses, e => input.categoryLabel(e.category), e => -e.amount),
      totalExpenses,
      net: round2(totalIncomeReceived - totalExpenses),
      splits: runs.length,
      sharesToMembers: round2(earnings.reduce((t, l) => t + l.share, 0)),
      reimbursedToMembers: round2(earnings.reduce((t, l) => t + l.reimbursed, 0)),
      bandFundAdded,
      showsPlayed: showLines.length,
    },
    series: seriesFor(real, range),
    earnings,
    earningsByMember,
    shows: showLines,
    showShares,
    expenses,
    ledger: entries,
    ledgerBalances: balancesAfter(input.entries),
    splits,
    splitPayments,
    fundLog,
    fundTotals: runs.map(r => {
      const date = istDate(r.created_at)
      const shows = r.shows.map(s => s.title).join(', ')
      return { splitDate: date, shows, total: round2(fundLog.filter(l => l.splitDate === date && l.shows === shows).reduce((t, l) => t + l.after, 0)) }
    }),
    balances,
    open: {
      feesNotReceived: input.shows
        .filter(s => !s.fee_received && s.fee !== null && s.fee > 0 && !!s.show_date && s.show_date <= input.today && !byShow.get(s.id)?.some(e => e.amount > 0))
        .map(s => ({ date: s.show_date ?? '', title: s.title, fee: s.fee })),
      unpaidSplitPayments,
      tdsCertificates: tdsAll.filter(t => !t.certificate && t.date <= input.today).map(t => ({ date: t.date, title: t.title, tds: t.tds })),
      tdsNotFiled: tdsAll.filter(t => !t.filed && t.date <= input.today).map(t => ({ date: t.date, title: t.title, tds: t.tds })),
      negativeBalances: [...nowHeld.entries()].map(([k, v]) => ({ holder: holderName(input, k), balance: v })).filter(b => b.balance < 0 && personOk(b.holder)).sort((a, b) => a.balance - b.balance),
    },
    tds: tdsAll.filter(t => (showSet ? showSet.has(t.id) : inRange(t.date))),
  }
}

/** One person's part of the report, for the statement they can hand their own CA. */
export function memberStatement(report: Report, member: string) {
  const lines = report.earnings.filter(l => l.member === member)
  return {
    member,
    lines,
    share: round2(lines.reduce((t, l) => t + l.share, 0)),
    reimbursed: round2(lines.reduce((t, l) => t + l.reimbursed, 0)),
    fund: report.balances.find(b => b.holder === member) ?? null,
    unpaid: report.open.unpaidSplitPayments.filter(p => p.to === member),
  }
}

/** "Up 12%", "Down 40%", or "New" where the stretch before had nothing. */
export function delta(current: number, previous: number): { dir: 'up' | 'down' | 'same' | 'new'; pct: number } {
  if (previous === 0) return current === 0 ? { dir: 'same', pct: 0 } : { dir: 'new', pct: 0 }
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100)
  return { dir: pct === 0 ? 'same' : pct > 0 ? 'up' : 'down', pct: Math.abs(pct) }
}
