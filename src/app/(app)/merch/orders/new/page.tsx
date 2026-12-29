import { redirect } from 'next/navigation'
import { getCachedAllProfilesWithCrew, getCachedMerch, getCachedMerchCrewIds, getCachedUser } from '@/lib/data'
import { getWorkspaceContext, isMerchApprover } from '@/lib/workspace'
import { sectionGuard } from '@/lib/section-guard'
import { OrderForm } from '@/components/merch/OrderForm'

export default async function NewOrderPage() {
  const denied = await sectionGuard('merch')
  if (denied) return denied
  const ctx = await getWorkspaceContext()
  // Orders hold customers' addresses, so only the people who ship them can add one.
  if (!ctx || !isMerchApprover(ctx.current)) redirect('/merch')
  const [merch, profiles, crewIds, { data: { user } }] = await Promise.all([getCachedMerch(), getCachedAllProfilesWithCrew(), getCachedMerchCrewIds(), getCachedUser()])
  return (
    <OrderForm
      items={merch.items.filter(i => !i.archived_at)}
      variants={merch.variants.filter(v => !v.archived_at)}
      moves={merch.moves}
      kits={merch.kits}
      kitLines={merch.kitLines}
      members={profiles.map(p => ({ id: p.id, name: p.id === user?.id ? 'You' : (p.display_name?.trim() || 'Member'), crew: crewIds.includes(p.id) }))}
      userId={user?.id ?? ''}
      workspaceId={ctx.current.workspace.id}
    />
  )
}
