'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getWorkspaceContext, isMerchApprover } from '@/lib/workspace'
import { callWebsite, storeConfig } from '@/lib/store-api'
import { notifyLowStock } from '@/lib/merch-alerts'
import { proofProblem } from '@/lib/merch-proofs'
import { changesProblem, pickChanges, type OrderChanges } from '@/lib/merch-order-edit'
import { canMove } from '@/lib/merch-order-stages'
import { carrierFrom, customerProblem, orderProblem, type EmailOutcome, type OfflineOrderInput, type OrderCustomer, type OrderMethod } from '@/lib/merch-orders'

// Orders taken offline: in person, by message or by phone. The database functions do the work and check who's asking;
// website orders keep going through merch-online.ts.

type Result = { error?: string; id?: string; stockShort?: boolean; email?: EmailOutcome; refundInFinance?: boolean }

const friendly = (message: string) =>
  /could not find the function|schema cache|does not exist/i.test(message) ? 'Offline orders aren’t switched on yet. Run the offline orders SQL first.' : message

async function approver() {
  const ctx = await getWorkspaceContext()
  if (!ctx) return { error: 'Sign in again.' } as const
  if (!isMerchApprover(ctx.current)) return { error: 'Only an admin or someone with the Merch role can do this.' } as const
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sign in again.' } as const
  return { supabase, userId: user.id, workspaceId: ctx.current.workspace.id }
}

const details = (c: OrderCustomer) => ({
  customer_name: c.name, email: c.email, phone: c.phone, address: c.address, city: c.city, state: c.state, pincode: c.pincode,
})

export async function addOfflineOrder(input: OfflineOrderInput): Promise<Result> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const problem = orderProblem(input, input.proofPaths?.length ?? 0)
  if (problem) return { error: problem }
  const upi = input.payment === 'paid' && input.method === 'upi'
  const photos = upi ? proofProblem(input.total, input.proofPaths, who.workspaceId, who.userId) : null
  if (photos) return { error: photos }

  const { data, error } = await who.supabase.rpc('record_offline_order', {
    p_ws: who.workspaceId,
    p_order: {
      key: input.key, ...details(input.customer), total: input.total, payment: input.payment, method: input.method,
      held_by: input.heldBy || null, proofs: upi ? input.proofPaths ?? [] : [],
      lines: input.lines.filter(l => l.qty > 0).map(l => ({ variant_id: l.variantId, qty: Math.trunc(l.qty) })),
    },
  })
  if (error) return { error: friendly(error.message) }
  const saved = data as { order_id: string; created: boolean; stock_short: boolean }
  if (saved.created) {
    const out = new Map<string, number>()
    for (const l of input.lines) if (l.qty > 0) out.set(l.variantId, (out.get(l.variantId) ?? 0) - Math.trunc(l.qty))
    await notifyLowStock(who.workspaceId, who.userId, out)
  }
  revalidatePath('/merch')
  return { id: saved.order_id, stockShort: saved.stock_short }
}

/** An unpaid order's money came in: it joins the sales waiting for approval. */
export async function markOfflineOrderPaid(id: string, method: OrderMethod, heldBy?: string | null, proofPaths?: string[]): Promise<Result> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  if (method === 'upi') {
    const photos = proofProblem(1, proofPaths, who.workspaceId, who.userId)
    if (photos) return { error: photos }
  }
  const { error } = await who.supabase.rpc('pay_offline_order', { p_order: id, p_method: method, p_holder: heldBy || undefined, p_proofs: method === 'upi' ? proofPaths ?? [] : [] })
  if (error) return { error: friendly(error.message) }
  revalidatePath('/merch')
  return {}
}

export async function updateOfflineOrder(id: string, customer: OrderCustomer): Promise<Result> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const problem = customerProblem(customer)
  if (problem) return { error: problem }
  const { error } = await who.supabase.rpc('update_offline_order', { p_order: id, p_details: details(customer) })
  if (error) return { error: friendly(error.message) }
  revalidatePath('/merch')
  return {}
}

const stagesFriendly = (message: string) =>
  /could not find the function|schema cache|does not exist/i.test(message) ? 'Order stages and editing aren’t switched on yet. Run the order stages SQL first.' : message

/** Moves any order, from the website or not, to another stage. Shipping the first time goes through the courier form instead. */
export async function moveMerchOrder(id: string, from: string, to: string): Promise<{ error?: string }> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  if (!canMove(from, to)) return { error: 'That isn’t a stage an order can go to.' }
  const { error } = await who.supabase.rpc('move_merch_order', { p_order: id, p_from: from, p_to: to })
  if (error) return { error: stagesFriendly(error.message) }
  revalidatePath('/merch')
  return {}
}

/** Changes the details that are sent, on any order. Never the items or the amount: those set the stock and the money. */
export async function updateMerchOrder(id: string, changes: OrderChanges): Promise<{ error?: string }> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const problem = changesProblem(changes)
  if (problem) return { error: problem }
  const { error } = await who.supabase.rpc('update_merch_order', { p_order: id, p_details: pickChanges(changes) })
  if (error) return { error: stagesFriendly(error.message) }
  revalidatePath('/merch')
  return {}
}

/** Who bought a sale that isn't an order, and its note. */
export async function updateMerchSaleDetails(id: string, customer: string, notes: string): Promise<{ error?: string }> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const { error } = await who.supabase.rpc('update_merch_sale_details', { p_sale: id, p_customer: String(customer ?? ''), p_notes: String(notes ?? '') })
  if (error) return { error: stagesFriendly(error.message) }
  revalidatePath('/merch')
  return {}
}

/** Who a giveaway was for. It's saved on each thing that was given. */
export async function updateMerchGiveaway(moveIds: string[], note: string): Promise<{ error?: string }> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const { error } = await who.supabase.rpc('set_merch_giveaway_note', { p_moves: moveIds, p_note: String(note ?? '') })
  if (error) return { error: stagesFriendly(error.message) }
  revalidatePath('/merch')
  return {}
}

/** Marks it shipped, then emails the customer. The tracking number is optional: some are handed over in person. */
export async function shipOfflineOrder(id: string, tracking: string, carrier?: string): Promise<Result> {
  return setStatus(id, 'shipped', { tracking: (tracking ?? '').trim().slice(0, 200), carrier: carrierFrom(carrier) })
}

export async function cancelOfflineOrder(id: string, reason: string): Promise<Result> {
  const why = (reason ?? '').trim().slice(0, 1000)
  if (!why) return { error: 'Say why it’s being cancelled. The customer sees this.' }
  return setStatus(id, 'cancelled', { reason: why })
}

/** Removes an order as if it was never added. Website orders have to be cancelled first (the database checks). */
export async function deleteMerchOrder(id: string): Promise<{ error?: string; moneyRemoved?: boolean }> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const { supabase, workspaceId } = who
  const { data: order } = await supabase.from('merch_online_orders').select('sale_id').eq('id', id).eq('workspace_id', workspaceId).maybeSingle()
  if (!order) return { error: 'That order is already gone.' }
  const { data: proofs } = order.sale_id
    ? await supabase.from('merch_payment_proofs').select('file_path').eq('sale_id', order.sale_id)
    : { data: [] }
  const { data, error } = await supabase.rpc('delete_merch_order', { p_order: id })
  if (error) return { error: /delete_merch_order/.test(error.message) ? 'Deleting orders isn’t switched on yet. Run the delete order SQL first.' : friendly(error.message) }
  // The payment photos go with the order. Best effort: a leftover private file is harmless.
  if (proofs?.length) await supabase.storage.from('merch-payment-proofs').remove(proofs.map(p => p.file_path))
  const moneyRemoved = (data as { money_removed: boolean }).money_removed
  revalidatePath('/merch')
  if (moneyRemoved) revalidatePath('/finance')
  return { moneyRemoved }
}

async function setStatus(id: string, status: 'shipped' | 'cancelled', extra: { tracking?: string; carrier?: string; reason?: string }): Promise<Result> {
  const who = await approver()
  if ('error' in who) return { error: who.error }
  const { supabase, workspaceId } = who
  const { data: order } = await supabase.from('merch_online_orders').select('*').eq('id', id).eq('workspace_id', workspaceId).maybeSingle()
  if (!order) return { error: 'That order is no longer there.' }
  const { data: proofs } = order.sale_id
    ? await supabase.from('merch_payment_proofs').select('file_path').eq('sale_id', order.sale_id)
    : { data: [] }

  const { data, error } = await supabase.rpc('set_offline_order_status', { p_order: id, p_status: status, p_tracking: extra.tracking, p_reason: extra.reason })
  if (error) return { error: friendly(error.message) }
  const done = data as { status: string; refund_in_finance: boolean; changed: boolean }
  revalidatePath('/merch')
  if (!done.changed) return { error: `Someone already marked this order ${done.status}. Reload to see it.` }
  // A cancelled order's sale is gone unless its money was approved, so its payment photos go too. Best effort.
  if (status === 'cancelled' && !done.refund_in_finance && proofs?.length) await supabase.storage.from('merch-payment-proofs').remove(proofs.map(p => p.file_path))
  if (done.refund_in_finance) revalidatePath('/finance')
  // Best effort: it's already shipped, and this only keeps the courier's name.
  if (status === 'shipped' && extra.carrier && extra.tracking) await supabase.rpc('update_merch_order', { p_order: id, p_details: { carrier: extra.carrier } })

  let email: EmailOutcome = 'off'
  if (workspaceId === storeConfig().workspaceId) {
    if (!order.email) email = 'no_address'
    else {
      const res = await callWebsite('/api/store/orders/email', {
        kind: status, tracking: extra.tracking || null, carrier: extra.carrier || null, reason: extra.reason || null,
        order: {
          id: order.website_order_id, customerName: order.customer_name, email: order.email, address: order.address, city: order.city,
          state: order.state, pincode: order.pincode, lines: order.lines, total: Number(order.total), payment: order.payment,
        },
      })
      email = res.ok && res.data.emailSent === true ? 'sent' : 'failed'
    }
  }
  return { email, refundInFinance: done.refund_in_finance }
}
