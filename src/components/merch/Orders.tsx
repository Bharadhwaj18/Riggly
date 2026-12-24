'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Mail, MapPin, Pencil, Phone, Plus, Trash2, Truck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { CopyButton, CopyText } from '@/components/ui/Copy'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Modal } from '@/components/ui/Modal'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { StatusPill, type PillTone } from '@/components/ui/StatusPill'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { formatDateDMY } from '@/lib/dates'
import { orderDetails, orderRef, phoneForCopy, shippingLabel } from '@/lib/copy'
import { CARRIERS, carrierFrom, customerProblem, deleteOrderBlocked, deleteOrderNote, emailNote, EMPTY_CUSTOMER, trackingHint, type EmailOutcome, type OrderMethod } from '@/lib/merch-orders'
import { cancelOnlineOrder, shipOnlineOrder } from '@/actions/merch-online'
import { cancelOfflineOrder, deleteMerchOrder, markOfflineOrderPaid, shipOfflineOrder, updateOfflineOrder } from '@/actions/merch-orders'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { CustomerFields } from './CustomerFields'
import { OrderPaymentFields } from './OrderPayment'
import type { Person } from './MerchSales'
import { proofMissing, UpiProofLink, uploadProofs, type PickedProof } from './UpiProof'
import type { Database } from '@/types/database'

export type Order = Database['public']['Tables']['merch_online_orders']['Row']
type Line = { variant_id: string; item: string | null; label: string | null; qty: number; price: number | null }
type Filter = 'paid' | 'unpaid' | 'shipped' | 'cancelled' | 'all'

const STATUS: Record<string, { tone: PillTone; label: string }> = {
  paid: { tone: 'amber', label: 'To ship' },
  shipped: { tone: 'green', label: 'Shipped' },
  cancelled: { tone: 'gray', label: 'Cancelled' },
}

const linesOf = (o: Order): Line[] => (Array.isArray(o.lines) ? (o.lines as unknown as Line[]) : [])
const dayOf = (iso: string) => formatDateDMY(iso.slice(0, 10))

const isOffline = (o: Order) => o.source === 'offline'
const isUnpaid = (o: Order) => o.payment === 'unpaid' && o.status !== 'cancelled'
const subtitleOf = (o: Order) => `${o.customer_name} · #${orderRef(o.website_order_id)}`

/** Where an order came from and how its money stands. */
function originOf(o: Order): string {
  if (!isOffline(o)) return `website · paid ${o.paid_at ? dayOf(o.paid_at) : ''}`
  if (o.payment === 'giveaway') return `giveaway · ${dayOf(o.created_at)}`
  return `offline · ${o.payment === 'paid' && o.paid_at ? `paid ${dayOf(o.paid_at)}` : `added ${dayOf(o.created_at)}`}`
}

/** Every order to ship, from the band website or taken offline: who gets what, where it goes, and shipping, cancelling or deleting it. */
export function Orders({ orders, canAct, members, userId, workspaceId, proofsBySale }: {
  orders: Order[]
  canAct: boolean
  members: Person[]
  userId: string
  workspaceId: string
  proofsBySale: Record<string, string[]>
}) {
  const { money } = useMoney()
  const toast = useToast()
  const router = useRouter()
  const [deleting, setDeleting] = useState<string | null>(null)
  const toShip = orders.filter(o => o.status === 'paid').length
  const unpaid = orders.filter(isUnpaid).length
  const [filter, setFilter] = useState<Filter>(toShip ? 'paid' : 'all')
  const [shipping, setShipping] = useState<Order | null>(null)
  const [cancelling, setCancelling] = useState<Order | null>(null)
  const [paying, setPaying] = useState<Order | null>(null)
  const [editing, setEditing] = useState<Order | null>(null)
  const shown = filter === 'all' ? orders : filter === 'unpaid' ? orders.filter(isUnpaid) : orders.filter(o => o.status === filter)
  const addButton = canAct && <Button size="sm" asChild><Link href="/merch/orders/new"><Plus className="h-4 w-4" />Add an order</Link></Button>

  async function remove(o: Order) {
    if (!window.confirm(`Delete ${o.customer_name}’s order? ${deleteOrderNote(o)}`)) return
    setDeleting(o.id)
    const res = await deleteMerchOrder(o.id)
    setDeleting(null)
    if (res.error) { toast(res.error, 'error'); return }
    toast(res.moneyRemoved ? 'Order deleted. Its money was taken out of Finance.' : 'Order deleted', 'success')
    router.refresh()
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p className="text-sm text-gray-500">No orders yet. Add the ones people ask you for, and any from the band website show up here too.</p>
        {addButton}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {addButton}
      <div className="flex flex-wrap gap-2">
        <Chip active={filter === 'paid'} onClick={() => setFilter('paid')}>To ship ({toShip})</Chip>
        {(unpaid > 0 || filter === 'unpaid') && <Chip active={filter === 'unpaid'} onClick={() => setFilter('unpaid')}>Not paid ({unpaid})</Chip>}
        <Chip active={filter === 'shipped'} onClick={() => setFilter('shipped')}>Shipped</Chip>
        <Chip active={filter === 'cancelled'} onClick={() => setFilter('cancelled')}>Cancelled</Chip>
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All ({orders.length})</Chip>
      </div>
      {filter === 'paid' && shown.length > 1 && (
        <CopyButton value={shown.map(shippingLabel).join('\n\n')} label={`Copy all ${shown.length} addresses`} />
      )}
      {shown.length === 0 && <p className="py-6 text-center text-sm text-gray-500">Nothing here.</p>}
      <ul className="space-y-3">
        {shown.map(o => {
          const pill = STATUS[o.status] ?? STATUS.paid
          return (
            <li key={o.id} className="rounded-2xl border border-brand-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <CopyText value={o.customer_name} what="Name" className="font-semibold text-gray-900" />
                  <p className="text-xs text-gray-500"><CopyText value={orderRef(o.website_order_id)} what="Order number">#{orderRef(o.website_order_id)}</CopyText> · {originOf(o)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-bold tabular-nums text-gray-900">{o.payment === 'giveaway' ? 'Free' : money(Number(o.total))}</span>
                  <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
                  {isUnpaid(o) && <StatusPill tone="red">Not paid</StatusPill>}
                </div>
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
                {o.sale_id && isOffline(o) && <UpiProofLink paths={proofsBySale[o.sale_id] ?? []} />}
                {o.status === 'shipped' && (
                  <div className="flex items-center gap-2.5">
                    <Truck className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0">Shipped {o.shipped_at ? dayOf(o.shipped_at) : ''}{o.tracking_number && <> · <CopyText value={o.tracking_number} what="Tracking number">tracking {o.tracking_number}</CopyText></>}</span>
                  </div>
                )}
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
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.status === 'paid' && <Button size="sm" onClick={() => setShipping(o)}><Truck className="h-4 w-4" />Mark shipped</Button>}
                  {isUnpaid(o) && <Button size="sm" variant={o.status === 'paid' ? 'secondary' : 'primary'} onClick={() => setPaying(o)}>Mark paid</Button>}
                  {isOffline(o) && o.status === 'paid' && <Button size="sm" variant="secondary" onClick={() => setEditing(o)}><Pencil className="h-4 w-4" />Edit details</Button>}
                  {o.status !== 'cancelled' && <Button size="sm" variant="secondary" onClick={() => setCancelling(o)}>Cancel order</Button>}
                  <ReasonButton size="sm" variant="ghost" className="ml-auto text-red-700" aria-label="Delete order" title="Delete order" blocked={deleteOrderBlocked(o)} loading={deleting === o.id} onClick={() => remove(o)}><Trash2 className="h-4 w-4" />{o.status === 'cancelled' && 'Delete'}</ReasonButton>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <ShipModal order={shipping} onClose={() => setShipping(null)} />
      <CancelModal order={cancelling} onClose={() => setCancelling(null)} />
      {paying && <PayModal key={paying.id} order={paying} members={members} userId={userId} workspaceId={workspaceId} onClose={() => setPaying(null)} />}
      {editing && <EditModal key={editing.id} order={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function ShipModal({ order, onClose }: { order: Order | null; onClose: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const [tracking, setTracking] = useState('')
  const [carrier, setCarrier] = useState<string>(CARRIERS[0])
  const [pending, setPending] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!order) return
    const offline = isOffline(order)
    if (!offline && !tracking.trim()) { toast('Add the tracking number.', 'info'); return }
    setPending(true)
    const res: { error?: string; email?: EmailOutcome; refundInFinance?: boolean } = offline ? await shipOfflineOrder(order.id, tracking, carrier) : await shipOnlineOrder(order.id, tracking, carrier)
    setPending(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast(`Marked shipped. ${offline ? emailNote(res.email) : 'The customer has been emailed the tracking number.'}`, 'success')
    setTracking('')
    onClose()
    router.refresh()
  }

  return (
    <Modal open={!!order} onOpenChange={open => { if (!open) onClose() }} title="Mark shipped" description={order ? subtitleOf(order) : undefined} className="max-w-[440px] rounded-2xl">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="ship-carrier">Shipped with</Label>
          <Select id="ship-carrier" value={carrier} onChange={e => setCarrier(e.target.value)}>
            {CARRIERS.map(name => <option key={name} value={name}>{name}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="ship-tracking">{carrierFrom(carrier)} tracking number{order && isOffline(order) ? ' (optional)' : ''}</Label>
          <Input id="ship-tracking" value={tracking} onChange={e => setTracking(e.target.value)} placeholder={trackingHint(carrierFrom(carrier))} autoFocus />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Back</Button>
          <Button type="submit" loading={pending}>Mark shipped</Button>
        </div>
      </form>
    </Modal>
  )
}

function CancelModal({ order, onClose }: { order: Order | null; onClose: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!order) return
    if (!reason.trim()) { toast('Say why it’s being cancelled. The customer sees this.', 'info'); return }
    setPending(true)
    const res: { error?: string; email?: EmailOutcome; refundInFinance?: boolean } = isOffline(order) ? await cancelOfflineOrder(order.id, reason) : await cancelOnlineOrder(order.id, reason)
    setPending(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast(res.refundInFinance
      ? 'Cancelled and stock put back. The money was already approved, so take the refund off in Finance.'
      : `Cancelled and stock put back. ${isOffline(order) ? emailNote(res.email) : 'The customer has been emailed.'}`, 'success')
    setReason('')
    onClose()
    router.refresh()
  }

  return (
    <Modal open={!!order} onOpenChange={open => { if (!open) onClose() }} title="Cancel this order?" description={order ? subtitleOf(order) : undefined} className="max-w-[440px] rounded-2xl">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600">{!order || !isOffline(order) ? 'The stock goes back and the customer gets an email. Refund the money from the PhonePe dashboard yourself: Riggly and the website don’t send refunds.' : order.payment === 'paid' ? 'The stock goes back. Give the customer their money back yourself: Riggly doesn’t send refunds.' : 'The stock goes back.'}</p>
        <div>
          <Label htmlFor="cancel-reason">Why (the customer sees this)</Label>
          <Textarea id="cancel-reason" value={reason} onChange={e => setReason(e.target.value)} rows={3} placeholder="e.g. That size sold out at a show." />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Keep it</Button>
          <Button type="submit" loading={pending}>Cancel order</Button>
        </div>
      </form>
    </Modal>
  )
}

function PayModal({ order, members, userId, workspaceId, onClose }: { order: Order; members: Person[]; userId: string; workspaceId: string; onClose: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const { money } = useMoney()
  const [method, setMethod] = useState<OrderMethod>('cash')
  const [heldBy, setHeldBy] = useState(userId)
  const [proofs, setProofs] = useState<PickedProof[]>([])
  const [pending, setPending] = useState(false)

  async function submit() {
    setPending(true)
    const up = method === 'upi' ? await uploadProofs(workspaceId, userId, proofs) : { paths: [] as string[] }
    const res = up.error ? { error: up.error } : await markOfflineOrderPaid(order.id, method, heldBy, up.paths)
    setPending(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast('Marked paid. The money is waiting for approval.', 'success')
    onClose()
    router.refresh()
  }

  return (
    <Modal open onOpenChange={open => { if (!open) onClose() }} title={`${money(Number(order.total))} paid`} description={subtitleOf(order)} className="max-w-[440px] rounded-2xl">
      <div className="space-y-4">
        <OrderPaymentFields method={method} setMethod={setMethod} heldBy={heldBy} setHeldBy={setHeldBy} members={members} proofs={proofs} setProofs={setProofs} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Back</Button>
          <ReasonButton onClick={submit} loading={pending} blocked={method === 'upi' ? proofMissing(Number(order.total), proofs) : null}>Mark paid</ReasonButton>
        </div>
      </div>
    </Modal>
  )
}

function EditModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const [customer, setCustomer] = useState({
    ...EMPTY_CUSTOMER, name: order.customer_name, phone: order.phone ?? '', email: order.email ?? '',
    address: order.address ?? '', city: order.city ?? '', state: order.state ?? '', pincode: order.pincode ?? '',
  })
  const [pending, setPending] = useState(false)

  async function submit() {
    setPending(true)
    const res = await updateOfflineOrder(order.id, customer)
    setPending(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast('Details saved', 'success')
    onClose()
    router.refresh()
  }

  return (
    <Modal open onOpenChange={open => { if (!open) onClose() }} title="Edit details" description={`#${orderRef(order.website_order_id)}. To change the items, cancel it and add it again.`} className="max-w-[520px] rounded-2xl">
      <div className="space-y-4">
        <CustomerFields value={customer} onChange={setCustomer} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Back</Button>
          <ReasonButton onClick={submit} loading={pending} blocked={customerProblem(customer)}>Save</ReasonButton>
        </div>
      </div>
    </Modal>
  )
}
