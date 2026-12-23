import Link from 'next/link'
import { sectionGuard } from '@/lib/section-guard'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspaceId } from '@/lib/workspace'
import { getCachedAllProfiles, getCachedUser, getCachedFinanceProjects, getCachedFinanceAccounts, getCachedFinanceSettings, getCachedFinanceTotals } from '@/lib/data'
import { accountPickerOptions } from '@/lib/finance/accounts'
import { historyFromParams, loadHistory } from '@/lib/finance/ledger'
import { categoryLabel } from '@/lib/finance/settings'
import { FinanceExtrasProvider } from '@/components/finance/FinanceSettingsContext'
import { FinanceHistoryList } from '@/components/finance/FinanceHistoryList'
import { ExportModal } from '@/components/finance/ExportModal'
import { PageHeader } from '@/components/ui/PageHeader'

interface Props { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function FinanceHistoryPage({ searchParams }: Props) {
  const denied = await sectionGuard('finance')
  if (denied) return denied
  const supabase = await createClient()
  const ws = await requireWorkspaceId()
  // The filters live in the address, so the database can filter and add up, and a filtered list can be shared.
  const { filters, show } = historyFromParams(await searchParams)
  const [settings, totals] = await Promise.all([getCachedFinanceSettings(), getCachedFinanceTotals()])

  const [{ data: { user } }, profiles, page, { data: shows }, { data: budgets }, projects, allAccounts] = await Promise.all([
    getCachedUser(),
    getCachedAllProfiles(),
    // Newest recorded first, not by the (user-editable, can be backdated) `date` field — otherwise "latest at top"
    // doesn't match what you just did if any entry has a different logical date.
    loadHistory(supabase, ws, filters, show, totals.categories, c => categoryLabel(settings, c)),
    supabase.from('shows').select('*').eq('workspace_id', ws),
    supabase.from('budgets').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }),
    getCachedFinanceProjects(),
    getCachedFinanceAccounts(),
  ])
  const accounts = settings.features.accounts ? allAccounts : []

  const members = profiles.map(p => ({
    id: p.id,
    name: p.id === user?.id ? 'You' : (p.display_name ?? 'Member'),
  }))

  const showTitleById = Object.fromEntries((shows ?? []).map(s => [s.id, s.title]))

  return (
    <FinanceExtrasProvider projects={projects} knownTags={totals.tags} accounts={accounts}>
    <div>
      <Link href="/finance" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-gray-700">
        <ChevronLeft className="h-4 w-4" /> Finance
      </Link>
      <PageHeader
        title="History"
        subtitle="Every entry: general money, show income, expenses and splits."
        action={
          <div className="flex items-center gap-3">
            <Link href="/finance/split-history" className="hidden text-sm font-extrabold text-brand-400 hover:underline dark:text-emerald-400 sm:inline">
              Split history →
            </Link>
            <ExportModal members={[...profiles.map(p => ({ id: p.id, name: p.display_name ?? 'Member' })), ...accountPickerOptions(accounts)]} />
          </div>
        }
      />

      <FinanceHistoryList
        page={page}
        filters={filters}
        used={{ categories: totals.categories, tags: totals.tags, projects: [...new Set(totals.projects.map(p => p.id))] }}
        members={members}
        shows={shows ?? []}
        budgets={budgets ?? []}
        showTitleById={showTitleById}
      />
    </div>
    </FinanceExtrasProvider>
  )
}
