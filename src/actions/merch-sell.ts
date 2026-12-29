'use server'

import { getWorkspaceContext, merchScopeOf } from '@/lib/workspace'
import { getCachedAllProfiles, getCachedMerch, getCachedUser } from '@/lib/data'
import { sellItems } from '@/lib/merch-sell'
import type { SellFormData } from '@/components/merch/SellModal'

/** What the sale form needs when it's opened from the "+" button. The Merch page already has it all. */
export async function loadSellData(): Promise<SellFormData | { error: string }> {
  const ctx = await getWorkspaceContext()
  if (!ctx) return { error: 'Not signed in' }
  if (ctx.current.sections.merch !== 'edit' || merchScopeOf(ctx.current) !== 'full') return { error: 'You don’t have permission to record merch sales here.' }
  const [merch, profiles, { data: { user } }] = await Promise.all([getCachedMerch(), getCachedAllProfiles(), getCachedUser()])
  return {
    items: sellItems(merch),
    members: profiles.map(p => ({ id: p.id, name: p.id === user?.id ? 'You' : (p.display_name?.trim() || 'Member') })),
    userId: user?.id ?? '',
    workspaceId: ctx.current.workspace.id,
  }
}
