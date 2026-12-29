'use client'

import { AlertTriangle, ArrowLeft, Mail, MapPin, Pencil, Phone, Trash2, Truck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { CopyButton, CopyText } from '@/components/ui/Copy'
import { Modal } from '@/components/ui/Modal'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { StatusPill, type PillTone } from '@/components/ui/StatusPill'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { formatDateDMY } from '@/lib/dates'
import { orderDetails, orderRef, phoneForCopy, shippingLabel } from '@/lib/copy'
import { deleteOrderBlocked } from '@/lib/merch-orders'
import { backStep, indiaDay, isStage, nextStep, STAGE_LABELS, stagesOn, type Step } from '@/lib/merch-order-stages'
import { UpiProofLink } from './UpiProof'
import type { Database } from '@/types/database'

export type Order = Database['public']['Tables']['merch_online_orders']['Row']
type Line = { variant_id: string; item: string | null; label: string | null; qty: number; price: number | null }

export const linesOf = (o: Order): Line[] => (Array.isArray(o.lines) ? (o.lines as unknown as Line[]) : [])
const dayOf = (iso: string) => formatDateDMY(indiaDay(iso))

export const isOffline = (o: Order) => o.source === 'offline'
export const isUnpaid = (o: Order) => o.payment === 'unpaid' && o.status !== 'cancelled'
export const subtitleOf = (o: Order) => `${o.customer_name} · #${orderRef(o.website_order_id)}`

/** Where an order came from and how its money stands. */
export function originOf(o: Order): string {
  if (!isOffline(o)) return `website · paid ${o.paid_at ? dayOf(o.paid_at) : ''}`
  if (o.payment === 'giveaway') return `giveaway · ${dayOf(o.created_at)}`
  return `added by hand · ${o.payment === 'paid' && o.paid_at ? `paid ${dayOf(o.paid_at)}` : dayOf(o.created_at)}`
}

const STAGE_TONES: Record<string, PillTone> = { paid: 'amber', packed: 'amber', shipped: 'green', delivered: 'green' }
export const StagePill = ({ status }: { status: string }) => (
  <StatusPill tone={STAGE_TONES[status] ?? 'gray'}>{isStage(status) ? STAGE_LABELS[status] : 'Cancelled'}</StatusPill>
)

export interface OrderActions {
  busy: string | null
  next: (o: Order, step: Step) => void
  back: (o: Order) => void
  pay: (o: Order) => void
  edit: (o: Order) => void
  cancel: (o: Order) => void
  remove: (o: Order) => void
}

/** Everything about one order, and everything that can be done with it. */
export function OrderSheet({ order: o, canAct, actions, proofs, onClose }: { order: Order; canAct: boolean; actions: OrderActions; proofs: string[]; onClose: () => void }) {
  const { money } = useMoney()
  const step = nextStep(o)
  const back = backStep(o)
  return (
    <Modal open onOpenChange={open => { if (!open) onClose() }} title={o.customer_name} description={`#${orderRef(o.website_order_id)} · ${originOf(o)}`} className="max-w-[520px] rounded-2xl">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-lg font-bold tabular-nums text-gray-900">{o.payment === 'giveaway' ? 'Free' : money(Number(o.total))}</span>
        {isUnpaid(o) && <StatusPill tone="red">Not paid</StatusPill>}
        <StagePill status={o.status} />
      </div>

        <ul className="mt-2 space-y-0.5 text-sm text-gray-800">
          {linesOf(o).map((l, i) => (
            <li key={i} className="flex gap-2">
              <span className="min-w-0 flex-1 break-words">{l.item ?? 'Item'}{l.label ? ` · ${l.label}` : ''}</span>
              <span className="shrink-0 tabular-nums text-gray-500">× {l.qty}</span>
            </li>
          ))}
        </ul>

        <div className="mt-3 space-y-1 text-xs text-gray-600">
          {(o.address || o.city || o.state || o.pincode) && (
            <div className="flex gap-2.5">
              <MapPin className="mt-1.5 h-3.5 w-3.5 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-wrap gap-x-3">
                {o.address && <span className="w-full"><CopyText value={o.address} what="Address" /></span>}
                {o.city && <CopyText value={o.city} what="City" />}
                {o.state && <CopyText value={o.state} what="State" />}
                {o.pincode && <CopyText value={o.pincode} what="Pincode" />}
              </div>
            </div>
          )}
          {o.phone && (
            <div className="flex items-center gap-2.5">
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1"><CopyText value={phoneForCopy(o.phone)} what="Phone number">{o.phone}</CopyText></span>
              <a className="shrink-0 px-1 py-1 font-bold text-brand-600 hover:underline" href={`tel:${o.phone}`}>Call</a>
            </div>
          )}
          {o.email && (
            <div className="flex items-center gap-2.5">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1"><CopyText value={o.email} what="Email" /></span>
              <a className="shrink-0 px-1 py-1 font-bold text-brand-600 hover:underline" href={`mailto:${o.email}`}>Email</a>
            </div>
          )}
          {o.payment_ref && <CopyText value={o.payment_ref} what="Payment reference">PhonePe payment {o.payment_ref}</CopyText>}
          {o.sale_id && isOffline(o) && <UpiProofLink paths={proofs} />}
          {o.packed_at && <p>Packed {dayOf(o.packed_at)}</p>}
          {o.shipped_at && (
            <div className="flex items-center gap-2.5">
              <Truck className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0">Shipped {dayOf(o.shipped_at)}{o.carrier && ` with ${o.carrier}`}{o.tracking_number && <> · <CopyText value={o.tracking_number} what="Tracking number">tracking {o.tracking_number}</CopyText></>}</span>
            </div>
          )}
          {o.delivered_at && <p>Delivered {dayOf(o.delivered_at)}</p>}
          {o.notes && <p className="whitespace-pre-line break-words text-gray-800">Note: {o.notes}</p>}
          {o.status === 'cancelled' && <p className="flex gap-1.5"><XCircle className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 break-words">Cancelled {o.cancelled_at ? dayOf(o.cancelled_at) : ''}{o.cancel_reason ? ` · ${o.cancel_reason}` : ''}</span></p>}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton value={shippingLabel(o)} label="Copy for shipping" />
          <CopyButton value={orderDetails(o, linesOf(o))} label="Copy all" />
        </div>

        {o.stock_short && o.status !== 'cancelled' && (
          <p className="mt-3 flex gap-1.5 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{isOffline(o) ? 'There wasn’t enough of this in stock when the order was added. Check the box before shipping.' : 'Riggly didn’t have enough of this left when it was paid for. Check the box before shipping, or cancel and refund.'}</span>
          </p>
        )}
        {o.refund_in_finance && (
          <p className="mt-3 flex gap-1.5 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>The money for this order was already approved. Take the refund off in Finance once it’s paid back.</span>
          </p>
        )}

        {canAct && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-brand-200 pt-4">
            {step && <Button size="sm" loading={actions.busy === o.id} onClick={() => actions.next(o, step)}>{step.label}</Button>}
            {isUnpaid(o) && <Button size="sm" variant="secondary" onClick={() => actions.pay(o)}>Mark paid</Button>}
            {(stagesOn(o) || (isOffline(o) && o.status === 'paid')) && <Button size="sm" variant="secondary" onClick={() => actions.edit(o)}><Pencil className="h-4 w-4" />Edit details</Button>}
            {back && <Button size="sm" variant="secondary" disabled={actions.busy === o.id} onClick={() => actions.back(o)}><ArrowLeft className="h-4 w-4" />Back to {STAGE_LABELS[back].toLowerCase()}</Button>}
            {o.status !== 'cancelled' && <Button size="sm" variant="secondary" onClick={() => actions.cancel(o)}>Cancel order</Button>}
            <ReasonButton size="sm" variant="ghost" className="text-red-700" blocked={deleteOrderBlocked(o)} loading={actions.busy === o.id} onClick={() => actions.remove(o)}><Trash2 className="h-4 w-4" />Delete</ReasonButton>
          </div>
        )}
    </Modal>
  )
}
