import { didntHappen } from '@/types/shows'
import { notFound } from 'next/navigation'
import { sectionGuard } from '@/lib/section-guard'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspaceId } from '@/lib/workspace'
import { getCachedAllProfiles, getCachedFinanceAccounts, getCachedFinanceSettings, getCachedUser } from '@/lib/data'
import { accountBalances, activeAccounts } from '@/lib/finance/accounts'
import { todayISO, isUpcoming } from '@/lib/shows'
import { SplitWizard } from '@/components/finance/SplitWizard'
import { PageHeader } from '@/components/ui/PageHeader'
import type { FinanceTransaction } from '@/types/finance'

export default async function SplitPage() {
  const denied = await sectionGuard('finance')
  if (denied) return denied
  const supabase = await createClient()
  const ws = await requireWorkspaceId()

  const [{ data: { user } }, profiles, { data: unsplitShows }, { data: allTxns }, allAccounts, settings] = await Promise.all([
    getCachedUser(),
    getCachedAllProfiles(),
    supabase.from('shows').select('*').eq('workspace_id', ws).is('split_at', null).order('show_date', { ascending: false }),
    supabase.from('finance_transactions').select('*').eq('workspace_id', ws),
    getCachedFinanceAccounts(),
    getCachedFinanceSettings(),
  ])
  const accountList = settings.features.accounts ? allAccounts : []
  const acctBalances = accountBalances(allTxns ?? [])
  const payingAccounts = activeAccounts(accountList).map(a => ({ id: a.id, name: a.name, balance: acctBalances[a.id] ?? 0 }))

  // A show that hasn't happened yet has nothing to split — same rule as the
  // Finance page's "unsplit shows" reminder (src/lib/shows.ts).
  const today = todayISO()
  const shows = (unsplitShows ?? []).filter(s => !isUpcoming(s.show_date, today) && !didntHappen(s))

  if (!shows.length) notFound()

  const members = profiles.map(p => ({
    id: p.id,
    name: p.id === user?.id ? 'You' : (p.display_name ?? 'Member'),
  }))
  // A separate, "You"-free name list — anything that becomes a permanent
  // record other people read later (a saved transaction description, the
  // downloadable report) should always show whose it actually is, not
  // "You" relative to whoever happened to confirm the split.
  const realNames = profiles.map(p => ({ id: p.id, name: p.display_name ?? 'Member' }))

  const showIds = new Set(shows.map(s => s.id))
  const txnsByShow: Record<string, FinanceTransaction[]> = {}
  for (const t of allTxns ?? []) {
    if (!t.show_id || !showIds.has(t.show_id)) continue
    if (!txnsByShow[t.show_id]) txnsByShow[t.show_id] = []
    txnsByShow[t.show_id].push(t)
  }

  // Each member's current overall balance — the "standing balance" the
  // reimbursement floor checks against. Transactions tagged to shows in
  // *this* unsplit batch get backed out client-side per show, since those
  // haven't been settled yet and shouldn't count as pre-existing balance.
  // category:'reimbursement' is excluded — it's a personal cost they
  // fronted (fuel, etc.), never Band Fund money, so it never touches this
  // balance (see finance/page.tsx's Member Balances for the same rule).
  const balances: Record<string, number> = {}
  // Each member's current tagged Band Fund balance specifically (category
  // 'fund' transactions only) — this section only tracks Band Fund, and
  // settlement routing (who self-satisfies, who consolidates) runs on this
  // figure, not the member's whole balance.
  const fundBalances: Record<string, number> = {}
  for (const t of allTxns ?? []) {
    if (!t.member_id) continue
    if (t.category !== 'reimbursement') {
      balances[t.member_id] = (balances[t.member_id] ?? 0) + t.amount
    }
    if (t.category === 'fund') {
      fundBalances[t.member_id] = (fundBalances[t.member_id] ?? 0) + t.amount
    }
  }

  return (
    <div className="max-w-5xl">
      <Link href="/finance" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-gray-700">
        <ChevronLeft className="h-4 w-4" /> Finance
      </Link>
      <PageHeader title="Split shows" subtitle="Pick the shows, set the band fund cut, then decide who pays whom." />
      <SplitWizard
        shows={shows}
        members={members}
        realNames={realNames}
        txnsByShow={txnsByShow}
        memberBalances={balances}
        memberFundBalances={fundBalances}
        accounts={payingAccounts}
      />
    </div>
  )
}
