import Link from 'next/link'
import { sectionGuard } from '@/lib/section-guard'
import { createClient } from '@/lib/supabase/server'
import { getCachedPersonalFinance, getCachedAllProfiles, getCachedUser, getCachedPendingPayments, getCachedFinanceSettings, getCachedFinanceProjects, getCachedRecurring, getCachedFinanceRequests, getCachedPendingEntries, getCachedFinanceAccounts, getCachedFinanceTotals, getCachedBudgetEntries } from '@/lib/data'
import { MoveMoneyButton } from '@/components/finance/MoveMoneyButton'
import { checkState, checkStatusText, latestChecks, toCheck } from '@/lib/finance/reconcile'
import { byId } from '@/lib/finance/ledger'
import { accountPickerOptions, accountValue, holderName, type FinanceAccount } from '@/lib/finance/accounts'
import { PersonalMoneyOverview } from '@/components/finance/PersonalMoneyOverview'
import { FinanceRequests } from '@/components/finance/FinanceRequests'
import { catchUpRecurring } from '@/lib/finance/recurring-server'
import { categoryLabel } from '@/lib/finance/settings'
import { FinanceExtrasProvider } from '@/components/finance/FinanceSettingsContext'
import { WaitingToBePaid } from '@/components/finance/WaitingToBePaid'
import { Banknote, ChevronRight, FolderKanban, Landmark, PieChart, Plus, Repeat, Settings2 } from 'lucide-react'
import { getWorkspaceContext } from '@/lib/workspace'
import { todayISO, isUpcoming } from '@/lib/shows'
import { didntHappen } from '@/types/shows'
import { AddTransactionModal } from '@/components/finance/AddTransactionModal'
import { TransactionRow } from '@/components/finance/TransactionRow'
import { ExportModal } from '@/components/finance/ExportModal'
import { ReimburseButton } from '@/components/finance/ReimburseButton'
import { RefreshOnReturn } from '@/components/layout/RefreshOnReturn'
import { PendingPaymentsBanner } from '@/components/finance/PendingPaymentsBanner'
import { AccountPayouts, OwedToYou } from '@/components/finance/AccountPayouts'
import { BudgetsSection } from '@/components/finance/BudgetsSection'
import { fmt, fmtSigned, BAR_FILL, DEBIT_TEXT } from '@/components/finance/money'
import { PendingEntries } from '@/components/finance/PendingEntries'
import { netToSplit, toComeIn } from '@/lib/finance/pending-entries'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { EmptyState } from '@/components/ui/EmptyState'
import { computeBudgetProgress, unallocatedFund } from '@/lib/finance/budgets'
import { isCurrentTreasurer, isFinanceApprover, requireWorkspaceId } from '@/lib/workspace'
import { cn } from '@/lib/utils'

export default async function FinancePage() {
  const denied = await sectionGuard('finance')
  if (denied) return denied
  const supabase = await createClient()
  const ws = await requireWorkspaceId()

  // Add any repeating entries that have come due since Finance was last opened, before reading.
  const [settings, projects, recurring, ctx, allAccounts] = await Promise.all([getCachedFinanceSettings(), getCachedFinanceProjects(), getCachedRecurring(), getWorkspaceContext(), getCachedFinanceAccounts()])
  const accounts = settings.features.accounts ? allAccounts : []
  if (settings.features.recurring) await catchUpRecurring(recurring)
  const currency = settings.currency
  // Personal also looks across the workspaces you're in.
  const personalOverview = ctx?.current.workspace.type === 'personal' ? await getCachedPersonalFinance() : null
  const canEditSettings = ctx?.current.role === 'owner' || ctx?.current.role === 'admin'

  const [{ data: { user } }, profiles, totals, { data: recentTxns, error: recentError }, budgetEntries, { data: shows }, pendingPayments, { data: budgets }, requests, { data: checkRows }, pendingEntries] = await Promise.all([
    getCachedUser(),
    getCachedAllProfiles(),
    getCachedFinanceTotals(),
    supabase.from('finance_transactions').select('*').eq('workspace_id', ws).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(15),
    getCachedBudgetEntries(),
    supabase.from('shows').select('*').eq('workspace_id', ws).order('show_date', { ascending: false }),
    getCachedPendingPayments(),
    supabase.from('budgets').select('*').eq('workspace_id', ws).order('created_at', { ascending: true }),
    getCachedFinanceRequests(),
    settings.features.accounts
      ? supabase.from('finance_account_checks').select('*').eq('workspace_id', ws).order('checked_on', { ascending: false }).order('created_at', { ascending: false }).limit(50)
      : Promise.resolve({ data: null }),
    getCachedPendingEntries(),
  ])

  if (recentError) throw new Error(recentError.message)

  // Balance per member, added up by the database (finance_totals). There's no separate Band Fund bucket — whatever a
  // member is holding, including a retained Band Fund cut from a split, is
  // just their balance, same as anything else. category:'reimbursement' is
  // the one exception — it's a personal cost they fronted (fuel, etc.),
  // never Band Fund money in the first place, so it never touches this
  // balance; the split pays it back to them directly (funded by whoever's
  // assigned to cover it), same as their cut becoming personal money the
  // moment it's paid.
  const balanceMap = byId(totals.members, m => m.balance)

  const members = profiles.map(p => ({
    id: p.id,
    name: p.id === user?.id ? 'You' : (p.display_name ?? 'Member'),
    balance: balanceMap[p.id] ?? 0,
  })).sort((a, b) => b.balance - a.balance)

  // Accounts are one more place a balance lives: they add to the band's money like a member does.
  const acctBalances = byId(totals.accounts, a => a.balance)
  const accountTotal = accounts.reduce((s, a) => s + (acctBalances[a.id] ?? 0), 0)
  const memberTotal = members.reduce((s, m) => s + m.balance, 0) + accountTotal
  // An account is one more holder of money: it sits in the same list as the members, ranked by what it holds.
  // (An archived account drops out unless it still holds something, so the list always adds up.)
  const checks = latestChecks((checkRows ?? []).map(toCheck))
  const holders = [
    ...members.map(m => ({ ...m, account: null as FinanceAccount | null })),
    ...accounts.filter(a => !a.archived || (acctBalances[a.id] ?? 0) !== 0).map(a => ({ id: a.id, name: a.name, balance: acctBalances[a.id] ?? 0, account: a as FinanceAccount | null })),
  ].sort((a, b) => b.balance - a.balance)
  const maxBal = Math.max(...holders.map(h => Math.abs(h.balance)), 1)
  const memberNameById = Object.fromEntries(profiles.map(p => [p.id, p.id === user?.id ? 'You' : (p.display_name ?? 'Member')]))

  const pendingFor = (showId: string) => pendingEntries.filter(p => p.show_id === showId)
  // What's still to be paid for a show is set aside before it's split.
  const showNets = byId(totals.shows, s => netToSplit([{ amount: s.net }], pendingFor(s.id)))
  const showReceived = byId(totals.shows, s => s.received)

  // A show that hasn't happened yet has nothing to split — keep it out of
  // this "needs splitting" reminder (and the Split screen's picker below)
  // until its date arrives.
  // Enquiries that didn’t happen never count for money: no split, no payment owed, not offered for entries.
  const moneyShows = (shows ?? []).filter(s => !didntHappen(s))
  const today = todayISO()
  const unsplitShows = moneyShows.filter(s => !s.split_at && !isUpcoming(s.show_date, today))
  const nameOf = (id: string | null) =>
    id === null ? 'Unattributed' : id === user?.id ? 'You' : (profiles.find(p => p.id === id)?.display_name ?? 'Member')

  const showTitleById = Object.fromEntries((shows ?? []).map(s => [s.id, s.title]))
  const categoryText = (c: string) => categoryLabel(settings, c)
  const knownTags = totals.tags

  // Past shows with a fee that hasn't been marked received yet.
  const waiting = settings.features.receivables
    ? moneyShows
        .filter(s => s.fee != null && s.fee > 0 && !s.fee_received && s.show_date && s.show_date <= today)
        .sort((a, b) => (a.show_date ?? '').localeCompare(b.show_date ?? ''))
        // A fee already listed under Pending payments isn't listed twice.
        .filter(s => !toComeIn(pendingFor(s.id)).length || s.fee! - (showReceived[s.id] ?? 0) - toComeIn(pendingFor(s.id)).reduce((n, p) => n + p.amount, 0) > 0)
        .map(s => ({ id: s.id, title: s.title, date: s.show_date!, fee: s.fee!, received: showReceived[s.id] ?? 0 }))
    : []

  const tools = [
    settings.features.projects && { href: '/finance/projects', label: 'Projects', icon: FolderKanban },
    settings.features.recurring && { href: '/finance/recurring', label: 'Repeating', icon: Repeat },
    { href: '/finance/reports', label: 'Reports', icon: PieChart },
  ].filter(Boolean) as { href: string; label: string; icon: typeof PieChart }[]

  const budgetProgress = (budgets ?? []).map(b => computeBudgetProgress(b, budgetEntries, today))
  const unallocated = unallocatedFund(memberTotal, budgetProgress)
  const isTreasurer = await isCurrentTreasurer()
  const memberNames = Object.fromEntries(profiles.map(p => [p.id, p.display_name ?? 'Member']))

  const memberOptions = profiles.map(p => ({ id: p.id, name: p.id === user?.id ? 'You' : (p.display_name ?? 'Member'), isYou: p.id === user?.id })).sort((a, b) => Number(b.isYou) - Number(a.isYou))
  const myPendingPayments = user ? pendingPayments.filter(p => p.from_member === user.id) : []
  // Payouts waiting on a band account are the treasurer's to hand out; whoever's owed one also sees it, to say they got it.
  const canRunAccounts = !!ctx && isFinanceApprover(ctx.current)
  const accountPayouts = pendingPayments.filter(p => p.from_account)
  const owedToMe = user ? pendingPayments.filter(p => p.to_member === user.id && !(canRunAccounts && p.from_account)) : []
  const accountInfo = accounts.map(a => ({ id: a.id, name: a.name }))
  const payerChoices = [...(canRunAccounts ? accounts.filter(a => !a.archived).map(a => ({ id: accountValue(a.id), name: a.name })) : []), ...memberOptions]

  return (
    <FinanceExtrasProvider projects={projects} knownTags={knownTags} accounts={accounts}>
    <RefreshOnReturn />
    <div className="space-y-5">
      <PageHeader
        title="Finance"
        subtitle={<>{settings.fundName} <b className="text-gray-900">{fmtSigned(memberTotal, currency)}</b>{!personalOverview && ` · ${members.length} member${members.length !== 1 ? 's' : ''}`}{accounts.some(a => !a.archived) && ` · ${accounts.filter(a => !a.archived).length} account${accounts.filter(a => !a.archived).length !== 1 ? 's' : ''}`}</>}
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link href="/finance/history" className="inline-flex items-center rounded-md border border-brand-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-brand-50 lg:hidden">
              History
            </Link>
            <ExportModal members={[...profiles.map(p => ({ id: p.id, name: p.display_name ?? 'Member' })), ...accountPickerOptions(accounts)]} />
            {canEditSettings && (
              <Link href="/settings/money" aria-label="Money settings" title="Money settings" className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-brand-200 bg-white text-gray-600 hover:bg-brand-50">
                <Settings2 className="h-4 w-4" />
              </Link>
            )}
            {/* On a phone the header has no room for a fourth button, so Transfer funds sits with the money tools below. */}
            <div className="hidden lg:block">
              <MoveMoneyButton accounts={accounts} members={memberOptions} balances={acctBalances} />
            </div>
            <div className="hidden lg:block">
              <AddTransactionModal members={memberOptions} shows={moneyShows} budgets={budgets ?? []} />
            </div>
          </div>
        }
      />

      {personalOverview && ctx && <PersonalMoneyOverview data={personalOverview} currentId={ctx.current.workspace.id} />}

      {/* Pending payments — a standing reminder until marked paid */}
      <PendingPaymentsBanner payments={myPendingPayments} profiles={profiles} />
      {canRunAccounts && <AccountPayouts payments={accountPayouts} accounts={accountInfo} profiles={profiles} />}
      <OwedToYou payments={owedToMe} accounts={accountInfo} profiles={profiles} />

      <FinanceRequests requests={requests} currentUserId={user?.id ?? ''}
        nameById={Object.fromEntries(profiles.map(p => [p.id, p.display_name ?? 'Member']))}
        showTitleById={Object.fromEntries((shows ?? []).map(s => [s.id, s.title]))} />

      <PendingEntries entries={pendingEntries} members={memberOptions} shows={moneyShows} budgets={budgets ?? []} currentUserId={user?.id ?? ''} canEdit={ctx?.current.sections.finance === 'edit'} />

      <nav aria-label="Money tools" className="flex flex-wrap gap-2">
        {tools.map(t => (
          <Link key={t.href} href={t.href} className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white px-4 py-2 text-sm font-bold text-gray-700 hover:bg-brand-50">
            <t.icon className="h-4 w-4 text-brand-600" /> {t.label}
          </Link>
        ))}
        <div className="lg:hidden">
          <MoveMoneyButton accounts={accounts} members={memberOptions} balances={acctBalances} className="rounded-full border-brand-200 px-4 py-2 font-bold" />
        </div>
      </nav>

      {waiting.length > 0 && <WaitingToBePaid shows={waiting} />}

      {settings.features.accounts && holders.every(h => !h.account) && (
        <div className="rounded-2xl border-2 border-dashed border-brand-200 p-4 text-center">
          <p className="text-sm text-gray-600">Add the band’s bank account or cash box. It shows up in the balances below, just like a member.</p>
          {canEditSettings && (
            <Link href="/settings/money" className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-extrabold text-white hover:bg-brand-700">
              <Plus className="h-4 w-4" />Make an account
            </Link>
          )}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        {/* Balances */}
        <section data-tour="finance-balances" className="rounded-2xl border border-brand-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <SectionLabel>Balances</SectionLabel>
            {settings.features.accounts && (
              <div className="flex items-center gap-2">
                {canEditSettings && (
                  <Link href="/settings/money" className="inline-flex items-center gap-1 text-sm font-extrabold text-brand-600 hover:underline">
                    <Settings2 className="h-3.5 w-3.5" />Accounts
                  </Link>
                )}
              </div>
            )}
          </div>
          <div className="space-y-4">
            {holders.map((m, i) => (
              <div key={m.id}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  {m.account ? (
                    <Link href={`/finance/accounts/${m.account.id}`} className="flex min-w-0 flex-1 items-center gap-2 hover:underline">
                      {m.account.kind === 'cash' ? <Banknote className="h-4 w-4 shrink-0 text-brand-700" /> : <Landmark className="h-4 w-4 shrink-0 text-brand-700" />}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-gray-800">{m.name}{m.account.archived && <span className="ml-2 text-xs font-bold text-gray-400">Archived</span>}</span>
                        <span className="block truncate text-[11px] font-semibold text-gray-500">
                          {m.account.heldBy ? `Account · held by ${memberNameById[m.account.heldBy] ?? 'a member'}` : 'Account · held by the band'}
                          {!m.account.archived && ` · ${checkStatusText(checkState(checks[m.account.id], todayISO()), checks[m.account.id], todayISO())}`}
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-semibold text-gray-800">{m.name}</span>
                  )}
                  <span className={cn('shrink-0 text-sm font-extrabold tabular-nums', m.balance < 0 ? DEBIT_TEXT : 'text-gray-900')}>
                    {fmtSigned(m.balance, currency)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className={cn('h-full rounded-full', m.balance >= 0 ? BAR_FILL : 'bg-red-500')}
                    style={{ width: `${Math.round((Math.abs(m.balance) / maxBal) * 100)}%`, opacity: m.balance >= 0 ? Math.max(0.5, 1 - i * 0.15) : 1 }}
                  />
                </div>
                {!m.account && m.balance < 0 && (() => {
                  const incoming = pendingPayments.filter(p => p.to_member === m.id && p.category === 'balance_reimbursement')
                  const covered = incoming.reduce((s, p) => s + p.amount, 0)
                  return (
                    <div className="mt-1">
                      <p className="text-[11px] font-bold text-red-700">
                        {incoming.length > 0
                          ? `${fmt(covered, currency)} being paid back by ${incoming.map(p => p.from_account ? (accounts.find(a => a.id === p.from_account)?.name ?? 'Account') : nameOf(p.from_member)).join(', ')}`
                          : `${m.name} paid ${fmt(-m.balance, currency)} out of pocket`}
                      </p>
                      {-m.balance - covered > 0.005 && <ReimburseButton memberId={m.id} payers={payerChoices} name={m.name} />}
                    </div>
                  )
                })()}
              </div>
            ))}
          </div>
        </section>

        <BudgetsSection progress={budgetProgress} unallocated={unallocated} isTreasurer={isTreasurer} memberNames={memberNames} />
      </div>

      {/* Unsplit shows */}
      {unsplitShows.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-sans text-sm font-extrabold">
              {unsplitShows.length} unsplit show{unsplitShows.length !== 1 ? 's' : ''}
            </h2>
            <Link href="/finance/split" className="text-sm font-extrabold hover:underline">
              Split now →
            </Link>
          </div>
          <div className="space-y-1.5">
            {unsplitShows.map(s => {
              const net = showNets[s.id] ?? 0
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-semibold">{s.title}</span>
                  <div className="flex shrink-0 items-center gap-4">
                    {s.show_date && <span className="text-amber-700">{new Date(s.show_date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>}
                    <span className={cn('font-extrabold tabular-nums', net < 0 && DEBIT_TEXT)}>
                      {fmtSigned(net, currency)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Recent transactions */}
      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <SectionLabel>Recent entries</SectionLabel>
          <div className="flex gap-4 text-sm font-extrabold text-brand-400 dark:text-emerald-400">
            <Link href="/finance/history" className="hover:underline">History →</Link>
            <Link href="/finance/split-history" className="hover:underline">Split history →</Link>
          </div>
        </div>
        {!recentTxns?.length ? (
          <EmptyState title="Nothing recorded yet" description="Add money in or out with the Add entry button." />
        ) : (
          <div className="divide-y divide-brand-100 overflow-hidden rounded-2xl border border-brand-200 bg-white">
            {recentTxns.map(t => (
              <TransactionRow
                key={t.id}
                transaction={t}
                members={memberOptions}
                shows={moneyShows}
                budgets={budgets ?? []}
                payerName={holderName(t, accounts, nameOf)}
                badge={
                  t.show_id && showTitleById[t.show_id]
                    ? { label: showTitleById[t.show_id], kind: 'show' }
                    : t.category ? { label: categoryText(t.category), kind: 'category' } : undefined
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
    </FinanceExtrasProvider>
  )
}
