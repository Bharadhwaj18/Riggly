import { beforeEach, expect, it, vi } from 'vitest'

const world = vi.hoisted(() => ({ variants: [] as unknown[], moves: [] as unknown[], members: [] as unknown[], sent: [] as Record<string, unknown>[], pushed: [] as string[], broken: false }))
vi.mock('@/lib/push', () => ({ sendPushToProfile: async (id: string) => { world.pushed.push(id) } }))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => {
    if (world.broken) throw new Error('down')
    return {
      from: (table: string) => {
        const rows = { merch_variants: world.variants, merch_stock_moves: world.moves, workspace_members: world.members }[table] ?? []
        const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => ok({ data: rows, count: rows.length, error: null }) }
        for (const step of ['select', 'in', 'eq', 'order', 'range']) q[step] = () => q
        q.upsert = (r: Record<string, unknown>[]) => { world.sent = r; return { select: async () => ({ data: r }) } }
        return q
      },
    }
  },
}))

import { notifyLowStock, notifyNewOrder } from './merch-alerts'

beforeEach(() => {
  Object.assign(world, {
    variants: [{ id: 'm', label: 'M', low_stock_at: 3, archived_at: null, item: { name: 'Tee' } }],
    moves: [{ variant_id: 'm', qty: 10 }, { variant_id: 'm', qty: -8 }],
    members: [{ user_id: 'owner', role: 'owner' }, { user_id: 'merch', role: 'member', permissions: { merch_manager: true } }, { user_id: 'plain', role: 'member', permissions: {} }],
    sent: [], pushed: [], broken: false,
  })
})
const sold = (qty: number) => notifyLowStock('band', 'seller', new Map([['m', -qty]]))

it('tells admins and the Merch role, and nobody else, when a sale tips a size over', async () => {
  await sold(2)
  expect(world.sent.map(n => [n.recipient_id, n.title])).toEqual([['owner', 'Running low: Tee M'], ['merch', 'Running low: Tee M']])
  expect(world.pushed).toEqual(['owner', 'merch'])
})
it('says sold out at zero', async () => {
  world.moves = [{ variant_id: 'm', qty: 0 }]
  await sold(4)
  expect(world.sent[0].title).toBe('Sold out: Tee M')
})
it('stays quiet when it was already low, when stock came in, or for an archived size', async () => {
  world.moves = [{ variant_id: 'm', qty: 1 }]
  await sold(1)
  await sold(-5)
  world.moves = [{ variant_id: 'm', qty: 2 }]
  world.variants = [{ id: 'm', label: 'M', low_stock_at: 3, archived_at: '2026-01-01', item: { name: 'Tee' } }]
  await sold(2)
  expect(world.sent).toEqual([])
})
it('never makes the sale fail', async () => {
  world.broken = true
  await expect(sold(2)).resolves.toBeUndefined()
})

it('tells the people who pack about a website order once each, without contact details', async () => {
  await notifyNewOrder('band', { id: 'o1', customer: 'Asha Test', total: '₹800', items: 'Tee M ×1' })
  expect(world.sent.map(n => [n.recipient_id, n.title, n.body, n.dedupe_key])).toEqual([
    ['owner', 'New website order: ₹800', 'Asha Test · Tee M ×1', 'merch_order:o1:owner'],
    ['merch', 'New website order: ₹800', 'Asha Test · Tee M ×1', 'merch_order:o1:merch'],
  ])
  expect(world.pushed).toEqual(['owner', 'merch'])
})
it('never makes a website order fail', async () => {
  world.broken = true
  await expect(notifyNewOrder('band', { id: 'o1', customer: null, total: '₹800', items: '' })).resolves.toBeUndefined()
})
