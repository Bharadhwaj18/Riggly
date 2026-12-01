'use client'

import { useMemo, useState } from 'react'
import { FileSpreadsheet, FileText, UserRound } from 'lucide-react'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { categoryLabel } from '@/lib/finance/settings'
import { availableYears, buildCaPack, fyLabel, fyStartYear, memberStatement, type PackEntry, type PackPending, type PackRun, type PackShow } from '@/lib/finance/ca-pack'
import { caPackSheets } from '@/lib/finance/ca-pack-export'
import { buildXlsx } from '@/lib/xlsx'
import { buildCaSummaryPdf, buildMemberStatementPdf } from '@/lib/pdf/financeReports'
import { APP_SLUG } from '@/lib/brand'
import { Button } from '@/components/ui/Button'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { Chip } from '@/components/ui/Chip'
import { Select } from '@/components/ui/Select'
import { useToast } from '@/components/ui/Toaster'
import { YearCharts } from '@/components/finance/YearCharts'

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
  /** The signed-in person's name, for their own statement. */
  myName: string | null
}

/**
 * "Year-end pack for your CA": one financial year (April to March) as an Excel file with a tab per section and a
 * PDF summary, for admins and treasurers; everyone can download their own earnings statement.
 */
export function CaPackPanel({ band, today, entries, shows, runs, pending, memberNames, accountNames, showTitles, myName }: Props) {
  const { settings, money, canApprove } = useMoney()
  const toast = useToast()
  const years = useMemo(() => availableYears({ entries, runs, today }), [entries, runs, today])
  const [year, setYear] = useState(() => fyStartYear(today))
  const label = (k: string | null) => categoryLabel(settings, k)
  const pack = useMemo(
    () => buildCaPack({ entries, shows, runs, pending, memberNames, accountNames, categoryLabel: k => categoryLabel(settings, k), today }, year),
    [entries, shows, runs, pending, memberNames, accountNames, settings, today, year],
  )
  const people = pack.earningsByMember.map(m => m.member)
  const [picked, setPicked] = useState('')
  const statementFor = canApprove ? (picked || people[0] || '') : (myName ?? '')
  const opts = { band, money: { currency: settings.currency, fundName: settings.fundName } }

  const downloadExcel = () => {
    const bytes = buildXlsx(caPackSheets(pack, {
      band, fundName: settings.fundName, memberNames, accountNames, showTitles, categoryLabel: label,
      generated: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }),
    }))
    const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${APP_SLUG}-${pack.label.replace(/\s+/g, '-').toLowerCase()}-ca-pack.xlsx`
    a.click()
    URL.revokeObjectURL(url)
    toast('Excel file downloaded', 'success')
  }

  const s = pack.summary
  const noStatement = !statementFor ? 'There’s no one to make a statement for yet.' : null

  return (
    <div className="space-y-4">
    <section className="space-y-4 rounded-2xl border border-brand-200 bg-white p-4 shadow-sm">
      <div>
        <h2 className="font-sans text-base font-extrabold text-gray-900">Year-end pack for your CA</h2>
        <p className="mt-0.5 text-sm text-gray-500">The financial year from 1 April to 31 March: income, TDS, expenses, what each person got, and the {settings.fundName} before and after every split.</p>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {years.map(y => <Chip key={y} active={year === y} onClick={() => setYear(y)}>{fyLabel(y)}</Chip>)}
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Gross show income', value: money(s.grossShowIncome) },
          { label: 'TDS deducted', value: money(s.tds) },
          { label: 'Shares to members', value: money(s.sharesToMembers) },
          { label: `Added to ${settings.fundName}`, value: money(s.bandFundAdded) },
        ].map(t => (
          <div key={t.label} className="rounded-xl bg-brand-50 px-3 py-2.5">
            <dt className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500">{t.label}</dt>
            <dd className="font-display text-lg font-bold tabular-nums text-gray-900">{t.value}</dd>
          </div>
        ))}
      </dl>


      {canApprove && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={downloadExcel}><FileSpreadsheet className="h-4 w-4" /> Excel pack</Button>
          <Button size="sm" variant="secondary" onClick={() => { buildCaSummaryPdf(pack, opts); toast('PDF downloaded', 'success') }}><FileText className="h-4 w-4" /> PDF summary</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-brand-100 pt-3">
        {canApprove && people.length > 0 && (
          <Select aria-label="Whose statement" value={statementFor} onChange={e => setPicked(e.target.value)} className="w-auto min-w-40 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
            {people.map(p => <option key={p} value={p}>{p}</option>)}
          </Select>
        )}
        <ReasonButton size="sm" variant="secondary" blocked={noStatement}
          onClick={() => { buildMemberStatementPdf(pack, memberStatement(pack, statementFor), opts); toast('Statement downloaded', 'success') }}>
          <UserRound className="h-4 w-4" /> {canApprove ? 'Earnings statement' : 'My earnings statement'}
        </ReasonButton>
      </div>
    </section>
    <YearCharts pack={pack} />
    </div>
  )
}
