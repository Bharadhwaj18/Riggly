/**
 * The Finance "Export": one row per entry with everything the History table shows, in the same order (newest
 * recorded first), so the balance columns read down the page the way they do on screen.
 * The app keeps a copy of this file (src/lib/finance/statement.ts).
 */

export interface StatementRow {
  date: string
  description: string
  member: string
  amount: number
  /** What that member (or account) held once this entry was in. Null for entries that are nobody's. */
  member_balance: number | null
  /** The whole fund once this entry was in. */
  fund_after: number | null
  show: string
  category: string
  project: string
  tags: string[]
}

export interface StatementTotals { money_in: number; money_out: number }

export interface StatementColumn {
  header: string
  kind: 'date' | 'text' | 'money'
  value: (r: StatementRow) => string | number | null
}

const ALL: (StatementColumn & { optional?: boolean })[] = [
  { header: 'Date', kind: 'date', value: r => r.date },
  { header: 'Description', kind: 'text', value: r => r.description },
  { header: 'Member', kind: 'text', value: r => r.member },
  { header: 'Amount', kind: 'money', value: r => r.amount },
  { header: 'Member balance', kind: 'money', value: r => r.member_balance },
  { header: 'Fund after', kind: 'money', value: r => r.fund_after },
  { header: 'Show', kind: 'text', optional: true, value: r => r.show },
  { header: 'Category', kind: 'text', optional: true, value: r => r.category },
  { header: 'Project', kind: 'text', optional: true, value: r => r.project },
  { header: 'Tags', kind: 'text', optional: true, value: r => r.tags.map(t => `#${t}`).join(' ') },
]

/** Every column for a spreadsheet; a printed page leaves out the ones with nothing in them. */
export function statementColumns(rows: StatementRow[], { dropEmpty = false } = {}): StatementColumn[] {
  return ALL.filter(c => !dropEmpty || !c.optional || rows.some(r => c.value(r)))
}

/** Starts with a byte-order mark, so Excel reads ₹, – and accented names properly. */
export function statementCsv(rows: StatementRow[]): string {
  const cell = (v: string | number | null) => (v === null ? '' : typeof v === 'number' ? String(v) : `"${v.replace(/"/g, '""')}"`)
  const cols = statementColumns(rows)
  return '\uFEFF' + [cols.map(c => c.header).join(','), ...rows.map(r => cols.map(c => cell(c.value(r))).join(','))].join('\n')
}

/** Money in and out as History adds it up: paid-back costs, moved money, corrections and money nobody holds don't count. */
export function statementTotals(entries: { amount: number; category: string | null; member_id: string | null; account_id: string | null }[]): StatementTotals {
  let money_in = 0, money_out = 0
  for (const e of entries) {
    if (!(e.account_id ?? e.member_id) || ['reimbursement', 'transfer', 'correction'].includes(e.category ?? '')) continue
    if (e.amount > 0) money_in += e.amount
    else money_out -= e.amount
  }
  return { money_in: Math.round(money_in * 100) / 100, money_out: Math.round(money_out * 100) / 100 }
}

interface BalanceEntry {
  id: string
  created_at: string
  amount: number
  category: string | null
  member_id: string | null
  account_id: string | null
}

/**
 * The balances after each entry, by entry id, worked out the way the database does for History (finance_history):
 * in the order entries were recorded, leaving out paid-back costs, and counting only money somebody holds.
 * Needs every entry, not just the ones being shown.
 */
export function balancesAfter(entries: BalanceEntry[]): Map<string, { holder: number | null; fund: number }> {
  const round = (n: number) => Math.round(n * 100) / 100
  const held = new Map<string, number>()
  const out = new Map<string, { holder: number | null; fund: number }>()
  let fund = 0
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  for (const e of [...entries].sort((a, b) => cmp(a.created_at, b.created_at) || cmp(a.id, b.id))) {
    const holder = e.account_id ?? e.member_id
    const counts = e.category !== 'reimbursement'
    if (holder && counts) {
      fund = round(fund + e.amount)
      held.set(holder, round((held.get(holder) ?? 0) + e.amount))
    }
    out.set(e.id, { holder: holder ? held.get(holder) ?? 0 : null, fund })
  }
  return out
}
