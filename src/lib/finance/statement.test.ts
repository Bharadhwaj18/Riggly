import { describe, expect, it } from 'vitest'
import { balancesAfter, statementColumns, statementCsv, statementTotals, type StatementRow } from './statement'

const row = (o: Partial<StatementRow> = {}): StatementRow => ({
  date: '2026-06-10', description: 'Strings', member: 'Asha', amount: -500, member_balance: 1500, fund_after: 9000,
  show: '', category: '', project: '', tags: [], ...o,
})

describe('statementCsv', () => {
  it('has everything the History table shows, balances included', () => {
    const [head, line] = statementCsv([row({ show: 'Cafe – Night', category: 'Gear', project: 'Album', tags: ['gear', 'urgent'] })]).replace('\uFEFF', '').split('\n')
    expect(head).toBe('Date,Description,Member,Amount,Member balance,Fund after,Show,Category,Project,Tags')
    expect(line).toBe('"2026-06-10","Strings","Asha",-500,1500,9000,"Cafe – Night","Gear","Album","#gear #urgent"')
  })
  it('escapes quotes, keeps a zero balance, and leaves a missing one blank', () => {
    const csv = statementCsv([row({ description: 'The "big" one, again', member_balance: 0 }), row({ member: 'Unattributed', member_balance: null })])
    expect(csv).toContain('"The ""big"" one, again","Asha",-500,0,9000')
    expect(csv).toContain('"Unattributed",-500,,9000')
  })
  it('opens with the mark Excel needs to read ₹ and accents', () => {
    expect(statementCsv([row()]).charCodeAt(0)).toBe(0xfeff)
  })
})

describe('statementColumns', () => {
  const headers = (rows: StatementRow[], dropEmpty: boolean) => statementColumns(rows, { dropEmpty }).map(c => c.header)
  it('leaves empty extras out of a printed page, never the balances', () => {
    expect(headers([row({ member_balance: null, fund_after: null })], true)).toEqual(['Date', 'Description', 'Member', 'Amount', 'Member balance', 'Fund after'])
    expect(headers([row(), row({ tags: ['gear'] })], true)).toContain('Tags')
  })
  it('always gives a spreadsheet the same columns', () => {
    expect(headers([row()], false)).toHaveLength(10)
  })
})

describe('statementTotals', () => {
  it('adds up like History: no paid-back costs, moves, corrections or money nobody holds', () => {
    const t = (amount: number, category: string | null = null, member_id: string | null = 'a') => ({ amount, category, member_id, account_id: null })
    expect(statementTotals([t(100), t(-30.1), t(-0.2), t(9, 'reimbursement'), t(9, 'transfer'), t(-9, 'correction'), t(9, null, null)])).toEqual({ money_in: 100, money_out: 30.3 })
  })
})

describe('balancesAfter', () => {
  const e = (id: string, amount: number, o = {}) => ({ id, created_at: `2026-06-01T00:00:0${id}`, amount, category: null, member_id: 'a', account_id: null, ...o })
  it('runs in recorded order, per holder, skipping paid-back costs and money nobody holds', () => {
    const after = balancesAfter([
      e('3', -20), e('1', 100), e('2', 50, { member_id: 'b' }),
      e('4', 999, { category: 'reimbursement' }), e('5', 7, { member_id: null }), e('6', 30, { member_id: null, account_id: 'bank' }),
    ])
    expect(['1', '2', '3', '4', '5', '6'].map(id => after.get(id))).toEqual([
      { holder: 100, fund: 100 }, { holder: 50, fund: 150 }, { holder: 80, fund: 130 },
      { holder: 80, fund: 130 }, { holder: null, fund: 130 }, { holder: 30, fund: 160 },
    ])
  })
  it('doesn’t drift on paise', () => {
    expect(balancesAfter([e('1', 0.1), e('2', 0.2)]).get('2')).toEqual({ holder: 0.3, fund: 0.3 })
  })
})
