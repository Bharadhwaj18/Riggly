import { redirect } from 'next/navigation'
import { getSettingsContext, getSettingsMembers } from '@/lib/settings-data'
import { getCachedAllProfiles, getCachedFinanceAccounts, getCachedFinanceSettings, getCachedFinanceTotals } from '@/lib/data'
import { bandPeople } from '@/lib/access'
import { byId } from '@/lib/finance/ledger'
import { AccountsManager } from '@/components/finance/AccountsManager'
import { SettingsHeader } from '@/components/settings/SettingsHeader'
import { MoneySettings } from '@/components/finance/MoneySettings'

export default async function MoneySettingsPage() {
  const s = await getSettingsContext()
  // Money settings are for admins only, always.
  if (!s.isAdmin) redirect('/settings')
  const [financeSettings, totals, members, profiles, accounts] = await Promise.all([
    getCachedFinanceSettings(),
    getCachedFinanceTotals(),
    s.isPersonal ? Promise.resolve([]) : getSettingsMembers(),
    getCachedAllProfiles(),
    getCachedFinanceAccounts(),
  ])
  // What each account holds and how many entries it has, so the page can say what can be deleted.
  const balances = byId(totals.accounts, a => a.balance)
  const entryCounts = byId(totals.accounts, a => a.entries)
  const people = s.isPersonal
    ? profiles.map(p => ({ id: p.id, name: p.display_name?.trim() || 'You' }))
    : bandPeople(members)
  return (
    <>
      <SettingsHeader eyebrow={s.isPersonal ? 'Personal space' : s.workspace.name} title="Money" />
      <div className="max-w-3xl space-y-5">
        {/* The switch and the accounts sit at the top and save on their own; the rest of the page has Save changes. */}
        <AccountsManager accounts={accounts} members={people} balances={balances} entryCounts={entryCounts} currency={financeSettings.currency} enabled={financeSettings.features.accounts} />
        <MoneySettings initial={financeSettings} members={people} canEdit usedTags={totals.tags} />
      </div>
    </>
  )
}
