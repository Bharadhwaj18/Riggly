'use client'

import { Label } from '@/components/ui/Label'
import { Select, SELECT_BOX } from '@/components/ui/Select'
import { Chip } from '@/components/ui/Chip'
import type { OrderMethod } from '@/lib/merch-orders'
import type { Person } from './MerchSales'
import { UpiProofPicker, type PickedProof } from './UpiProof'

const METHODS: { value: OrderMethod; label: string }[] = [{ value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }]

/** How an offline order was paid, who has the money, and the UPI photo. */
export function OrderPaymentFields({ method, setMethod, heldBy, setHeldBy, members, proofs, setProofs }: {
  method: OrderMethod
  setMethod: (m: OrderMethod) => void
  heldBy: string
  setHeldBy: (id: string) => void
  members: Person[]
  proofs: PickedProof[]
  setProofs: (p: PickedProof[]) => void
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="How they paid">
        {METHODS.map(m => <Chip key={m.value} active={method === m.value} onClick={() => setMethod(m.value)}>{m.label}</Chip>)}
      </div>
      {method === 'upi' && <UpiProofPicker proofs={proofs} onChange={setProofs} />}
      <div className="space-y-1.5">
        <Label htmlFor="order-held">Money with</Label>
        <Select className={SELECT_BOX} id="order-held" value={heldBy} onChange={e => setHeldBy(e.target.value)}>
          {members.filter(m => !m.crew).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
      </div>
    </div>
  )
}
