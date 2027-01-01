// What the database adds up for Finance (finance_totals) and hands out a page at a time (finance_history).
// Nothing here needs every entry in memory, so it stays right however long the ledger gets.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import type { FinanceTransaction } from '@/types/finance'
import { isPayout, isTransfer, type Totals } from './totals'

const round2 = (n: number) => Math.round(n * 100) / 100

export interface CategorySum { category: string | null; money_in: number; money_out: number; entries: number }

export interface FinanceTotals {
  count: number
  members: { id: string; balance: number; fund: number }[]
  accounts: { id: string; balance: number; entries: number }[]
  shows: { id: string; net: number; received: number }[]
  projects: (CategorySum & { id: string })[]
  categories: string[]
  tags: string[]
}

export const NO_TOTALS: FinanceTotals = { count: 0, members: [], accounts: [], shows: [], projects: [], categories: [], tags: [] }

/** Throws if it can't be read: a missing total must never be shown as zero. */
export async function loadFinanceTotals(supabase: SupabaseClient<Database>, workspaceId: string): Promise<FinanceTotals> {
  const { data, error } = await supabase.rpc('finance_totals', { p_ws: workspaceId })
  if (error) throw new Error(error.message)
  return data as unknown as FinanceTotals
}

/** One figure per id, e.g. byId(totals.members, m => m.balance). */
export function byId<T extends { id: string }>(rows: T[], value: (row: T) => number): Record<string, number> {
  return Object.fromEntries(rows.map(r => [r.id, round2(value(r))]))
}

/** The same totals `summarise` gives for a list of entries, from sums per category. */
export function summariseSums(sums: CategorySum[]): Totals {
  let moneyIn = 0, moneyOut = 0, payouts = 0, count = 0
  for (const s of sums) {
    if (isTransfer(s)) continue
    count += s.entries
    if (isPayout(s)) payouts += s.money_out - s.money_in
    else { moneyIn += s.money_in; moneyOut += s.money_out }
  }
  return { moneyIn: round2(moneyIn), moneyOut: round2(moneyOut), net: round2(moneyIn - moneyOut), payouts: round2(payouts), count }
}

// ---- One page of history ------------------------------------------------------------------------------------------

export const HISTORY_PAGE = 100

export interface HistoryFilters {
  dir: 'in' | 'out' | null
  kind: 'show' | 'general' | null
  /** A member id, 'none' (nobody's), or 'acct:<id>'. */
  holder: string | null
  category: string | null
  tag: string | null
  project: string | null
  q: string
}

export type HistoryRow = FinanceTransaction & { after_total: number; after_holder: number | null }
export interface HistoryPage { rows: HistoryRow[]; count: number; money_in: number; money_out: number }

type Params = Record<string, string | string[] | undefined>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The filters and how many entries to show, from the page's address. Anything unexpected is ignored. */
export function historyFromParams(params: Params): { filters: HistoryFilters; show: number } {
  const get = (k: string) => { const v = params[k]; return (Array.isArray(v) ? v[0] : v)?.trim() || null }
  const holder = get('who')
  const project = get('project')
  const show = Math.ceil(Number(get('show') ?? HISTORY_PAGE) / HISTORY_PAGE) * HISTORY_PAGE
  return {
    filters: {
      dir: get('dir') === 'in' ? 'in' : get('dir') === 'out' ? 'out' : null,
      kind: get('type') === 'show' ? 'show' : get('type') === 'general' ? 'general' : null,
      holder: holder && (holder === 'none' || UUID.test(holder.replace(/^acct:/, ''))) ? holder : null,
      category: get('category'),
      tag: get('tag'),
      project: project && UUID.test(project) ? project : null,
      q: (get('q') ?? '').slice(0, 200),
    },
    show: Number.isFinite(show) && show > 0 ? show : HISTORY_PAGE,
  }
}

/** The address for a set of filters ('' when nothing is filtered). */
export function historyQuery(f: HistoryFilters, show = HISTORY_PAGE): string {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set('q', f.q.trim())
  if (f.dir) p.set('dir', f.dir)
  if (f.holder) p.set('who', f.holder)
  if (f.kind) p.set('type', f.kind)
  if (f.category) p.set('category', f.category)
  if (f.tag) p.set('tag', f.tag)
  if (f.project) p.set('project', f.project)
  if (show > HISTORY_PAGE) p.set('show', String(show))
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** `labelOf` turns a category key into its name, so searching "Food" finds entries filed under it ('' is no category). */
export async function loadHistory(supabase: SupabaseClient<Database>, workspaceId: string, f: Partial<HistoryFilters>, limit: number, categories: string[] = [], labelOf: (key: string) => string = k => k, offset = 0): Promise<HistoryPage> {
  const q = f.q?.trim().toLowerCase() ?? ''
  const account = f.holder?.startsWith('acct:') ? f.holder.slice(5) : null
  const { data, error } = await supabase.rpc('finance_history', {
    p_ws: workspaceId, p_limit: limit, p_offset: offset,
    p_dir: f.dir ?? null, p_kind: f.kind ?? null,
    p_member: account ? null : f.holder ?? null, p_account: account,
    p_category: f.category ?? null, p_tag: f.tag ?? null, p_project: f.project ?? null,
    p_q: q || null,
    p_q_categories: q ? ['', ...categories].filter(c => labelOf(c).toLowerCase().includes(q)) : null,
  })
  if (error) throw new Error(error.message)
  return data as unknown as HistoryPage
}

/** Every matching entry with its balances, read in big pages. */
export async function loadAllHistory(supabase: SupabaseClient<Database>, workspaceId: string, f: Partial<HistoryFilters>, pageSize = 5000): Promise<HistoryRow[]> {
  const rows: HistoryRow[] = []
  for (;;) {
    const page = await loadHistory(supabase, workspaceId, f, pageSize, [], k => k, rows.length)
    rows.push(...page.rows)
    if (page.rows.length === 0 || rows.length >= page.count) return rows
  }
}
