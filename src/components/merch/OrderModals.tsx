'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Modal } from '@/components/ui/Modal'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { Select, SELECT_BOX } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { orderRef } from '@/lib/copy'
import { CARRIERS, carrierFrom, customerProblem, emailNote, EMPTY_CUSTOMER, trackingHint, type EmailOutcome, type OrderMethod } from '@/lib/merch-orders'
import { changesFrom, changesProblem } from '@/lib/merch-order-edit'
import { stagesOn } from '@/lib/merch-order-stages'
import { cancelOnlineOrder, shipOnlineOrder } from '@/actions/merch-online'
import { cancelOfflineOrder, markOfflineOrderPaid, shipOfflineOrder, updateMerchOrder, updateOfflineOrder } from '@/actions/merch-orders'
import { CustomerFields } from './CustomerFields'
import { OrderPaymentFields } from './OrderPayment'
import { isOffline, subtitleOf, type Order } from './OrderSheet'
import type { Person } from './MerchSales'
import { proofMissing, uploadProofs, type PickedProof } from './UpiProof'

export function ShipModal({ order, onClose }: { order: Order | null; onClose: () => void }) {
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
          <Select className={SELECT_BOX} id="ship-carrier" value={carrier} onChange={e => setCarrier(e.target.value)}>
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

export function CancelModal({ order, onClose }: { order: Order | null; onClose: () => void }) {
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

export function PayModal({ order, members, userId, workspaceId, onClose }: { order: Order; members: Person[]; userId: string; workspaceId: string; onClose: () => void }) {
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

/** Fixes an order's details at any stage. Before the order stages SQL has been run, only unsent hand-added orders can be. */
export function EditModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const toast = useToast()
  const router = useRouter()
  const full = stagesOn(order)
  const [customer, setCustomer] = useState({
    ...EMPTY_CUSTOMER, name: order.customer_name, phone: order.phone ?? '', email: order.email ?? '',
    address: order.address ?? '', city: order.city ?? '', state: order.state ?? '', pincode: order.pincode ?? '',
  })
  const [carrier, setCarrier] = useState(order.carrier ?? '')
  const [tracking, setTracking] = useState(order.tracking_number ?? '')
  const [notes, setNotes] = useState(order.notes ?? '')
  const [pending, setPending] = useState(false)

  const { name, ...contact } = customer
  const changes = changesFrom(order, { customer_name: name, ...contact, carrier, tracking_number: tracking, notes })

  async function submit() {
    if (full && Object.keys(changes).length === 0) { onClose(); return }
    setPending(true)
    const res = full ? await updateMerchOrder(order.id, changes) : await updateOfflineOrder(order.id, customer)
    setPending(false)
    if (res.error) { toast(res.error, 'error'); return }
    toast('Details saved', 'success')
    onClose()
    router.refresh()
  }

  return (
    <Modal open onOpenChange={open => { if (!open) onClose() }} title="Edit details" description={`#${orderRef(order.website_order_id)}. Items and amounts can’t be changed here, because they set your stock and Finance.`} className="max-w-[520px] rounded-2xl">
      <div className="space-y-4">
        <CustomerFields value={customer} onChange={setCustomer} />
        {full && order.shipped_at && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="edit-carrier">Courier</Label>
              <Select className={SELECT_BOX} id="edit-carrier" value={carrier} onChange={e => setCarrier(e.target.value)}>
                <option value="">Not noted</option>
                {CARRIERS.map(c => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-tracking">Tracking number</Label>
              <Input id="edit-tracking" value={tracking} onChange={e => setTracking(e.target.value)} autoComplete="off" />
            </div>
          </div>
        )}
        {full && (
          <div className="space-y-1.5">
            <Label htmlFor="edit-notes">Notes</Label>
            <Textarea id="edit-notes" rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Only your band sees this." />
          </div>
        )}
        {full && !isOffline(order) && <p className="text-xs text-gray-500">This changes Riggly’s copy. The website keeps what the customer typed, and they aren’t emailed.</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Back</Button>
          <ReasonButton onClick={submit} loading={pending} blocked={full ? changesProblem(changes) : customerProblem(customer)}>Save</ReasonButton>
        </div>
      </div>
    </Modal>
  )
}
