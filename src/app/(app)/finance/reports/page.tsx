import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { sectionGuard } from '@/lib/section-guard'
import { createClient } from '@/lib/supabase/server'
import { getWorkspaceContext, requireWorkspaceId } from '@/lib/workspace'
import { getCachedAllProfiles, getCachedFinanceAccounts, getCachedFinanceProjects } from '@/lib/data'
import { todayISO } from '@/lib/shows'
import { ReportsView } from '@/components/finance/ReportsView'
import { CaPackPanel } from '@/components/finance/CaPackPanel'
import { PageHeader } from '@/components/ui/PageHeader'
import type { PackRun } from '@/lib/finance/ca-pack'

export default async function ReportsPage() {
  const denied = await sectionGuard('finance')
  if (denied) return denied
  const supabase = await createClient()
  const ws = await requireWorkspaceId()

  const [{ data: entries }, { data: shows }, { data: runs }, { data: pending }, profiles, projects, accounts, ctx, { data: { user } }] = await Promise.all([
    supabase.from('finance_transactions')
      .select('id, date, amount, category, description, tags, project_id, member_id, show_id, account_id, created_at')
      .eq('workspace_id', ws),
    supabase.from('shows')
      .select('id, title, show_date, venue, poc_name, fee, fee_received, payment_reference, tds_applicable, tds_percentage, tds_amount, tds_filed, tds_certificate_received, split_at')
      .eq('workspace_id', ws),
    supabase.from('split_runs').select('id, created_at, reconstructed, shows, payments, report').eq('workspace_id', ws),
    supabase.from('pending_payments').select('from_member, from_account, to_member, amount, description, created_at').eq('workspace_id', ws).is('paid_at', null),
    getCachedAllProfiles(),
    getCachedFinanceProjects(),
    getCachedFinanceAccounts(),
    getWorkspaceContext(),
    supabase.auth.getUser(),
  ])

  const memberNames = Object.fromEntries(profiles.map(p => [p.id, p.display_name ?? 'Member']))
  const showTitles = Object.fromEntries((shows ?? []).map(s => [s.id, s.title]))
  const today = todayISO()

  return (
    <div>
      <Link href="/finance" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-gray-700">
        <ChevronLeft className="h-4 w-4" /> Finance
      </Link>
      <PageHeader title="Reports" subtitle="Where the money came from and where it went, for any period." />
      <div className="space-y-5">
        <CaPackPanel
          band={ctx?.current.workspace.name ?? 'Band'}
          today={today}
          entries={entries ?? []}
          shows={shows ?? []}
          runs={(runs ?? []) as unknown as PackRun[]}
          pending={pending ?? []}
          memberNames={memberNames}
          accountNames={Object.fromEntries(accounts.map(a => [a.id, a.name]))}
          showTitles={showTitles}
          myName={user ? memberNames[user.id] ?? null : null}
        />
        <ReportsView
          entries={(entries ?? []).map(e => ({ ...e, tags: e.tags ?? [] }))}
          today={today}
          memberNames={memberNames}
          projectNames={Object.fromEntries(projects.map(p => [p.id, p.name]))}
          showTitles={showTitles}
        />
      </div>
    </div>
  )
}
