'use client'

import { useState } from 'react'
import { ChevronDown, Minus, Plus, X } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { Select } from '@/components/ui/Select'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { cn } from '@/lib/utils'
import { formatDateDMY } from '@/lib/dates'
import { todayISO } from '@/lib/shows'
import type { PaymentMethod } from '@/lib/merch'
import { emptyLine, pickItem, sellProblem, sellShort, sellTotals, sellUnits, type SellItem, type SellKind, type SellLine } from '@/lib/merch-sell'
import { deleteMerchSale, recordMerchGiveaway, recordMerchSale } from '@/actions/merch'
import { UpiProofPicker, proofMissing, uploadProofs, type PickedProof } from './UpiProof'

export interface SellFormData {
  items: SellItem[]
  /** Who can be holding the money. */
  members: { id: string; name: string }[]
  userId: string
  workspaceId: string
}

const inputCls = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400'
const labelCls = 'mb-1.5 block text-xs font-bold text-gray-700'

const KINDS: { value: SellKind; title: string; hint: string }[] = [
  { value: 'normal', title: 'Sale', hint: 'Usual price' },
  { value: 'family', title: 'Family', hint: 'At cost' },
  { value: 'giveaway', title: 'Giveaway', hint: 'Free' },
]
const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' },
]

/** Logs one sale away from a show, a family sale at cost, or a giveaway, in one short form. */
export function SellModal({ open, onOpenChange, ...data }: SellFormData & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Log a sale or giveaway" className="max-w-[480px] rounded-2xl p-5 sm:p-6">
      {/* Mounted only while open, so it starts fresh every time. */}
      {open && <SellForm {...data} onDone={() => onOpenChange(false)} />}
    </Modal>
  )
}

function SellForm({ items, members, userId, workspaceId, onDone }: SellFormData & { onDone: () => void }) {
  const { money, symbol } = useMoney()
  const toast = useToast()
  const [kind, setKind] = useState<SellKind>('normal')
  const [lines, setLines] = useState<SellLine[]>([emptyLine()])
  // Null until typed over: the amount follows the items and the kind of sale.
  const [typed, setTyped] = useState<string | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [heldBy, setHeldBy] = useState(userId)
  const [proofs, setProofs] = useState<PickedProof[]>([])
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [busy, setBusy] = useState<'save' | 'another' | null>(null)

  const free = kind === 'giveaway'
  // With more than one item, each gets its own numbered card.
  const many = lines.length > 1
  const { full, amount: suggested } = sellTotals(items, lines, kind)
  const amount = typed ?? (suggested ? String(suggested) : '')
  const paid = Number(amount) || 0
  const count = lines.reduce((n, l) => n + (l.itemId ? l.qty : 0), 0)
  const problem = sellProblem(lines, kind, amount) ?? (!free && method === 'upi' ? proofMissing(paid, proofs) : null) ?? (date ? null : 'Pick a date.')
  const short = sellShort(items, lines)

  // Changing what's being sold brings the suggested amount back.
  const setLine = (at: number, line: SellLine) => { setLines(ls => ls.map((l, i) => (i === at ? line : l))); setTyped(null) }
  const oneLess = (at: number) => {
    const line = lines[at]
    if (line.qty > 1) setLine(at, { ...line, qty: line.qty - 1 })
    else removeLine(at)
  }
  const removeLine = (at: number) => {
    setLines(ls => (ls.length > 1 ? ls.filter((_, i) => i !== at) : [emptyLine()]))
    setTyped(null)
  }

  const save = async (another: boolean) => {
    if (problem || busy) return
    setBusy(another ? 'another' : 'save')
    try {
      const units = sellUnits(lines)
      if (free) {
        const res = await recordMerchGiveaway({ date, lines: units, note })
        if (res.error) { toast(res.error, 'error'); return }
        toast('Giveaway logged', 'success')
      } else {
        const up = method === 'upi' ? await uploadProofs(workspaceId, userId, proofs) : { paths: [] }
        if (up.error) { toast(up.error, 'error'); return }
        const res = await recordMerchSale({ date, mode: 'manual', type: kind, lines: units, heldBy, notes: note, [method]: paid, proofPaths: up.paths })
        if (res.error) { toast(res.error, 'error'); return }
        const id = res.id
        toast(`${kind === 'family' ? 'Family sale' : 'Sale'} logged: ${money(paid)}`, 'success', id
          ? { label: 'Undo', onClick: () => { void deleteMerchSale(id).then(r => { if (r.error) toast(r.error, 'error') }) } }
          : undefined)
      }
      if (!another) { onDone(); return }
      // Who, when and how they paid usually stay the same for the next one.
      setLines([emptyLine()]); setTyped(null); setProofs([]); setNote('')
    } catch {
      toast('Something went wrong. Check your connection and try again.', 'error')
    } finally {
      setBusy(null)
    }
  }

  if (!items.length) return <p className="py-6 text-center text-sm text-gray-500">Add your merch items first, then come back to log a sale.</p>

  return (
    <form onSubmit={e => { e.preventDefault(); void save(false) }} className="space-y-4">
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="What kind">
        {KINDS.map(k => (
          <button key={k.value} type="button" aria-pressed={kind === k.value} onClick={() => { setKind(k.value); setTyped(null) }}
            className={cn('rounded-xl border-2 px-2 py-2.5 text-center transition-colors', kind === k.value ? 'border-brand-400 bg-brand-100' : 'border-brand-200 hover:bg-brand-50')}>
            <span className="block text-sm font-bold text-gray-900">{k.title}</span>
            <span className="block text-xs text-gray-500">{k.hint}</span>
          </button>
        ))}
      </div>

      <div>
        <p className={labelCls}>{free ? 'What did you give away?' : 'What did they buy?'}</p>
        <ol className={many ? 'space-y-3' : undefined}>
          {lines.map((line, i) => {
            const lineTotal = sellTotals(items, [line], kind).amount
            const sizes = items.find(x => x.id === line.itemId)?.sizes ?? []
            return (
              <li key={i} className={cn(many && 'rounded-2xl border border-brand-300')}>
                {many && (
                  <div className="flex items-center gap-2.5 rounded-t-2xl border-b border-brand-200 bg-brand-100 py-1 pl-3 pr-1">
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-400 px-1.5 text-xs font-bold tabular-nums text-white">{i + 1}</span>
                    <span className="flex-1 text-sm font-bold text-gray-900">Item {i + 1}</span>
                    {!!lineTotal && <span className="text-sm font-bold tabular-nums text-gray-900">{money(lineTotal)}</span>}
                    <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => removeLine(i)} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-brand-200 hover:text-gray-900"><X className="h-4 w-4" /></button>
                  </div>
                )}
                <div className={cn('space-y-2', many && 'p-3')}>
                <Select aria-label={`Item ${i + 1}`} value={line.itemId} onChange={e => setLine(i, pickItem(items, e.target.value))} className={inputCls}>
                  <option value="" disabled>Pick an item</option>
                  {items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                </Select>
                {line.itemId && (
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      {sizes.length > 1 ? (
                        <Select aria-label={`Size of item ${i + 1}`} value={line.sizeId} onChange={e => setLine(i, { ...line, sizeId: e.target.value })} className={inputCls}>
                          <option value="" disabled>Pick a size</option>
                          {sizes.map(s => <option key={s.id} value={s.id}>{`${s.label} · ${s.left > 0 ? `${s.left} left` : 'none left'}`}</option>)}
                        </Select>
                      ) : <p className="truncate px-1 text-sm text-gray-500">{sizes[0]?.label} · {sizes[0]?.left > 0 ? `${sizes[0].left} left` : 'none left'}</p>}
                    </div>
                    <div className="flex h-11 shrink-0 items-center rounded-xl border border-gray-300">
                      <button type="button" aria-label={line.qty > 1 ? 'One less' : 'Remove this item'} onClick={() => oneLess(i)} className="flex h-full w-11 items-center justify-center rounded-l-xl text-gray-600 hover:bg-brand-50"><Minus className="h-4 w-4" /></button>
                      <span aria-live="polite" className="w-7 text-center text-sm font-bold tabular-nums text-gray-900">{line.qty}</span>
                      <button type="button" aria-label="One more" onClick={() => setLine(i, { ...line, qty: line.qty + 1 })} className="flex h-full w-11 items-center justify-center rounded-r-xl text-gray-600 hover:bg-brand-50"><Plus className="h-4 w-4" /></button>
                    </div>
                  </div>
                )}
                </div>
              </li>
            )
          })}
        </ol>
        {short.length > 0 && (
          <p role="status" className="mt-1.5 text-xs font-semibold text-amber-600">
            {short.map(s => `${s.name} ${s.label}: ${s.short} more than you have at home`).join('. ')}. Anything packed for a show isn’t counted. You can still save.
          </p>
        )}
        {lines.every(l => l.itemId) && (
          <button type="button" onClick={() => setLines(ls => [...ls, emptyLine()])} className={cn('inline-flex min-h-10 items-center gap-1 text-sm font-bold text-brand-600', many ? 'mt-3 w-full justify-center rounded-2xl border-2 border-dashed border-brand-200 hover:border-brand-300 hover:bg-brand-50' : 'mt-1 hover:underline')}><Plus className="h-4 w-4" />Add another item</button>
        )}
      </div>

      {free ? (
        <div>
          <label htmlFor="sell-for" className={labelCls}>Who was it for? <span className="font-normal text-gray-500">(optional)</span></label>
          <input id="sell-for" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="e.g. The venue manager" className={inputCls} />
        </div>
      ) : (
        <>
          <div>
            <label htmlFor="sell-amount" className={labelCls}>How much did they pay?</label>
            <div className="flex items-center gap-2 rounded-xl border-2 border-brand-400 px-3.5 py-2">
              <span className="font-display text-2xl font-bold text-gray-500">{symbol}</span>
              <input id="sell-amount" type="number" inputMode="decimal" min="0" step="any" value={amount} onChange={e => setTyped(e.target.value)} placeholder="0"
                className="compact-field w-full bg-transparent font-display text-2xl font-bold tabular-nums text-gray-900 placeholder-gray-400 focus:outline-none" />
            </div>
            {full > 0 && (kind === 'family' && suggested === null
              ? <p className="mt-1.5 text-xs font-semibold text-amber-600">There’s no cost saved for this item, so type in what they paid.</p>
              : amount !== '' && paid !== full && (
                <p className="mt-1.5 text-xs text-gray-500">
                  {kind === 'family' && paid === suggested ? `What it cost to make. Usually ${money(full)}.` : paid < full ? `${money(full - paid)} off the usual ${money(full)}` : `${money(paid - full)} over the usual ${money(full)}`}
                </p>
              ))}
          </div>
          <div>
            <p className={labelCls}>Paid by</p>
            <div className="flex gap-1.5">
              {METHODS.map(m => <Chip key={m.value} active={method === m.value} onClick={() => setMethod(m.value)} className="px-5 py-2.5">{m.label}</Chip>)}
            </div>
            {method === 'upi' && <div className="mt-2"><UpiProofPicker proofs={proofs} onChange={setProofs} /></div>}
          </div>
          {members.length > 1 && (
            <div>
              <label htmlFor="sell-held" className={labelCls}>Who has the money?</label>
              <Select id="sell-held" value={heldBy} onChange={e => setHeldBy(e.target.value)} className={inputCls}>
                {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </div>
          )}
        </>
      )}

      <div>
        <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(v => !v)} className="inline-flex min-h-10 items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
          <ChevronDown className={cn('h-4 w-4 transition-transform', moreOpen && 'rotate-180')} />
          {free ? 'Date' : 'Date and note'} · {!date || date === todayISO() ? 'today' : formatDateDMY(date)}
        </button>
        {moreOpen && (
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            <input type="date" aria-label="Date" value={date} onChange={e => setDate(e.target.value)} className={inputCls} />
            {!free && <input aria-label="Note" value={note} onChange={e => setNote(e.target.value)} maxLength={2000} placeholder="Note" className={inputCls} />}
          </div>
        )}
      </div>

      {/* Always in view, so the total can be seen changing however many items there are. */}
      <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 rounded-b-2xl border-t border-brand-200 bg-white px-5 pb-5 pt-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
        <p aria-live="polite" className="mb-3 flex items-baseline justify-between gap-3">
          <span className="text-sm font-bold text-gray-700">Total{count > 0 && <span className="font-normal text-gray-500"> · {count} item{count === 1 ? '' : 's'}</span>}</span>
          <span className="flex items-baseline gap-2">
            {(free || (amount !== '' && paid < full)) && full > 0 && <s className="text-sm tabular-nums text-gray-500">{money(full)}</s>}
            <span className="font-display text-2xl font-bold tabular-nums text-gray-900">{free ? 'Free' : amount === '' && full > 0 ? '–' : money(paid)}</span>
          </span>
        </p>
        <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" loading={busy === 'another'} disabled={!!busy} onClick={() => { if (problem) toast(problem, 'info'); else void save(true) }}>Save, add another</Button>
        <ReasonButton type="submit" loading={busy === 'save'} disabled={!!busy} blocked={problem}>{free ? 'Save giveaway' : paid > 0 ? `Save ${money(paid)}` : 'Save sale'}</ReasonButton>
        </div>
      </div>
    </form>
  )
}
