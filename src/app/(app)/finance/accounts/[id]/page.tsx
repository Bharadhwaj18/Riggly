import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Banknote, ChevronLeft, Landmark } from 'lucide-react'
import { sectionGuard } from '@/lib/section-guard'
import { createClient } from '@/lib/supabase/server'
import { requireWorkspaceId } from '@/lib/workspace'
import { getCachedAllProfiles, getCachedFinanceAccounts, getCachedFinanceSettings, getCachedFinanceProjects, getCachedFinanceTotals, getCachedUser } from '@/lib/data'
import { accountValue } from '@/lib/finance/accounts'
import { byId, historyFromParams, loadHistory } from '@/lib/finance/ledger'
import { ShowMore } from '@/components/finance/ShowMore'
import { checkState, toCheck } from '@/lib/finance/reconcile'
import { todayISO } from '@/lib/shows'
import { CheckBalanceButton, CheckChip, CheckHistory } from '@/components/finance/BalanceCheck'
import { categoryLabel } from '@/lib/finance/settings'
import { FinanceExtrasProvider } from '@/components/finance/FinanceSettingsContext'
import { AddTransactionModal } from '@/components/finance/AddTransactionModal'
import { MoveMoneyButton } from '@/components/finance/MoveMoneyButton'
import { TransactionRow } from '@/components/finance/TransactionRow'
import { fmtSigned } from '@/components/finance/money'
import { EmptyState } from '@/components/ui/EmptyState'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { cn } from '@/lib/utils'

interface Props { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

/** One account: what it holds, and every entry that touched it, newest first, with the balance after each. */
export default async function AccountPage({ params, searchParams }: Props) {
  const denied = await sectionGuard('finance')
  if (denied) return denied
  const { id } = await params
  const { show } = historyFromParams(await searchParams)
  const supabase = await createClient()
  const ws = await requireWorkspaceId()

  const [settings, allAccounts, profiles, { data: { user } }, projects, totals, page, { data: shows }, { data: budgets }, { data: checkRows }] = await Promise.all([
    getCachedFinanceSettings(),
    getCachedFinanceAccounts(),
    getCachedAllProfiles(),
    getCachedUser(),
    getCachedFinanceProjects(),
    getCachedFinanceTotals(),
    loadHistory(supabase, ws, { holder: accountValue(id) }, show),
    supabase.from('shows').select('*').eq('workspace_id', ws),
    supabase.from('budgets').select('*').eq('workspace_id', ws).order('created_at', { ascending: true }),
    supabase.from('finance_account_checks').select('*').eq('workspace_id', ws).eq('account_id', id).order('checked_on', { ascending: false }).order('created_at', { ascending: false }).limit(10),
  ])
  const account = allAccounts.find(a => a.id === id)
  if (!settings.features.accounts || !account) notFound()

  const currency = settings.currency
  const accounts = allAccounts
  const nameById = Object.fromEntries(profiles.map(p => [p.id, p.id === user?.id ? 'You' : (p.display_name ?? 'Member')]))
  const members = profiles.map(p => ({ id: p.id, name: nameById[p.id], isYou: p.id === user?.id })).sort((a, b) => Number(b.isYou) - Number(a.isYou))
  const showTitleById = Object.fromEntries((shows ?? []).map(s => [s.id, s.title]))

  const balance = byId(totals.accounts, a => a.balance)[id] ?? 0
  const checks = (checkRows ?? []).map(toCheck)
  const today = todayISO()
  const state = checkState(checks[0], today)
  const Icon = account.kind === 'cash' ? Banknote : Landmark

  return (
    <FinanceExtrasProvider projects={projects} knownTags={totals.tags} accounts={accounts}>
      <div className="space-y-5">
        <Link href="/finance" className="inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-gray-700"><ChevronLeft className="h-4 w-4" /> Finance</Link>

        <section className="rounded-2xl bg-hero p-5 text-hero-fg">
          <p className="flex items-center gap-2 text-sm font-bold opacity-85">
            <Icon className="h-4 w-4" />{account.name} · {account.heldBy ? `held by ${nameById[account.heldBy] ?? 'a member'}` : 'held by the band'}
            {account.archived && <span className="rounded-full bg-hero-fg/15 px-2 py-0.5 text-xs">Archived</span>}
          </p>
          <p className={cn('mt-2 font-display text-4xl font-bold tabular-nums', balance < 0 && 'text-red-200')}>{fmtSigned(balance, currency)}</p>
          {account.upiId && <p className="mt-1 text-xs font-semibold opacity-80">UPI {account.upiId}</p>}
          {!account.archived && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <AddTransactionModal presetHolder={accountValue(account.id)} members={members} shows={shows ?? []} budgets={budgets ?? []} />
              <MoveMoneyButton accounts={accounts} members={members} balances={{ [account.id]: balance }} from={accountValue(account.id)} />
              <CheckBalanceButton accountId={account.id} accountName={account.name} recorded={balance} today={today} />
            </div>
          )}
          <div className="mt-3"><CheckChip state={state} last={checks[0]} today={today} /></div>
        </section>

        {checks.length > 0 && (
          <section>
            <SectionLabel className="mb-3">Bank checks</SectionLabel>
            <CheckHistory checks={checks} nameById={nameById} />
          </section>
        )}

        <section>
          <SectionLabel className="mb-3">This account</SectionLabel>
          {page.rows.length === 0 ? (
            <EmptyState title="Nothing in this account yet" description="Add money in with a show fee or a top-up, and it appears here." />
          ) : (
            <div className="divide-y divide-brand-100 overflow-hidden rounded-2xl border border-brand-200 bg-white">
              {page.rows.map(t => (
                <TransactionRow
                  key={t.id}
                  transaction={t}
                  members={members}
                  shows={shows ?? []}
                  budgets={budgets ?? []}
                  payerName={`Added by ${nameById[t.recorded_by] ?? 'a member'}`}
                  afterMemberBalance={t.after_holder ?? undefined}
                  badge={t.show_id && showTitleById[t.show_id] ? { label: showTitleById[t.show_id], kind: 'show' } : t.category ? { label: categoryLabel(settings, t.category), kind: 'category' } : undefined}
                />
              ))}
            </div>
          )}
          <ShowMore shown={page.rows.length} count={page.count} />
          <p className="mt-2 px-1 text-xs text-gray-500">The grey number under each entry is the balance after it.</p>
        </section>
      </div>
    </FinanceExtrasProvider>
  )
}
