'use client'

import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { fmtDate } from '@/lib/finance/report'
import type { Cell, CellKind, Sheet } from '@/lib/xlsx'
import { cn } from '@/lib/utils'

/**
 * One report table: the same rows the Excel, PDF and CSV downloads have. A normal table on wider screens;
 * on a phone each row becomes a small card (first column as the title) so nothing needs sideways scrolling.
 */
export function SheetTable({ sheet }: { sheet: Sheet }) {
  const { money } = useMoney()
  const show = (v: Cell, kind?: CellKind) => {
    if (v === null || v === undefined || v === '') return ''
    if (typeof v === 'number') return kind === 'money' ? `${v < 0 ? '−' : ''}${money(Math.abs(v))}` : kind === 'percent' ? `${v}%` : String(v)
    return kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v) : v
  }
  const right = (k?: CellKind) => k === 'money' || k === 'number' || k === 'percent'
  const rows = sheet.total ? [...sheet.rows, sheet.total] : sheet.rows
  const lastIsTotal = !!sheet.total

  if (sheet.rows.length === 0) return <p className="px-4 py-6 text-center text-sm text-gray-500">Nothing to show for this period.</p>

  return (
    <>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[10px] font-extrabold uppercase tracking-[0.12em] text-gray-500">
              {sheet.columns.map((c, i) => <th key={i} className={cn('whitespace-nowrap px-3 py-2', right(c.kind) && 'text-right')}>{c.header}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-100">
            {rows.map((r, ri) => (
              <tr key={ri} className={cn(lastIsTotal && ri === rows.length - 1 && 'bg-brand-50 font-extrabold')}>
                {sheet.columns.map((c, ci) => (
                  <td key={ci} className={cn('px-3 py-2 align-top', right(c.kind) ? 'whitespace-nowrap text-right tabular-nums' : 'min-w-0', c.kind === 'date' && 'whitespace-nowrap')}>{show(r[ci], c.kind)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-brand-100 sm:hidden">
        {rows.map((r, ri) => {
          const total = lastIsTotal && ri === rows.length - 1
          return (
            <li key={ri} className={cn('px-4 py-3', total && 'bg-brand-50')}>
              <p className={cn('text-sm text-gray-900', total ? 'font-extrabold' : 'font-bold')}>{total ? 'Total' : show(r[0], sheet.columns[0]?.kind) || '—'}</p>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                {sheet.columns.slice(1).map((c, ci) => {
                  const text = show(r[ci + 1], c.kind)
                  if (!text || (total && text === 'Total')) return null
                  return (
                    <div key={ci} className="contents">
                      <dt className="text-gray-500">{c.header}</dt>
                      <dd className={cn('text-right text-gray-900', right(c.kind) && 'tabular-nums')}>{text}</dd>
                    </div>
                  )
                })}
              </dl>
            </li>
          )
        })}
      </ul>
    </>
  )
}
