import { redirect } from 'next/navigation'
import { getWorkspaceContext, isMerchApprover, merchScopeOf } from '@/lib/workspace'
import { getCachedMerch, getCachedShows } from '@/lib/data'

/** Selling happens in a form on the Merch page now. This keeps old links working, including ones for a show. */
export default async function MerchSellPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const [{ show }, ctx] = await Promise.all([searchParams, getWorkspaceContext()])
  if (!ctx || merchScopeOf(ctx.current) !== 'full') redirect('/merch')
  // A show sells through its kit: go to it, or to packing one.
  if (show) {
    const [merch, shows] = await Promise.all([getCachedMerch(), getCachedShows()])
    if (shows.some(s => s.id === show)) {
      const kit = merch.kits.find(k => k.show_id === show)
      redirect(kit ? `/merch/kits/${kit.id}` : isMerchApprover(ctx.current) ? `/merch/kits/new?show=${show}` : '/merch')
    }
  }
  redirect('/merch?sell=1')
}
