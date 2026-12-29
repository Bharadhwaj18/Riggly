'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { CopyButton } from '@/components/ui/Copy'
import { StatusPill } from '@/components/ui/StatusPill'
import { useToast } from '@/components/ui/Toaster'
import { useMoney } from '@/components/finance/FinanceSettingsContext'
import { orderRef, shippingLabel } from '@/lib/copy'
import { cn } from '@/lib/utils'
import type { AllOrderRow } from '@/lib/merch-all-orders'
import { deleteOrderNote } from '@/lib/merch-orders'
import { backStep, indiaDay, nextStep, onBoard, ORDER_STAGES, STAGE_LABELS, stagesOn, type OrderStage, type Step } from '@/lib/merch-order-stages'
import { deleteMerchOrder, moveMerchOrder } from '@/actions/merch-orders'
import { AllOrders } from './AllOrders'
import { CancelModal, EditModal, PayModal, ShipModal } from './OrderModals'
import { isUnpaid, linesOf, originOf, OrderSheet, type Order, type OrderActions } from './OrderSheet'
import type { Person } from './MerchSales'

export type { Order } from './OrderSheet'

type Doing = { what: 'ship' | 'cancel' | 'pay' | 'edit'; id: string }

/** Orders to pack and send as tickets that move through four stages, and the record of everything ever sold. */
export function Orders({ orders, rows, canAct, members, userId, workspaceId, bandName, myName, proofsBySale }: {
  orders: Order[]
  /** Every order and sale, for the All orders list. */
  rows: AllOrderRow[]
  canAct: boolean
  members: Person[]
  userId: string
  workspaceId: string
  bandName: string
  myName: string
  proofsBySale: Record<string, string[]>
}) {
  const toast = useToast()
  const router = useRouter()
  const [view, setView] = useState<'tickets' | 'all' | 'delivered'>('tickets')
  const [openId, setOpenId] = useState<string | null>(null)
  const [doing, setDoing] = useState<Doing | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  // Looked up each time, so an open order shows its new stage as soon as it moves.
  const find = (id: string | null | undefined) => orders.find(o => o.id === id) ?? null
  const open = find(openId)
  const target = find(doing?.id)

  async function move(o: Order, to: OrderStage, undo = false) {
    setBusy(o.id)
    const res = await moveMerchOrder(o.id, o.status, to)
    setBusy(null)
    if (res.error) { toast(res.error, 'error'); return }
    toast(`${o.customer_name}’s order ${undo ? 'moved back to' : 'is now'} ${STAGE_LABELS[to].toLowerCase()}.${undo && o.status === 'shipped' ? ' The customer’s email can’t be unsent.' : ''}`, 'success')
    router.refresh()
  }

  async function remove(o: Order) {
    if (!window.confirm(`Delete ${o.customer_name}’s order? ${deleteOrderNote(o)}`)) return
    setBusy(o.id)
    const res = await deleteMerchOrder(o.id)
    setBusy(null)
    if (res.error) { toast(res.error, 'error'); return }
    toast(res.moneyRemoved ? 'Order deleted. Its money was taken out of Finance.' : 'Order deleted', 'success')
    setOpenId(null)
    router.refresh()
  }

  const actions: OrderActions = {
    busy,
    next: (o: Order, step: Step) => { if (step.ship) setDoing({ what: 'ship', id: o.id }); else void move(o, step.to) },
    back: o => { const to = backStep(o); if (to) void move(o, to, true) },
    pay: o => setDoing({ what: 'pay', id: o.id }),
    edit: o => setDoing({ what: 'edit', id: o.id }),
    cancel: o => setDoing({ what: 'cancel', id: o.id }),
    remove: o => void remove(o),
  }
  const done = () => setDoing(null)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip active={view === 'tickets'} onClick={() => setView('tickets')}>Tickets</Chip>
        <Chip active={view !== 'tickets'} onClick={() => setView('all')}>All orders ({rows.length})</Chip>
        {canAct && <Button size="sm" className="ml-auto" asChild><Link href="/merch/orders/new"><Plus className="h-4 w-4" />Add an order</Link></Button>}
      </div>

      {view === 'tickets'
        ? <Board orders={orders} canAct={canAct} actions={actions} onOpen={setOpenId} onSeeDelivered={() => setView('delivered')} />
        : <AllOrders key={view} startStage={view === 'delivered' ? 'delivered' : ''} rows={rows} canAct={canAct} members={members} bandName={bandName} userId={userId} myName={myName} onOpenOrder={setOpenId} />}

      {/* Stepping into a form hides the order; it's there again, up to date, when the form closes. */}
      {open && !doing && <OrderSheet order={open} canAct={canAct} actions={actions} proofs={open.sale_id ? proofsBySale[open.sale_id] ?? [] : []} onClose={() => setOpenId(null)} />}
      <ShipModal order={doing?.what === 'ship' ? target : null} onClose={done} />
      <CancelModal order={doing?.what === 'cancel' ? target : null} onClose={done} />
      {doing?.what === 'pay' && target && <PayModal key={target.id} order={target} members={members} userId={userId} workspaceId={workspaceId} onClose={done} />}
      {doing?.what === 'edit' && target && <EditModal key={target.id} order={target} onClose={done} />}
    </div>
  )
}

function Board({ orders, canAct, actions, onOpen, onSeeDelivered }: { orders: Order[]; canAct: boolean; actions: OrderActions; onOpen: (id: string) => void; onSeeDelivered: () => void }) {
  // Phones show one stage at a time.
  const [stage, setStage] = useState<OrderStage>('paid')
  const today = indiaDay(new Date().toISOString())
  const byStage = useMemo(() => Object.fromEntries(ORDER_STAGES.map(s => {
    const list = orders.filter(o => o.status === s && onBoard(o, today))
    // Oldest first while there's something to do, so nobody waits longest. Delivered shows today’s, latest first.
    if (s === 'delivered') list.sort((a, b) => (b.delivered_at ?? '').localeCompare(a.delivered_at ?? ''))
    else list.sort((a, b) => a.created_at.localeCompare(b.created_at))
    return [s, list]
  })) as Record<OrderStage, Order[]>, [orders, today])
  const older = orders.filter(o => o.status === 'delivered').length - byStage.delivered.length

  if (!orders.some(o => onBoard(o, today)) && !older) {
    return <p className="py-8 text-center text-sm text-gray-500">No tickets right now. Every sale on the band website shows up here by itself, and so do orders you add.</p>
  }

  return (
    <>
      {orders.length > 0 && !stagesOn(orders[0]) && (
        <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Packed and Delivered aren’t switched on yet, so orders go straight to Shipped and stop there. They start working once the order stages SQL has been run on the database.</span>
        </p>
      )}
      <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden" role="group" aria-label="Stage">
        {ORDER_STAGES.map(s => <Chip key={s} active={stage === s} onClick={() => setStage(s)}>{STAGE_LABELS[s]} ({byStage[s].length})</Chip>)}
      </div>
      <div className="grid gap-3 lg:grid-cols-4">
        {ORDER_STAGES.map(s => {
          const list = byStage[s]
          return (
            <section key={s} aria-label={STAGE_LABELS[s]} className={cn('min-w-0 rounded-2xl bg-brand-100 p-2.5 lg:block', stage !== s && 'hidden')}>
              <h3 className="flex justify-between px-1 pb-2 text-sm font-bold text-gray-900">{STAGE_LABELS[s]}<span className="tabular-nums text-gray-500">{list.length}</span></h3>
              <ul className="space-y-2">
                {list.map(o => <Ticket key={o.id} order={o} canAct={canAct} actions={actions} onOpen={() => onOpen(o.id)} />)}
              </ul>
              {list.length === 0 && <p className="px-1 pb-2 text-xs text-gray-500">{s === 'delivered' ? 'Nothing delivered today.' : 'Nothing here.'}</p>}
              {s === 'delivered' && older > 0 && <button type="button" onClick={onSeeDelivered} className="mt-2 w-full rounded-lg py-2 text-xs font-bold text-brand-600 hover:underline">See {older} delivered earlier</button>}
              {(s === 'paid' || s === 'packed') && list.length > 1 && <div className="mt-2"><CopyButton value={list.map(shippingLabel).join('\n\n')} label={`Copy ${list.length} addresses`} /></div>}
            </section>
          )
        })}
      </div>
    </>
  )
}

function Ticket({ order: o, canAct, actions, onOpen }: { order: Order; canAct: boolean; actions: OrderActions; onOpen: () => void }) {
  const { money } = useMoney()
  const step = nextStep(o)
  // A delivered ticket stays small: moving it back is inside the order.
  const back = o.status === 'delivered' ? null : backStep(o)
  return (
    <li className="rounded-xl border border-brand-200 bg-white p-3 shadow-sm">
      <button type="button" onClick={onOpen} className="block w-full rounded text-left">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0 break-words text-sm font-semibold text-gray-900">{o.customer_name}</span>
          <span className="shrink-0 text-sm font-bold tabular-nums text-gray-900">{o.payment === 'giveaway' ? 'Free' : money(Number(o.total))}</span>
        </span>
        <span className="mt-0.5 block break-words text-xs text-gray-500">#{orderRef(o.website_order_id)} · {originOf(o)}{o.city ? ` · ${o.city}` : ''}</span>
        <span className="mt-2 block space-y-0.5 text-sm text-gray-800">
          {linesOf(o).map((l, i) => <span key={i} className="block break-words">{l.qty} × {l.item ?? 'Item'}{l.label && l.label !== 'One size' ? ` ${l.label}` : ''}</span>)}
        </span>
        {(isUnpaid(o) || o.stock_short) && (
          <span className="mt-2 flex flex-wrap gap-1">
            {isUnpaid(o) && <StatusPill tone="red">Not paid</StatusPill>}
            {o.stock_short && o.status === 'paid' && <StatusPill tone="amber"><AlertTriangle className="mr-1 h-3 w-3" />Check stock</StatusPill>}
          </span>
        )}
        <span className="mt-2 block text-xs font-bold text-brand-600">Address and details</span>
      </button>
      {canAct && (step || back) && (
        <div className="mt-2 flex gap-1.5">
          {back && <Button size="sm" variant="secondary" className="px-2" aria-label={`Move ${o.customer_name}’s order back to ${STAGE_LABELS[back].toLowerCase()}`} title={`Back to ${STAGE_LABELS[back].toLowerCase()}`} disabled={actions.busy === o.id} onClick={() => actions.back(o)}><ArrowLeft className="h-4 w-4" /></Button>}
          {step && <Button size="sm" className="min-w-0 flex-1 px-2" loading={actions.busy === o.id} onClick={() => actions.next(o, step)}>{step.label}</Button>}
        </div>
      )}
    </li>
  )
}
