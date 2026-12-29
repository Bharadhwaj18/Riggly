'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { CopyButton } from '@/components/ui/Copy'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Modal } from '@/components/ui/Modal'
import { Select, SELECT_BOX } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { APP_SLUG } from '@/lib/brand'
import { formatDateDMY } from '@/lib/dates'
import { todayISO } from '@/lib/shows'
import { cn } from '@/lib/utils'
import { buildXlsx } from '@/lib/xlsx'
import {
  allOrdersSheets, allOrdersTotals, filterAllOrders, itemsText, KIND_LABELS, lineText, MONEY_LABELS, NO_FILTER, ROW_STAGES, sheetForPasting,
  type AllOrderRow, type AllOrdersFilter, type OrderKind, type RowStage,
} from '@/lib/merch-all-orders'
import { updateMerchGiveaway, updateMerchSaleDetails } from '@/actions/merch-orders'
import type { Person } from './MerchSales'

const PAGE = 100

const KIND_TONES: Record<OrderKind, string> = {
  website: 'bg-sky-100 text-sky-800',
  posted: 'bg-gray-100 text-gray-700',
  oneoff: 'bg-emerald-100 text-emerald-800',
  family: 'bg-pink-100 text-pink-800',
  giveaway: 'bg-amber-100 text-amber-800',
  show: 'bg-violet-100 text-violet-800',
}
const KindTag = ({ kind }: { kind: OrderKind }) => <span className={cn('inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold', KIND_TONES[kind])}>{KIND_LABELS[kind]}</span>

/** Every order and sale in one table: search, filter, open a row to edit it, and take a copy to a spreadsheet. */
export function AllOrders({ rows, canAct, members, bandName, userId, myName, startStage, onOpenOrder }: { rows: AllOrderRow[]; canAct: boolean; members: Person[]; bandName: string; userId: string; myName: string; startStage: RowStage | ''; onOpenOrder: (id: string) => void }) {
  const { money } = useMoney()
  const [filter, setFilter] = useState<AllOrdersFilter>({ ...NO_FILTER, stage: startStage })
  const [more, setMore] = useState(false)
  const [count, setCount] = useState(PAGE)
  const [exporting, setExporting] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)

  const list = useMemo(() => filterAllOrders(rows, filter), [rows, filter])
  const totals = useMemo(() => allOrdersTotals(list), [list])
  const nameOf = (id: string | null) => members.find(m => m.id === id)?.name ?? 'Someone'
  const set = (f: Partial<AllOrdersFilter>) => { setFilter(x => ({ ...x, ...f })); setCount(PAGE) }
  const filtering = Object.values(filter).some(Boolean)
  const openRow = rows.find(r => r.key === openKey) ?? null

  const picker = (key: 'kind' | 'stage' | 'money', any: string, labels: Record<string, string>, label: string) => (
    <Select className={SELECT_BOX} aria-label={label} value={filter[key]} onChange={e => set({ [key]: e.target.value })}>
      <option value="">{any}</option>
      {Object.entries(labels).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
    </Select>
  )

  if (rows.length === 0) return <p className="py-8 text-center text-sm text-gray-500">Nothing sold yet. Every order, sale and giveaway will be listed here.</p>

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input aria-label="Search orders" className="pl-9" value={filter.query} onChange={e => set({ query: e.target.value })} placeholder="Name, item, city, order number…" />
        </div>
        <Button variant="secondary" onClick={() => setExporting(true)}><Download className="h-4 w-4" />Export</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {picker('kind', 'All types', KIND_LABELS, 'Type of order')}
        {picker('stage', 'Any stage', ROW_STAGES, 'Stage')}
        <Button variant="secondary" className="col-span-2 sm:col-span-1" aria-expanded={more} onClick={() => setMore(m => !m)}><SlidersHorizontal className="h-4 w-4" />Dates and money</Button>
      </div>
      {more && (
        <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="all-from">From</Label><Input id="all-from" type="date" value={filter.from} max={filter.to || undefined} onChange={e => set({ from: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="all-to">To</Label><Input id="all-to" type="date" value={filter.to} min={filter.from || undefined} onChange={e => set({ to: e.target.value })} /></div>
          <div className="col-span-2 sm:col-span-1">{picker('money', 'Any payment', MONEY_LABELS, 'Payment')}</div>
        </div>
      )}
      <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
        <span><b className="tabular-nums text-gray-900">{totals.orders}</b> {totals.orders === 1 ? 'order' : 'orders'} · <b className="tabular-nums text-gray-900">{totals.units}</b> {totals.units === 1 ? 'item' : 'items'} · <b className="tabular-nums text-gray-900">{money(totals.amount)}</b>{totals.cancelled > 0 && ` · ${totals.cancelled} cancelled, not counted`}</span>
        {filtering && <button type="button" className="font-bold text-brand-600 hover:underline" onClick={() => set(NO_FILTER)}>Clear filters</button>}
      </p>

      {list.length === 0 ? <p className="py-6 text-center text-sm text-gray-500">Nothing matches.</p> : (
        <div className="overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-sm">
          <table className="w-full table-fixed text-left text-sm">
            <thead className="border-b border-brand-200 bg-brand-50 text-xs text-gray-500">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Order</th>
                <th scope="col" className="hidden w-[30%] px-3 py-2 font-semibold sm:table-cell">Items</th>
                <th scope="col" className="hidden w-[15%] px-3 py-2 font-semibold sm:table-cell">Type</th>
                <th scope="col" className="hidden w-[17%] px-3 py-2 font-semibold sm:table-cell">Stage</th>
                <th scope="col" className="w-[34%] px-3 py-2 text-right font-semibold sm:w-[16%]">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {list.slice(0, count).map(r => (
                <tr key={r.key} className="cursor-pointer align-top hover:bg-brand-50" onClick={() => (r.ref.type === 'order' ? onOpenOrder(r.ref.id) : setOpenKey(r.key))}>
                  <td className="px-3 py-2.5">
                    {/* The button is for keyboards and screen readers; its click reaches the row. */}
                    <button type="button" className="max-w-full break-words text-left font-semibold text-gray-900">{r.customer || (r.kind === 'giveaway' && r.notes) || r.show || KIND_LABELS[r.kind]}</button>
                    <p className="break-words text-xs text-gray-500">{formatDateDMY(r.date)} · #{r.number}</p>
                    <p className="mt-1 break-words text-xs text-gray-700 sm:hidden">{itemsText(r)}</p>
                  </td>
                  <td className="hidden break-words px-3 py-2.5 text-gray-800 sm:table-cell">{itemsText(r) || <span className="text-gray-500">Not noted</span>}</td>
                  <td className="hidden px-3 py-2.5 sm:table-cell"><KindTag kind={r.kind} /></td>
                  <td className="hidden break-words px-3 py-2.5 text-gray-800 sm:table-cell">{ROW_STAGES[r.stage]}</td>
                  <td className="px-3 py-2.5 text-right">
                    <span className={cn('font-bold tabular-nums text-gray-900', r.stage === 'cancelled' && 'font-normal text-gray-500 line-through')}>{r.money === 'free' ? 'Free' : money(r.total)}</span>
                    {(r.money === 'unpaid' || r.money === 'pending') && <span className={cn('block text-xs', r.money === 'unpaid' ? 'text-red-700' : 'text-amber-700')}>{r.money === 'unpaid' ? 'Not paid' : 'To approve'}</span>}
                    <span className="mt-1 flex flex-col items-end gap-1 text-xs text-gray-700 sm:hidden"><KindTag kind={r.kind} />{ROW_STAGES[r.stage]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > count && <Button variant="secondary" className="w-full" onClick={() => setCount(c => c + PAGE)}>Show more ({list.length - count} left)</Button>}

      {openRow && <SaleModal key={openRow.key} row={openRow} canAct={canAct} recordedBy={openRow.recordedBy ? nameOf(openRow.recordedBy) : ''} onClose={() => setOpenKey(null)} />}
      {exporting && <ExportModal rows={list} filtering={filtering} bandName={bandName} nameOf={id => (id === userId ? myName : nameOf(id))} onClose={() => setExporting(false)} />}
    </div>
  )
}

/** A sale or giveaway handed over in person: what it was, and who it was for. */
function SaleModal({ row, canAct, recordedBy, onClose }: { row: AllOrderRow; canAct: boolean; recordedBy: string; onClose: () => void }) {
  const { money } = useMoney()
  const toast = useToast()
  const router = useRouter()
  const [customer, setCustomer] = useState(row.customer)
  const [notes, setNotes] = useState(row.notes)
  const [pending, setPending] = useState(false)
  const ref = row.ref
  const canEdit = canAct && (ref.type === 'sale' || ref.type === 'giveaway')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (ref.type !== 'sale' && ref.type !== 'giveaway') return
    setPending(true)
    const res = ref.type === 'sale' ? await updateMerchSaleDetails(ref.id, customer, notes) : await updateMerchGiveaway(ref.ids, notes)
    setPending(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast('Details saved', 'success')
    onClose()
    router.refresh()
  }

  const facts = [formatDateDMY(row.date), row.show, row.method && `paid by ${row.method}`, recordedBy && `recorded by ${recordedBy === 'You' ? 'you' : recordedBy}`].filter(Boolean).join(' · ')
  return (
    <Modal open onOpenChange={open => { if (!open) onClose() }} title={`${KIND_LABELS[row.kind]}${row.kind === 'giveaway' ? '' : ' sale'}`} description={`#${row.number} · ${facts}`} className="max-w-[480px] rounded-2xl">
      <form onSubmit={save} className="space-y-4">
        <div className="rounded-xl bg-brand-50 p-3 text-sm">
          <ul className="space-y-0.5 text-gray-800">
            {row.lines.map((l, i) => <li key={i} className="break-words">{lineText(l)}</li>)}
            {row.lines.length === 0 && <li className="text-gray-500">The items weren’t noted.</li>}
          </ul>
          <p className="mt-2 flex justify-between font-bold text-gray-900"><span>{MONEY_LABELS[row.money]}</span>{row.money !== 'free' && <span className="tabular-nums">{money(row.total)}</span>}</p>
        </div>
        {canEdit && ref.type === 'sale' && (
          <div className="space-y-1.5">
            <Label htmlFor="sale-customer">Who bought it</Label>
            <Input id="sale-customer" value={customer} onChange={e => setCustomer(e.target.value)} maxLength={200} autoComplete="off" />
          </div>
        )}
        {canEdit && (
          <div className="space-y-1.5">
            <Label htmlFor="sale-notes">{ref.type === 'giveaway' ? 'Who it was for' : 'Notes'}</Label>
            <Textarea id="sale-notes" rows={2} value={notes} onChange={e => setNotes(e.target.value)} maxLength={ref.type === 'giveaway' ? 500 : 2000} />
          </div>
        )}
        {canEdit && <p className="text-xs text-gray-500">Items and amounts can’t be changed here, because they set your stock and Finance. To fix those, delete it in History and add it again.</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{canEdit ? 'Back' : 'Close'}</Button>
          {canEdit && <Button type="submit" loading={pending}>Save</Button>}
        </div>
      </form>
    </Modal>
  )
}

function ExportModal({ rows, filtering, bandName, nameOf, onClose }: { rows: AllOrderRow[]; filtering: boolean; bandName: string; nameOf: (id: string) => string; onClose: () => void }) {
  const toast = useToast()
  const [contacts, setContacts] = useState(false)
  const sheets = useMemo(() => allOrdersSheets(rows, { contacts, nameOf }), [rows, contacts, nameOf])

  function download() {
    const url = URL.createObjectURL(new Blob([buildXlsx([sheets.items, sheets.orders]) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${APP_SLUG}-${bandName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'merch'}-orders-${todayISO()}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
    toast('Excel file downloaded', 'success')
  }

  return (
    <Modal open onOpenChange={open => { if (!open) onClose() }} title="Export orders" description={`${rows.length} ${rows.length === 1 ? 'order' : 'orders'}${filtering ? ', the ones your filters show' : ', everything'}. A snapshot of right now: later sales aren’t added to it.`} className="max-w-[480px] rounded-2xl">
      <div className="space-y-4">
        <label className="flex items-start gap-2.5 text-sm text-gray-800">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-400" checked={contacts} onChange={e => setContacts(e.target.checked)} />
          <span>Include phone numbers, emails and addresses<span className="block text-xs text-gray-500">Leave this off if you’ll share the sheet.</span></span>
        </label>
        <div className="space-y-2 rounded-xl bg-brand-50 p-3">
          <p className="text-sm font-semibold text-gray-900">Google Sheets</p>
          <p className="text-xs text-gray-600">Copy, open a blank sheet, click the first cell and paste. One row for each item sold.</p>
          {rows.length > 0 && <CopyButton value={sheetForPasting(sheets.items)} label="Copy for Google Sheets" />}
        </div>
        <div className="space-y-2 rounded-xl bg-brand-50 p-3">
          <p className="text-sm font-semibold text-gray-900">Excel file</p>
          <p className="text-xs text-gray-600">Two tabs: one row for each item, and one row for each order. Google Sheets can open it too.</p>
          <Button size="sm" variant="secondary" disabled={!rows.length} onClick={download}><Download className="h-4 w-4" />Download</Button>
        </div>
      </div>
    </Modal>
  )
}
