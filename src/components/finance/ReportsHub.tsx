'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Download, FileSpreadsheet, FileText, Minus, UserRound } from 'lucide-react'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { categoryLabel } from '@/lib/finance/settings'
import {
  buildReport, delta, fmtDate, memberStatement, PERIOD_PRESETS, previousRange, rangeText, resolvePeriod,
  type PackEntry, type PackPending, type PackRun, type PackShow, type PeriodKey,
} from '@/lib/finance/report'
import { PRESETS, everythingSheets, reportSheets, type Preset, type ReportNames } from '@/lib/finance/report-sheets'
import { buildXlsx, sheetsCsv, type Sheet } from '@/lib/xlsx'
import { buildMemberStatementPdf, buildSheetsPdf } from '@/lib/pdf/financeReports'
import { APP_SLUG } from '@/lib/brand'
import { Button } from '@/components/ui/Button'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { Chip } from '@/components/ui/Chip'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useToast } from '@/components/ui/Toaster'
import { ReportCharts } from '@/components/finance/ReportCharts'
import { ReportsView } from '@/components/finance/ReportsView'
import { SheetTable } from '@/components/finance/SheetTable'
import { cn } from '@/lib/utils'

interface Props {
  band: string
  today: string
  entries: PackEntry[]
  shows: PackShow[]
  runs: PackRun[]
  pending: PackPending[]
  memberNames: Record<string, string>
  accountNames: Record<string, string>
  showTitles: Record<string, string>
  projectNames: Record<string, string>
  /** The signed-in person: what a member is limited to. */
  myId: string | null
  myName: string | null
}

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * The Reports page: one period picker (a preset, your own dates, or a hand-picked set of shows), optional person and
 * category filters, and ready-made reports for that period. Every report is a table on screen and downloads as Excel,
 * PDF or CSV. Admins and treasurers see and download everything; members see their own shares and Band Fund.
 */
export function ReportsHub({ band, today, entries, shows, runs, pending, memberNames, accountNames, showTitles, projectNames, myId, myName }: Props) {
  const { settings, money, canApprove } = useMoney()
  const toast = useToast()

  const [periodKey, setPeriodKey] = useState<PeriodKey>('this-fy')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [pickedShows, setPickedShows] = useState<string[]>([])
  const [memberId, setMemberId] = useState('')
  const [category, setCategory] = useState('')
  const [preset, setPreset] = useState<Preset>('overview')
  const [statementPick, setStatementPick] = useState('')

  const label = (k: string | null) => categoryLabel(settings, k)
  // "Pick shows" with nothing ticked yet shows nothing, rather than quietly showing everything.
  const range = useMemo(() => {
    const r = resolvePeriod(periodKey, today, custom, pickedShows.length ? pickedShows : periodKey === 'shows' ? ['none-picked'] : [])
    return periodKey === 'shows' && pickedShows.length === 0 ? { ...r, label: 'No shows picked yet' } : r
  }, [periodKey, today, custom, pickedShows])
  const input = useMemo(
    () => ({ entries, shows, runs, pending, memberNames, accountNames, categoryLabel: (k: string | null) => categoryLabel(settings, k), today }),
    [entries, shows, runs, pending, memberNames, accountNames, settings, today],
  )
  const filters = useMemo(() => (canApprove ? { memberId: memberId || undefined, category: category || undefined } : { category: category || undefined }), [canApprove, memberId, category])
  const options = useMemo(() => (canApprove ? {} : { onlyMember: { id: myId ?? '', name: myName ?? '' } }), [canApprove, myId, myName])

  const report = useMemo(() => buildReport(input, range, filters, options), [input, range, filters, options])
  const prev = useMemo(() => previousRange(range, periodKey), [range, periodKey])
  const prevReport = useMemo(() => (prev ? buildReport(input, prev.range, filters, options) : null), [input, prev, filters, options])

  const names: ReportNames = useMemo(() => ({
    band, fundName: settings.fundName, memberNames, accountNames, showTitles, projectNames, categoryLabel: label,
    generated: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [band, settings, memberNames, accountNames, showTitles, projectNames])

  const money$ = { currency: settings.currency, fundName: settings.fundName }
  const info = PRESETS.find(p => p.key === preset)!
  const sheets: Sheet[] = useMemo(() => (preset === 'totals' ? [] : reportSheets(preset, report, names)), [preset, report, names])
  const fileBase = `${APP_SLUG}-${slug(report.label)}-${preset}`
  const periodLine = `${report.label} · ${rangeText(report.range)}`

  const downloadExcel = (all = false) => {
    const bytes = buildXlsx(all ? everythingSheets(report, names) : sheets)
    save(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${all ? `${APP_SLUG}-${slug(report.label)}-everything` : fileBase}.xlsx`)
    toast('Excel file downloaded', 'success')
  }
  const downloadPdf = () => {
    buildSheetsPdf({ title: `${band}: ${info.label}`, period: periodLine, sheets, fileName: `${fileBase}.pdf`, money: money$ })
    toast('PDF downloaded', 'success')
  }
  const downloadCsv = () => {
    save(new Blob([sheetsCsv(sheets)], { type: 'text/csv;charset=utf-8;' }), `${fileBase}.csv`)
    toast('CSV downloaded', 'success')
  }

  const people = report.earningsByMember.map(m => m.member)
  const statementFor = canApprove ? (statementPick && people.includes(statementPick) ? statementPick : people[0] ?? '') : (myName ?? '')
  const noStatement = !statementFor ? 'There’s no one to make a statement for in this period.' : null

  const categories = useMemo(() => {
    const seen = new Set<string>()
    return settings.categories.filter(c => (seen.has(c.key) ? false : (seen.add(c.key), true)))
  }, [settings.categories])
  const showList = useMemo(() => [...shows].sort((a, b) => (b.show_date ?? '').localeCompare(a.show_date ?? '')), [shows])

  const s = report.summary
  const ps = prevReport?.summary
  const tiles: { label: string; value: string; was?: number; now: number; goodWhen?: 'up' | 'down' }[] = [
    { label: 'Money in', value: money(s.totalIncomeReceived), now: s.totalIncomeReceived, was: ps?.totalIncomeReceived, goodWhen: 'up' },
    { label: 'Money out', value: money(s.totalExpenses), now: s.totalExpenses, was: ps?.totalExpenses },
    { label: 'Net', value: `${s.net < 0 ? '−' : ''}${money(Math.abs(s.net))}`, now: s.net, was: ps?.net, goodWhen: 'up' },
    { label: 'Shares to members', value: money(s.sharesToMembers), now: s.sharesToMembers, was: ps?.sharesToMembers },
    { label: `Added to ${settings.fundName}`, value: money(s.bandFundAdded), now: s.bandFundAdded, was: ps?.bandFundAdded },
    { label: 'Shows played', value: String(s.showsPlayed), now: s.showsPlayed, was: ps?.showsPlayed },
  ]

  const nothingYet = report.ledger.length === 0 && report.shows.length === 0 && report.splits.length === 0

  return (
    <div className="space-y-4">
      {/* Period and filters */}
      <section className="space-y-3 rounded-2xl border border-brand-200 bg-white p-4 shadow-sm">
        <div>
          <p className="mb-1.5 text-xs font-extrabold uppercase tracking-[0.12em] text-gray-500">Period</p>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
            {PERIOD_PRESETS.map(p => <Chip key={p.key} active={periodKey === p.key} onClick={() => setPeriodKey(p.key)}>{p.label}</Chip>)}
          </div>
          {periodKey === 'custom' && (
            <div className="mt-2 grid max-w-sm grid-cols-2 gap-2">
              <Input type="date" aria-label="From" value={custom.from} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
              <Input type="date" aria-label="To" value={custom.to} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} />
            </div>
          )}
          {periodKey === 'shows' && (
            <div className="mt-2 rounded-xl border border-brand-100">
              <div className="flex items-center justify-between gap-2 border-b border-brand-100 px-3 py-2">
                <p className="text-xs font-semibold text-gray-600">{pickedShows.length === 0 ? 'Tick the shows to include' : `${pickedShows.length} selected`}</p>
                {pickedShows.length > 0 && <button type="button" onClick={() => setPickedShows([])} className="text-xs font-bold text-brand-600 hover:underline">Clear</button>}
              </div>
              <ul className="max-h-56 divide-y divide-brand-100 overflow-y-auto">
                {showList.map(sh => (
                  <li key={sh.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                      <input type="checkbox" className="h-4 w-4 accent-brand-500" checked={pickedShows.includes(sh.id)}
                        onChange={e => setPickedShows(v => (e.target.checked ? [...v, sh.id] : v.filter(x => x !== sh.id)))} />
                      <span className="min-w-0 flex-1 truncate font-semibold text-gray-900">{sh.title}</span>
                      <span className="shrink-0 text-xs text-gray-500">{sh.show_date ? fmtDate(sh.show_date) : 'No date'}</span>
                    </label>
                  </li>
                ))}
                {showList.length === 0 && <li className="px-3 py-4 text-center text-sm text-gray-500">No shows yet.</li>}
              </ul>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canApprove && (
            <Select aria-label="Person" value={memberId} onChange={e => setMemberId(e.target.value)} className="w-auto min-w-40 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
              <option value="">Everyone</option>
              {Object.entries(memberNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </Select>
          )}
          <Select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)} className="w-auto min-w-40 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
            <option value="">All categories</option>
            {categories.map(c => <option key={c.key} value={c.key}>{label(c.key)}</option>)}
          </Select>
          {(memberId || category) && <button type="button" onClick={() => { setMemberId(''); setCategory('') }} className="text-xs font-bold text-brand-600 hover:underline">Clear filters</button>}
        </div>
        <p className="text-xs text-gray-500">
          Showing <b className="text-gray-700">{report.label}</b> ({rangeText(report.range)}).
          Earnings count on the day of the split; show payments on the day they came in.
        </p>
      </section>

      {/* Headline numbers, with the stretch before for comparison */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map(t => {
          const d = t.was === undefined ? null : delta(t.now, t.was)
          return (
            <div key={t.label} className="rounded-2xl border border-brand-200 bg-white px-3 py-2.5 shadow-sm">
              <dt className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500">{t.label}</dt>
              <dd className="font-display text-lg font-bold tabular-nums text-gray-900">{t.value}</dd>
              {d && prev && (
                <p className={cn('mt-0.5 flex items-center gap-1 text-[11px] font-semibold',
                  d.dir === 'same' || d.dir === 'new' ? 'text-gray-500' : (d.dir === t.goodWhen ? 'text-emerald-700' : t.goodWhen ? 'text-amber-800' : 'text-gray-600'))}>
                  {d.dir === 'up' ? <ArrowUp className="h-3 w-3" aria-hidden /> : d.dir === 'down' ? <ArrowDown className="h-3 w-3" aria-hidden /> : <Minus className="h-3 w-3" aria-hidden />}
                  {d.dir === 'up' ? `Up ${d.pct}% on ${prev.word}` : d.dir === 'down' ? `Down ${d.pct}% on ${prev.word}` : d.dir === 'new' ? `Nothing in ${prev.word}` : `Same as ${prev.word}`}
                </p>
              )}
            </div>
          )
        })}
      </dl>

      {/* Which report */}
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {PRESETS.map(p => <Chip key={p.key} active={preset === p.key} onClick={() => setPreset(p.key)}>{p.label}</Chip>)}
      </div>

      {preset === 'overview' && (nothingYet
        ? <p className="rounded-2xl border border-brand-200 bg-white px-4 py-8 text-center text-sm text-gray-500">Nothing in this period yet. Try another period above.</p>
        : <ReportCharts report={report} />)}

      {preset === 'totals' && (
        <ReportsView entries={report.ledger} range={{ from: range.from, to: range.to, label: report.label }}
          today={today} memberNames={memberNames} projectNames={projectNames} showTitles={showTitles} />
      )}

      {preset !== 'overview' && preset !== 'totals' && (
        <section className="overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-100 px-4 py-3">
            <div className="min-w-0">
              <h2 className="font-sans text-sm font-extrabold text-gray-900">{info.label}</h2>
              <p className="text-xs text-gray-500">{info.blurb}</p>
            </div>
            {canApprove && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => downloadExcel()}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
                <Button size="sm" variant="secondary" onClick={downloadPdf}><FileText className="h-4 w-4" /> PDF</Button>
                <Button size="sm" variant="secondary" onClick={downloadCsv}><Download className="h-4 w-4" /> CSV</Button>
              </div>
            )}
          </div>
          {sheets.map((sh, i) => (
            <div key={sh.name} className={cn(i > 0 && 'border-t border-brand-100')}>
              {sheets.length > 1 && <h3 className="px-4 pt-3 text-xs font-extrabold uppercase tracking-[0.12em] text-gray-500">{sh.name}</h3>}
              <SheetTable sheet={sh} />
            </div>
          ))}
        </section>
      )}

      {/* Everything, and personal statements */}
      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-brand-200 bg-white p-4 shadow-sm">
        {canApprove && (
          <>
            <Button size="sm" onClick={() => downloadExcel(true)}><FileSpreadsheet className="h-4 w-4" /> Download everything (Excel)</Button>
            {people.length > 0 && (
              <Select aria-label="Whose statement" value={statementFor} onChange={e => setStatementPick(e.target.value)} className="ml-auto w-auto min-w-40 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
                {people.map(p => <option key={p} value={p}>{p}</option>)}
              </Select>
            )}
          </>
        )}
        <ReasonButton size="sm" variant="secondary" blocked={noStatement}
          onClick={() => { buildMemberStatementPdf(report, memberStatement(report, statementFor), { band, money: money$ }); toast('Statement downloaded', 'success') }}>
          <UserRound className="h-4 w-4" /> {canApprove ? 'Earnings statement' : 'My earnings statement'}
        </ReasonButton>
      </section>
    </div>
  )
}
