'use client'

import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'
import type { OrderCustomer } from '@/lib/merch-orders'

/** Who an offline order is for and where it goes. Used when adding one and when fixing its details. */
export function CustomerFields({ value, onChange }: { value: OrderCustomer; onChange: (c: OrderCustomer) => void }) {
  const field = (key: keyof OrderCustomer, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`order-${key}`}>{label}</Label>
      <Input id={`order-${key}`} value={value[key]} onChange={e => onChange({ ...value, [key]: e.target.value })} autoComplete="off" {...props} />
    </div>
  )
  return (
    <div className="space-y-3">
      {field('name', 'Name')}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('phone', 'Phone', { type: 'tel', inputMode: 'tel' })}
        {field('email', 'Email', { type: 'email', inputMode: 'email' })}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="order-address">Address</Label>
        <Textarea id="order-address" rows={2} value={value.address} onChange={e => onChange({ ...value, address: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {field('city', 'City')}
        {field('pincode', 'Pincode', { inputMode: 'numeric' })}
        <div className="col-span-2 sm:col-span-1">{field('state', 'State')}</div>
      </div>
    </div>
  )
}
