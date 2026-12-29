'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Minus } from 'lucide-react'
import { SegmentedTabs } from '@/components/ui/Chip'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { ReasonButton } from '@/components/ui/ReasonButton'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { cn } from '@/lib/utils'
import { atHome, expectedTotal, outInKits, statsByVariant, variantPrice, type MerchItem, type MerchKit, type MerchKitLine, type MerchMove, type MerchVariant } from '@/lib/merch'
import { EMPTY_CUSTOMER, orderProblem, type OrderMethod, type OrderPayment } from '@/lib/merch-orders'
import { addOfflineOrder } from '@/actions/merch-orders'
import { CustomerFields } from './CustomerFields'
import { ItemHeading } from './ItemHeading'
import { OrderPaymentFields } from './OrderPayment'
import type { Person } from './MerchSales'
import { uploadProofs, type PickedProof } from './UpiProof'

/** An order taken offline that needs shipping: what they're getting, where it goes, and whether it's paid. */
export function OrderForm({ items, variants, moves, kits, kitLines, members, userId, workspaceId }: {
  items: MerchItem[]
  variants: MerchVariant[]
  moves: MerchMove[]
  /** What's packed for shows isn't here to ship. */
  kits: MerchKit[]
  kitLines: MerchKitLine[]
  members: Person[]
  userId: string
  workspaceId: string
}) {
  const { money, symbol } = useMoney()
  const router = useRouter()
  const toast = useToast()
  const [key] = useState(() => crypto.randomUUID())
  const [cart, setCart] = useState<Record<string, number>>({})
  const [customer, setCustomer] = useState(EMPTY_CUSTOMER)
  const [payment, setPayment] = useState<OrderPayment>('paid')
  const [method, setMethod] = useState<OrderMethod>('cash')
  const [heldBy, setHeldBy] = useState(userId)
  const [proofs, setProofs] = useState<PickedProof[]>([])
  const [amount, setAmount] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const stats = useMemo(() => statsByVariant(moves), [moves])
  const out = useMemo(() => outInKits(kits, kitLines, moves), [kits, kitLines, moves])
  const priceOf = (v: MerchVariant) => variantPrice(items.find(i => i.id === v.item_id) ?? { price: 0 }, v)
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([variantId, qty]) => ({ variantId, qty }))
  const listed = expectedTotal(lines.map(l => ({ qty: l.qty, price: priceOf(variants.find(v => v.id === l.variantId)!) })))
  const total = payment === 'giveaway' ? 0 : amount === null ? listed : Number(amount || 0)
  const short = lines.some(l => l.qty > atHome(stats, out, l.variantId))
  const add = (id: string, d: number) => setCart(c => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }))
  const sellable = items.filter(i => variants.some(v => v.item_id === i.id))

  const save = async () => {
    setBusy(true)
    const up = payment === 'paid' && method === 'upi' ? await uploadProofs(workspaceId, userId, proofs) : { paths: [] as string[] }
    if (up.error) { setBusy(false); toast(up.error, 'error'); return }
    const res = await addOfflineOrder({ key, customer, lines, total, payment, method, heldBy, proofPaths: up.paths })
    if (res.error) { setBusy(false); toast(res.error, 'error'); return }
    toast(payment === 'paid' ? 'Order added. Its money is waiting for approval.' : 'Order added.', 'success')
    router.push('/merch?tab=orders')
  }

  return (
    <div className="max-w-2xl pb-10">
      <Link href="/merch?tab=orders" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-gray-500 hover:text-gray-700"><ChevronLeft className="h-4 w-4" /> Orders</Link>
      <h1 className="mb-1 text-3xl font-bold text-gray-900">Add an order</h1>
      <p className="mb-5 text-sm text-gray-500">For merch someone asked for offline that you’ll ship. Stock comes off straight away.</p>

      {sellable.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-brand-200 px-6 py-10 text-center text-sm text-gray-500">
          Add merch items first. <Link href="/merch" className="font-semibold text-brand-400 hover:underline">Go to Merch</Link>
        </p>
      ) : (
        <div className="space-y-6">
          <section>
            <SectionLabel className="mb-2">What they’re getting</SectionLabel>
            <div className="space-y-4">
              {sellable.map(item => (
                <div key={item.id}>
                  <ItemHeading name={item.name} image={item.image_url} />
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {variants.filter(v => v.item_id === item.id).map(v => {
                      const n = cart[v.id] ?? 0
                      const left = atHome(stats, out, v.id) - n
                      return (
                        <div key={v.id} className="relative">
                          <button type="button" onClick={() => add(v.id, 1)} aria-label={`Add ${item.name} ${v.label}, ${left} left`}
                            className={cn('w-full rounded-xl border px-2 py-3 text-center transition-colors active:scale-[0.97]', n ? 'border-brand-400 bg-brand-100' : 'border-brand-200 bg-white hover:bg-brand-50')}>
                            <span className="block truncate text-sm font-bold text-gray-900">{v.label}{n > 0 && ` × ${n}`}</span>
                            <span className="block truncate text-xs text-gray-500">{money(priceOf(v))}</span>
                            <span className={cn('block truncate text-[11px]', left < 0 ? 'font-semibold text-red-700' : 'text-gray-500')}>{left < 0 ? `${-left} short` : `${left} left`}</span>
                          </button>
                          {n > 0 && (
                            <button type="button" onClick={() => add(v.id, -1)} aria-label={`One less ${item.name} ${v.label}`}
                              className="absolute -right-2 -top-2 rounded-full bg-gray-900 p-1.5 text-white shadow"><Minus className="h-3.5 w-3.5" /></button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
            {short && <p className="mt-2 text-xs font-semibold text-amber-600">There isn’t enough at home for this. You can still add it, and ship after a restock or once a show’s kit is back.</p>}
          </section>

          <section>
            <SectionLabel className="mb-2">Who it’s for</SectionLabel>
            <CustomerFields value={customer} onChange={setCustomer} />
          </section>

          <section className="space-y-3">
            <SectionLabel>Payment</SectionLabel>
            <SegmentedTabs className="[&>button]:px-1 [&>button]:leading-tight" value={payment} onChange={setPayment} tabs={[{ value: 'paid', label: 'Paid' }, { value: 'unpaid', label: 'Not paid yet' }, { value: 'giveaway', label: 'Giveaway' }]} />
            {payment !== 'giveaway' && (
              <div className="space-y-1.5">
                <Label htmlFor="order-total">{payment === 'paid' ? 'Amount paid' : 'Amount to collect'} ({symbol})</Label>
                <Input id="order-total" type="number" inputMode="decimal" min={0} step="0.01" value={amount ?? String(listed)} onChange={e => setAmount(e.target.value)} />
                <p className="text-xs text-gray-500">{total === listed || !lines.length ? 'Change it to add postage or give a discount.' : total > listed ? `${money(total - listed)} over the list price` : `${money(listed - total)} discount`}</p>
              </div>
            )}
            {payment === 'paid' && <OrderPaymentFields method={method} setMethod={setMethod} heldBy={heldBy} setHeldBy={setHeldBy} members={members} proofs={proofs} setProofs={setProofs} />}
            {payment === 'unpaid' && <p className="text-xs text-gray-500">Mark it paid from Orders when the money comes in. Nothing goes for approval until then.</p>}
          </section>

          <ReasonButton className="w-full" onClick={save} loading={busy} blocked={orderProblem({ customer, lines, total, payment, method }, proofs.length)}>
            Add order{total > 0 ? ` · ${money(total)}` : ''}
          </ReasonButton>
        </div>
      )}
    </div>
  )
}
