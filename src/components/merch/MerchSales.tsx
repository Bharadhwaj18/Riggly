'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Label } from '@/components/ui/Label'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { Input } from '@/components/ui/Input'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { StatusPill } from '@/components/ui/StatusPill'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { formatDateDMY } from '@/lib/dates'
import { groupSalesByShow, saleTakings, type MerchMove, type MerchSale } from '@/lib/merch'
import { approveMerchSales, deleteMerchSale, rejectMerchSale } from '@/actions/merch'
import { AmountField } from './AmountField'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { UpiProofLink } from './UpiProof'

export type SaleWithShow = MerchSale & { show: { id: string; title: string; show_date: string | null } | null }
/** `crew`: Merch crew. Named in Merch, but never picked to hold the band's money. */
export interface Person { id: string; name: string; crew?: boolean }
export interface AccountOption { id: string; name: string }

const groupTitle = (sales: SaleWithShow[]) => sales[0]?.show?.title ?? 'Not at a show'
const groupDate = (sales: SaleWithShow[]) => sales[0]?.show?.show_date ?? sales[0]?.date ?? null

function unitsOf(moves: MerchMove[], saleIds: Set<string>) {
  return moves.reduce((n, m) => (m.sale_id && saleIds.has(m.sale_id) ? n - m.qty : n), 0)
}

/** What each sale had in it, e.g. "Logo tee M ×2, Tote bag". */
export type SaleItemsText = (saleId: string) => string

function paymentLine(sales: SaleWithShow[], money: (n: number) => string) {
  const cash = sales.reduce((n, s) => n + Number(s.cash_amount), 0)
  const upi = sales.reduce((n, s) => n + Number(s.upi_amount), 0)
  const card = sales.reduce((n, s) => n + Number(s.card_amount), 0)
  const online = sales.reduce((n, s) => n + Number(s.online_amount ?? 0), 0)
  return [cash && `${money(cash)} cash`, upi && `${money(upi)} UPI`, card && `${money(card)} card`, online && `${money(online)} online`].filter(Boolean).join(' · ') || 'No money taken'
}

/** Sales waiting for approval, one card per show. Approvers approve the whole show at once (one Finance entry). */
/** A kit whose stall was closed and is waiting for an approver. */
export interface ClosedKit { id: string; title: string; date: string | null; closedBy: string; money: number }

export function PendingApprovals({ sales, moves, members, accounts, canApprove, userId, closedKits = [], proofsBySale = {}, itemsText }: {
  sales: SaleWithShow[]
  moves: MerchMove[]
  members: Person[]
  accounts: AccountOption[]
  canApprove: boolean
  userId: string
  closedKits?: ClosedKit[]
  proofsBySale?: Record<string, string[]>
  itemsText: SaleItemsText
}) {
  const { money } = useMoney()
  const [approving, setApproving] = useState<SaleWithShow[] | null>(null)
  const groups = groupSalesByShow(sales.filter(s => s.status === 'pending'))
  if (!groups.length && !closedKits.length) return null

  return (
    <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
      <SectionLabel className="mb-1">Waiting for approval</SectionLabel>
      <p className="mb-3 text-xs text-gray-600">
        {canApprove ? 'Nothing goes into Finance until you approve it. Each show becomes one income entry.' : 'An admin or someone with the Merch role approves these before they go into Finance.'}
      </p>
      <div className="space-y-2">
        {closedKits.map(k => (
          <Link key={k.id} href={`/merch/kits/${k.id}`} className="flex flex-wrap items-center gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm hover:bg-brand-50">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-gray-900">
                {k.title}{k.date && <span className="font-normal text-gray-500"> · {formatDateDMY(k.date)}</span>}
              </span>
              <span className="block text-xs text-gray-500">Kit closed by {k.closedBy}</span>
            </span>
            <span className="text-sm font-bold tabular-nums text-gray-900">{money(k.money)}</span>
            <span className="text-xs font-bold text-brand-700">{canApprove ? 'Review' : 'Open'} →</span>
          </Link>
        ))}
        {groups.map(g => {
          const ids = new Set(g.sales.map(s => s.id))
          const total = g.sales.reduce((n, s) => n + saleTakings(s), 0)
          const date = groupDate(g.sales)
          return (
            <div key={g.showId ?? 'none'} className="rounded-xl bg-white px-3 py-2.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900">
                    {g.showId ? <Link href={`/shows/${g.showId}`} className="hover:underline">{groupTitle(g.sales)}</Link> : 'Not at a show'}
                    {date && <span className="font-normal text-gray-500"> · {formatDateDMY(date)}</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {unitsOf(moves, ids)} sold · {g.sales.length} sale{g.sales.length === 1 ? '' : 's'} · {paymentLine(g.sales, money)}
                  </p>
                </div>
                <p className="text-sm font-bold tabular-nums text-gray-900">{money(total)}</p>
                {canApprove && <Button size="sm" onClick={() => setApproving(g.sales)}><Check className="h-4 w-4" />Approve</Button>}
              </div>
              <SaleRows sales={g.sales} members={members} canApprove={canApprove} userId={userId} proofsBySale={proofsBySale} itemsText={itemsText} />
            </div>
          )
        })}
      </div>
      <ApproveModal sales={approving} onClose={() => setApproving(null)} members={members} accounts={accounts} />
    </div>
  )
}

function SaleRows({ sales, members, canApprove, userId, proofsBySale, itemsText }: { sales: SaleWithShow[]; members: Person[]; canApprove: boolean; userId: string; proofsBySale: Record<string, string[]>; itemsText: SaleItemsText }) {
  const { money } = useMoney()
  const router = useRouter()
  const toast = useToast()
  const nameOf = (id: string | null) => members.find(m => m.id === id)?.name ?? 'Someone'

  const act = async (s: SaleWithShow) => {
    if (canApprove) {
      const reason = prompt('Why is this sale being turned down? (The person who recorded it is told.)')
      if (reason === null) return
      const res = await rejectMerchSale(s.id, reason)
      if (res.error) { toast(res.error, 'error'); return }
      toast('Sale turned down and stock put back', 'success')
    } else {
      if (!confirm('Delete this sale? Its stock goes back.')) return
      const res = await deleteMerchSale(s.id)
      if (res.error) { toast(res.error, 'error'); return }
      toast('Sale deleted', 'success')
    }
    router.refresh()
  }

  return (
    <ul className="mt-2 space-y-1 border-t border-brand-100 pt-2">
      {sales.map(s => (
        <li key={s.id} className="flex items-center gap-2 text-xs text-gray-600">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-gray-900">
              {money(saleTakings(s))}{itemsText(s.id) && <span className="font-normal text-gray-700"> · {itemsText(s.id)}</span>}
              {s.sale_type === 'family' && <span className="ml-1.5 inline-block rounded-md bg-violet-100 px-1.5 py-0.5 align-middle text-[10px] font-extrabold text-violet-800 dark:bg-violet-500/20 dark:text-violet-200">Family, at cost</span>}
            </span>
            {s.mode === 'online' ? 'website order' : s.mode === 'order' ? 'offline order' : s.mode === 'count' ? 'count' : s.mode === 'manual' ? 'one-off sale' : 'stall'} · {s.mode === 'online' ? 'paid online' : `recorded by ${nameOf(s.created_by)}`}, money with {nameOf(s.held_by)}{s.notes ? ` · ${s.notes}` : ''}
          </span>
          <UpiProofLink paths={proofsBySale[s.id] ?? []} />
          {s.mode !== 'online' && s.mode !== 'order' && (canApprove || s.created_by === userId) && (
            <button type="button" onClick={() => act(s)} aria-label={canApprove ? 'Turn this sale down' : 'Delete this sale'} title={canApprove ? 'Turn down' : 'Delete'}
              className="rounded-md p-1 text-gray-500 hover:bg-brand-100 hover:text-gray-900">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

function ApproveModal({ sales, onClose, members, accounts }: { sales: SaleWithShow[] | null; onClose: () => void; members: Person[]; accounts: AccountOption[] }) {
  return (
    <Modal open={!!sales} onOpenChange={open => { if (!open) onClose() }} title="Approve merch takings" description="This adds one income entry to Finance and locks these sales.">
      {sales && <ApproveForm sales={sales} onDone={onClose} members={members} accounts={accounts} />}
    </Modal>
  )
}

function ApproveForm({ sales, onDone, members: everyone, accounts }: { sales: SaleWithShow[]; onDone: () => void; members: Person[]; accounts: AccountOption[] }) {
  const members = everyone.filter(m => !m.crew)
  const { money } = useMoney()
  const router = useRouter()
  const toast = useToast()
  const firstHolder = sales.find(s => s.held_by)?.held_by ?? ''
  const holders = new Set(sales.map(s => s.held_by).filter(Boolean))
  const [to, setTo] = useState(firstHolder && members.some(m => m.id === firstHolder) ? `m:${firstHolder}` : members[0] ? `m:${members[0].id}` : '')
  const [busy, setBusy] = useState(false)
  const total = sales.reduce((n, s) => n + saleTakings(s), 0)
  const [amount, setAmount] = useState(String(Math.round(total * 100) / 100))
  const value = Number(amount)
  const valid = amount.trim() !== '' && Number.isFinite(value) && value >= 0

  const approve = async () => {
    if (!valid) return
    setBusy(true)
    const res = await approveMerchSales(sales.map(s => s.id), to.startsWith('a:') ? { accountId: to.slice(2) } : { memberId: to.slice(2) }, value)
    setBusy(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast(value > 0 ? `${money(value)} added to Finance` : 'Approved', 'success')
    router.refresh()
    onDone()
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-gray-600">{groupTitle(sales)}</p>
        <p className="text-xs text-gray-500">{paymentLine(sales, money)}</p>
      </div>
      <AmountField id="approve-amount" label="Amount going into Finance" amount={amount} setAmount={setAmount} recorded={total} recordedLabel="recorded" />
      {value > 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="approve-to">Who has the money</Label>
          <Select id="approve-to" value={to} onChange={e => setTo(e.target.value)}>
            {members.map(m => <option key={m.id} value={`m:${m.id}`}>{m.name}</option>)}
            {accounts.map(a => <option key={a.id} value={`a:${a.id}`}>{a.name} (account)</option>)}
          </Select>
          {holders.size > 1 && <p className="text-xs text-amber-600">The money was with more than one person. It goes into Finance as one entry; move money in Finance if it needs splitting.</p>}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <ReasonButton onClick={approve} loading={busy} blocked={valid ? null : 'Enter an amount of 0 or more.'}>Approve</ReasonButton>
      </div>
    </div>
  )
}

/** Every sale, one row per show: what sold, what came in, and whether it's in Finance yet. */
export function SalesByShow({ sales, moves }: { sales: SaleWithShow[]; moves: MerchMove[] }) {
  const { money } = useMoney()
  const [query, setQuery] = useState('')
  const groups = groupSalesByShow(sales).filter(g => !query.trim() || groupTitle(g.sales).toLowerCase().includes(query.trim().toLowerCase()))

  if (!sales.length) {
    return <p className="py-6 text-center text-sm text-gray-500">No sales yet. Pack a kit for a show, or use <Link href="/merch?sell=1" className="font-semibold text-brand-400 hover:underline">Sell</Link> for sales outside a show.</p>
  }

  return (
    <div className="space-y-3">
      {sales.length > 6 && <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a show" aria-label="Find a show" />}
      <ul className="divide-y divide-brand-100 overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-sm">
        {groups.map(g => {
          const ids = new Set(g.sales.map(s => s.id))
          const pending = g.sales.filter(s => s.status === 'pending').length
          const date = groupDate(g.sales)
          return (
            <li key={g.showId ?? 'none'} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-gray-900">
                  {g.showId ? <Link href={`/shows/${g.showId}`} className="hover:underline">{groupTitle(g.sales)}</Link> : 'Not at a show'}
                </p>
                <p className="text-xs text-gray-500">{date ? `${formatDateDMY(date)} · ` : ''}{unitsOf(moves, ids)} sold · {paymentLine(g.sales, money)}</p>
              </div>
              <p className="text-sm font-bold tabular-nums text-gray-900">{money(g.sales.reduce((n, s) => n + saleTakings(s), 0))}</p>
              <StatusPill tone={pending ? 'amber' : 'green'}>{pending ? `${pending} waiting` : 'In Finance'}</StatusPill>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
