'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { currencySymbol } from '@/lib/finance/settings'
import type { Report } from '@/lib/finance/report'
import { cn } from '@/lib/utils'

/**
 * Any period at a glance, drawn from the same report as the tables and downloads: money in and out over time, what
 * each person got, where the spending went, the Band Fund after every split, and TDS paperwork. Colours keep one meaning across
 * every chart (blue in, orange out, green paid back, violet the fund), and every mark shows its numbers on hover or focus.
 */
export function ReportCharts({ report }: { report: Report }) {
  const { settings } = useMoney()
  return (
    <div className="viz grid gap-4 lg:grid-cols-2">
      <MonthlyChart report={report} />
      <PeopleChart report={report} />
      <ExpensesChart report={report} />
      <FundChart report={report} fundName={settings.fundName} />
      <HoldersChart report={report} fundName={settings.fundName} />
      <TdsTiles report={report} />
    </div>
  )
}

// ---- Shared pieces --------------------------------------------------------

function useCompact() {
  const { settings, money } = useMoney()
  const sym = currencySymbol(settings.currency)
  const inr = settings.currency === 'INR'
  return {
    money,
    compact: (n: number) => {
      const a = Math.abs(n), sign = n < 0 ? '-' : ''
      if (inr) {
        if (a >= 1e7) return `${sign}${sym}${trim(a / 1e7)}Cr`
        if (a >= 1e5) return `${sign}${sym}${trim(a / 1e5)}L`
      } else if (a >= 1e6) return `${sign}${sym}${trim(a / 1e6)}M`
      if (a >= 1e3) return `${sign}${sym}${trim(a / 1e3)}K`
      return `${sign}${sym}${Math.round(a)}`
    },
  }
}
const trim = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ''))

function Card({ title, subtitle, legend, children, className }: { title: string; subtitle?: string; legend?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-brand-200 bg-white p-4 shadow-sm', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5">
        <div className="min-w-0">
          <h3 className="font-sans text-sm font-extrabold text-gray-900">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
        </div>
        {legend}
      </div>
      {children}
    </section>
  )
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
      {items.map(i => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.label}
        </li>
      ))}
    </ul>
  )
}

function Tip({ children, x, flip }: { children: ReactNode; x: number; flip?: boolean }) {
  return (
    <div role="status" className="pointer-events-none absolute top-0 z-10 min-w-40 whitespace-nowrap rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs shadow-lg"
      style={{ left: `${x}%`, transform: flip ? 'translateX(calc(-100% - 8px))' : 'translateX(8px)' }}>
      {children}
    </div>
  )
}

function TipRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-1.5 whitespace-nowrap text-gray-600">{color && <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: color }} />}{label}</span>
      <span className="font-bold tabular-nums text-gray-900">{value}</span>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-sm text-gray-500">{text}</p>
}

const dayShort = (d: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

/** Round numbers for a y axis: 0 and three steps up to just past the top. */
function ticks(max: number) {
  if (max <= 0) return [0]
  const raw = max / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw
  return [0, step, step * 2, step * 3]
}

// ---- Money in and out by month (grouped bars) ---------------------------

function MonthlyChart({ report }: { report: Report }) {
  const { money, compact } = useCompact()
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const points = report.series.points
  const n = Math.max(1, points.length)
  const unit = report.series.granularity === 'week' ? 'week' : 'month'
  const max = Math.max(0, ...points.flatMap(m => [m.income, m.expenses]))
  const t = ticks(max)
  const top = t[t.length - 1] || 1
  const any = max > 0
  const h = hover !== null ? points[hover] : null
  // With many bars, label every few so the labels never touch.
  const every = n > 24 ? 4 : n > 12 ? 2 : 1

  return (
    <Card title={`Money in and out, ${unit} by ${unit}`} subtitle={`${report.label}. Split payouts and moved money left out.`}
      className="lg:col-span-2"
      legend={<div className="flex items-center gap-3"><Legend items={[{ label: 'Money in', color: 'var(--viz-in)' }, { label: 'Money out', color: 'var(--viz-out)' }]} />
        <button type="button" onClick={() => setAsTable(v => !v)} className="text-xs font-bold text-brand-600 underline-offset-2 hover:underline">{asTable ? 'Chart' : 'Table'}</button></div>}>
      {!any ? <Empty text="Nothing came in or went out in this period." /> : asTable ? (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500"><th className="py-1">{unit === 'week' ? 'Week' : 'Month'}</th><th className="py-1 text-right">In</th><th className="py-1 text-right">Out</th><th className="py-1 text-right">Net</th></tr></thead>
          <tbody className="divide-y divide-brand-100 tabular-nums">
            {points.map(m => <tr key={m.key}><td className="py-1.5">{m.long}</td><td className="py-1.5 text-right">{money(m.income)}</td><td className="py-1.5 text-right">{money(m.expenses)}</td><td className="py-1.5 text-right font-semibold">{m.income - m.expenses < 0 ? '-' : ''}{money(Math.abs(m.income - m.expenses))}</td></tr>)}
          </tbody>
        </table>
      ) : (
        <div className="relative mt-4 pl-11">
          {/* Gridlines with their values */}
          <div aria-hidden className="absolute inset-x-0 top-0 h-44">
            {t.map(v => (
              <div key={v} className="absolute inset-x-0 flex items-center" style={{ bottom: `${(v / top) * 100}%` }}>
                <span className="w-10 pr-1.5 text-right text-[10px] tabular-nums text-gray-500">{compact(v)}</span>
                <span className="h-px flex-1" style={{ background: v === 0 ? 'var(--viz-axis)' : 'var(--viz-grid)' }} />
              </div>
            ))}
          </div>
          <div className="relative flex h-44 items-end" onMouseLeave={() => setHover(null)}>
            {points.map((m, i) => (
              <button key={m.key} type="button" aria-label={`${m.long}: in ${money(m.income)}, out ${money(m.expenses)}`}
                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                className={cn('flex h-full flex-1 items-end justify-center gap-0.5 rounded-md px-[2px] outline-none focus-visible:ring-2 focus-visible:ring-brand-400', hover === i && 'bg-brand-50')}>
                {[{ v: m.income, c: 'var(--viz-in)' }, { v: m.expenses, c: 'var(--viz-out)' }].map((b, k) => (
                  <span key={k} className="w-full max-w-4 rounded-t" style={{ height: b.v > 0 ? `max(2px, ${(b.v / top) * 100}%)` : 0, background: b.c }} />
                ))}
              </button>
            ))}
            {h && hover !== null && (
              <Tip x={((hover + 0.5) / n) * 100} flip={hover > n / 2}>
                <p className="mb-1 font-bold text-gray-900">{h.long}</p>
                <TipRow label="Money in" value={money(h.income)} color="var(--viz-in)" />
                <TipRow label="Money out" value={money(h.expenses)} color="var(--viz-out)" />
                <div className="mt-1 border-t border-brand-100 pt-1"><TipRow label="Net" value={`${h.income - h.expenses < 0 ? '-' : ''}${money(h.income - h.expenses)}`} /></div>
              </Tip>
            )}
          </div>
          <div aria-hidden className="mt-1 flex text-[10px] text-gray-500">
            {points.map((m, i) => <span key={m.key} className={cn('min-w-0 flex-1 overflow-visible whitespace-nowrap text-center', hover === i && 'font-bold text-gray-900')}>{i % every === 0 || hover === i ? m.label : ''}</span>)}
          </div>
        </div>
      )}
    </Card>
  )
}

// ---- What each person got (stacked horizontal bars) ---------------------

function PeopleChart({ report }: { report: Report }) {
  const { money, compact } = useCompact()
  const [hover, setHover] = useState<string | null>(null)
  const rows = report.earningsByMember
  const max = Math.max(1, ...rows.map(r => r.share + r.reimbursed))
  return (
    <Card title="What each person got" subtitle="From splits made in this period"
      legend={<Legend items={[{ label: 'Share (income)', color: 'var(--viz-in)' }, { label: 'Paid back', color: 'var(--viz-back)' }]} />}>
      {rows.length === 0 ? <Empty text="No splits this year yet." /> : (
        <ul className="space-y-2.5">
          {rows.map(r => (
            <li key={r.member} className="relative" onMouseEnter={() => setHover(r.member)} onMouseLeave={() => setHover(null)}>
              <button type="button" onFocus={() => setHover(r.member)} onBlur={() => setHover(null)}
                aria-label={`${r.member}: share ${money(r.share)}, paid back ${money(r.reimbursed)}, ${r.splits} splits`}
                className="grid w-full grid-cols-[5.5rem_1fr_auto] items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                <span className={cn('truncate text-sm', hover === r.member ? 'font-bold text-gray-900' : 'font-semibold text-gray-700')}>{r.member}</span>
                <span className="flex h-4 items-center gap-[2px]">
                  {r.share > 0 && <span className="h-full rounded-r" style={{ width: `${(r.share / max) * 100}%`, background: 'var(--viz-in)' }} />}
                  {r.reimbursed > 0 && <span className="h-full rounded-r" style={{ width: `max(3px, ${(r.reimbursed / max) * 100}%)`, background: 'var(--viz-back)' }} />}
                </span>
                <span className="text-right text-xs tabular-nums text-gray-900">
                  <b>{compact(r.share)}</b>{r.reimbursed > 0 && <span className="text-gray-500"> +{compact(r.reimbursed)}</span>}
                </span>
              </button>
              {hover === r.member && (
                <Tip x={40}>
                  <p className="mb-1 font-bold text-gray-900">{r.member}</p>
                  <TipRow label="Share (income)" value={money(r.share)} color="var(--viz-in)" />
                  <TipRow label="Paid back" value={money(r.reimbursed)} color="var(--viz-back)" />
                  <TipRow label="Splits" value={String(r.splits)} />
                </Tip>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ---- Where the money went (single-series bars by category) --------------

function ExpensesChart({ report }: { report: Report }) {
  const { money, compact } = useCompact()
  const [hover, setHover] = useState<string | null>(null)
  const all = report.summary.expenses
  const rows = all.length > 7 ? [...all.slice(0, 6), { label: 'Everything else', amount: all.slice(6).reduce((t, e) => t + e.amount, 0) }] : all
  const total = report.summary.totalExpenses || 1
  const max = Math.max(1, ...rows.map(r => r.amount))
  return (
    <Card title="Where the money went" subtitle={`Expenses by category · ${money(report.summary.totalExpenses)} in all`}>
      {rows.length === 0 ? <Empty text="No expenses in this period." /> : (
        <ul className="space-y-2.5">
          {rows.map(r => (
            <li key={r.label} className="relative" onMouseEnter={() => setHover(r.label)} onMouseLeave={() => setHover(null)}>
              <button type="button" onFocus={() => setHover(r.label)} onBlur={() => setHover(null)} aria-label={`${r.label}: ${money(r.amount)}`}
                className="grid w-full grid-cols-[6.5rem_1fr_auto] items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                <span className={cn('truncate text-sm', hover === r.label ? 'font-bold text-gray-900' : 'font-semibold text-gray-700')}>{r.label}</span>
                <span className="flex h-4 items-center"><span className="h-full rounded-r" style={{ width: `max(3px, ${(r.amount / max) * 100}%)`, background: 'var(--viz-out)' }} /></span>
                <span className="text-right text-xs font-bold tabular-nums text-gray-900">{compact(r.amount)}</span>
              </button>
              {hover === r.label && (
                <Tip x={40}>
                  <p className="mb-1 font-bold text-gray-900">{r.label}</p>
                  <TipRow label="Spent" value={money(r.amount)} color="var(--viz-out)" />
                  <TipRow label="Of all spending" value={`${Math.round((r.amount / total) * 100)}%`} />
                </Tip>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ---- The Band Fund after each split (line) ------------------------------

function FundChart({ report, fundName }: { report: Report; fundName: string }) {
  const { money, compact } = useCompact()
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(320)
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [asTable])

  const pts = report.fundTotals
  const height = 160, padL = 44, padR = 10, padT = 10, padB = 22
  const values = pts.map(p => p.total)
  const max = Math.max(0, ...values), min = Math.min(0, ...values)
  const t = ticks(max)
  const top = t[t.length - 1] || 1
  const span = top - min || 1
  const x = (i: number) => padL + (pts.length === 1 ? (width - padL - padR) / 2 : (i / (pts.length - 1)) * (width - padL - padR))
  const y = (v: number) => padT + (1 - (v - min) / span) * (height - padT - padB)
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(' ')
  const h = hover !== null ? pts[hover] : null

  const pick = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect || !pts.length) return
    const px = clientX - rect.left
    let best = 0
    pts.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i })
    setHover(best)
  }

  return (
    <Card title={`${fundName} after each split`} subtitle="Everyone's holdings added up, once that split is paid out"
      legend={pts.length > 0 ? <button type="button" onClick={() => setAsTable(v => !v)} className="text-xs font-bold text-brand-600 underline-offset-2 hover:underline">{asTable ? 'Chart' : 'Table'}</button> : undefined}>
      {pts.length === 0 ? <Empty text="No splits this year yet." /> : asTable ? (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500"><th className="py-1">Split</th><th className="py-1">Show(s)</th><th className="py-1 text-right">{fundName}</th></tr></thead>
          <tbody className="divide-y divide-brand-100">{pts.map((p, i) => <tr key={i}><td className="py-1.5 tabular-nums">{dayShort(p.splitDate)}</td><td className="py-1.5">{p.shows}</td><td className="py-1.5 text-right font-semibold tabular-nums">{money(p.total)}</td></tr>)}</tbody>
        </table>
      ) : (
        <div ref={ref} className="relative" onMouseMove={e => pick(e.clientX)} onMouseLeave={() => setHover(null)}
          tabIndex={0} role="img" aria-label={`${fundName} after each split: ${pts.map(p => `${dayShort(p.splitDate)} ${money(p.total)}`).join(', ')}`}
          onKeyDown={e => {
            if (e.key === 'ArrowRight') setHover(v => Math.min(pts.length - 1, (v ?? -1) + 1))
            if (e.key === 'ArrowLeft') setHover(v => Math.max(0, (v ?? pts.length) - 1))
          }} onBlur={() => setHover(null)}>
          <svg width={width} height={height} className="block">
            {t.map(v => (
              <g key={v}>
                <line x1={padL} x2={width - padR} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--viz-axis)' : 'var(--viz-grid)'} strokeWidth={1} />
                <text x={padL - 6} y={y(v) + 3} textAnchor="end" className="fill-gray-500 text-[10px] tabular-nums">{compact(v)}</text>
              </g>
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={height - padB} stroke="var(--viz-axis)" strokeWidth={1} />}
            <path d={path} fill="none" stroke="var(--viz-fund)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {pts.map((p, i) => (
              <circle key={i} cx={x(i)} cy={y(p.total)} r={hover === i ? 5 : 4} fill="var(--viz-fund)" stroke="var(--color-white, #fff)" strokeWidth={2} />
            ))}
            {[0, pts.length - 1].filter((v, i, a) => a.indexOf(v) === i).map(i => (
              <text key={i} x={x(i)} y={height - 6} textAnchor={pts.length === 1 ? 'middle' : i === 0 ? 'start' : 'end'} className="fill-gray-500 text-[10px]">{dayShort(pts[i].splitDate)}</text>
            ))}
          </svg>
          {h && hover !== null && (
            <Tip x={(x(hover) / width) * 100} flip={x(hover) > width / 2}>
              <p className="font-bold text-gray-900">{dayShort(h.splitDate)}</p>
              <p className="mb-1 max-w-52 truncate text-gray-500">{h.shows}</p>
              <TipRow label={fundName} value={money(h.total)} color="var(--viz-fund)" />
            </Tip>
          )}
        </div>
      )}
    </Card>
  )
}

// ---- Who holds the fund (bars from zero, either way) ---------------------

function HoldersChart({ report, fundName }: { report: Report; fundName: string }) {
  const { money, compact } = useCompact()
  const [hover, setHover] = useState<string | null>(null)
  const rows = report.balances
  const maxPos = Math.max(0, ...rows.map(r => r.closing))
  const maxNeg = Math.max(0, ...rows.map(r => -r.closing))
  const scale = maxPos + maxNeg || 1
  const zero = (maxNeg / scale) * 100
  return (
    <Card title={`Who holds the ${fundName}`} subtitle="At the end of the period, or today if it isn't over">

      {rows.length === 0 ? <Empty text={`No one holds any ${fundName} yet.`} /> : (
        <ul className="space-y-2.5">
          {rows.map(r => (
            <li key={r.holder} className="relative" onMouseEnter={() => setHover(r.holder)} onMouseLeave={() => setHover(null)}>
              <button type="button" onFocus={() => setHover(r.holder)} onBlur={() => setHover(null)} aria-label={`${r.holder}: ${money(r.closing)}${r.closing < 0 ? ' below zero' : ''}`}
                className="grid w-full grid-cols-[5.5rem_1fr_auto] items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                <span className={cn('truncate text-sm', hover === r.holder ? 'font-bold text-gray-900' : 'font-semibold text-gray-700')}>{r.holder}</span>
                <span className="relative h-4">
                  {maxNeg > 0 && <span aria-hidden className="absolute inset-y-[-3px] w-px" style={{ left: `${zero}%`, background: 'var(--viz-axis)' }} />}
                  <span className={cn('absolute inset-y-0', r.closing >= 0 ? 'rounded-r' : 'rounded-l')} style={{
                    left: r.closing >= 0 ? `${zero}%` : `${zero - (-r.closing / scale) * 100}%`,
                    width: `max(3px, ${(Math.abs(r.closing) / scale) * 100}%)`,
                    background: 'var(--viz-fund)',
                    opacity: r.closing < 0 ? 0.55 : 1,
                  }} />
                </span>
                <span className="text-right text-xs font-bold tabular-nums text-gray-900">{compact(r.closing)}</span>
              </button>
              {hover === r.holder && (
                <Tip x={40}>
                  <p className="mb-1 font-bold text-gray-900">{r.holder}</p>
                  <TipRow label="At the start" value={`${r.opening < 0 ? '-' : ''}${money(Math.abs(r.opening))}`} />
                  <TipRow label="At the end" value={`${r.closing < 0 ? '-' : ''}${money(Math.abs(r.closing))}`} color="var(--viz-fund)" />
                  <TipRow label="Change" value={`${r.change < 0 ? '-' : '+'}${money(r.change)}`} />
                </Tip>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ---- TDS paperwork (status tiles) ----------------------------------------

function TdsTiles({ report }: { report: Report }) {
  const { money } = useCompact()
  const tdsShows = report.shows.filter(s => s.certificateReceived !== '')
  const certs = tdsShows.filter(s => s.certificateReceived === 'Yes').length
  const filed = tdsShows.filter(s => s.tdsFiled === 'Yes').length
  const tiles = [
    { label: 'TDS certificates collected', done: certs, todo: report.open.tdsCertificates },
    { label: 'TDS filed', done: filed, todo: report.open.tdsNotFiled },
  ]
  return (
    <Card title="TDS paperwork" subtitle={`${money(report.summary.tds)} deducted on ${tdsShows.length} show${tdsShows.length !== 1 ? 's' : ''}`}>
      {tdsShows.length === 0 ? <Empty text="No shows with TDS in this period." /> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {tiles.map(t => {
            const ok = t.todo.length === 0
            return (
              <div key={t.label} className="rounded-xl border border-brand-100 bg-brand-50 p-3">
                <p className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                  {ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden /> : <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />}
                  {t.label}
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-gray-900">{t.done} <span className="text-sm font-semibold text-gray-500">of {tdsShows.length}</span></p>
                <p className={cn('text-xs font-semibold', ok ? 'text-emerald-700' : 'text-amber-800')}>{ok ? 'All done' : `Still to do: ${t.todo.map(x => x.title).join(', ')}`}</p>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
