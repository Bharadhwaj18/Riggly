import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const world = vi.hoisted(() => ({ created: true, alerts: [] as unknown[][] }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/merch-alerts', () => ({ notifyNewOrder: async (...a: unknown[]) => { world.alerts.push(a) }, notifyLowStock: async () => {} }))
vi.mock('@/lib/supabase/service', () => {
  const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => ok({ data: [], error: null }), maybeSingle: async () => ({ data: { user_id: 'owner', created_by: 'owner' }, error: null }), single: async () => ({ data: { user_id: 'owner', created_by: 'owner' }, error: null }) }
  for (const step of ['select', 'eq', 'in', 'order', 'limit']) q[step] = () => q
  return { createServiceClient: () => ({ from: () => q, rpc: async () => ({ data: { order_id: 'o1', created: world.created }, error: null }) }) }
})

beforeEach(() => {
  Object.assign(world, { created: true, alerts: [] })
  vi.stubEnv('STORE_API_KEY', 'test-key')
  vi.stubEnv('STORE_WORKSPACE_ID', 'band')
  vi.stubEnv('STORE_SALE_HOLDER_ID', 'owner')
})
const send = async (key = 'test-key') => {
  const { POST } = await import('./route')
  return POST(new NextRequest('http://localhost/api/store/orders', {
    method: 'POST', headers: { authorization: `Bearer ${key}` },
    body: JSON.stringify({
      websiteOrderId: 'web-1', total: 850, customer: { name: 'Asha Test', email: 'asha@example.com', phone: '0000000000' },
      lines: [{ variantId: '00000000-0000-4000-8000-000000000001', item: 'Tee', label: 'M', qty: 1, price: 800 }],
    }),
  }))
}

it('alerts the band about a new order, without contact details', async () => {
  expect((await send()).status).toBe(200)
  expect(world.alerts).toEqual([['band', { id: 'o1', customer: 'Asha Test', total: '₹850', items: 'Tee M ×1' }]])
})
it('stays quiet when the website sends the same order again, or a stranger does', async () => {
  world.created = false
  expect((await send()).status).toBe(200)
  world.created = true
  expect((await send('wrong')).status).toBe(401)
  expect(world.alerts).toEqual([])
})
