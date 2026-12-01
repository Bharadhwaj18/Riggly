import { describe, expect, it } from 'vitest'
import { availableYears, buildCaPack, fyLabel, fyRange, fyStartYear, memberStatement, showTds, type PackEntry, type PackInput, type PackRun, type PackShow } from './ca-pack'

let n = 0
const entry = (o: Partial<PackEntry>): PackEntry => ({
  id: `e${n++}`, date: '2026-06-10', amount: 0, category: null, description: '', member_id: null, show_id: null, account_id: null,
  created_at: '2026-06-10T10:00:00Z', ...o,
})
const show = (o: Partial<PackShow>): PackShow => ({
  id: 's1', title: 'Gig', show_date: '2026-06-10', venue: 'Hall', poc_name: 'Asha', fee: null, fee_received: true, payment_reference: null,
  tds_applicable: false, tds_percentage: null, tds_amount: null, tds_filed: false, tds_certificate_received: false, split_at: null, ...o,
})

const run: PackRun = {
  id: 'r1', created_at: '2026-06-12T10:00:00Z', reconstructed: false,
  shows: [{ id: 's1', title: 'Gig', date: '2026-06-10', net: 9000 }],
  payments: [{ from: 'raga', to: 'harsh', fromName: 'Raga', toName: 'Harsh', amount: 4600, kind: 'transfer', pendingId: 'p1' }],
  report: {
    showTitles: ['Gig'], bandPct: 20, totalNet: 9000, totalBandFund: 1800,
    shows: [{ showTitle: 'Gig', net: 9000, transactions: [], bandFundHolderName: 'Raga', bandFundAmount: 1800,
      cuts: [{ name: 'Raga', cut: 3600, reimbursement: 0 }, { name: 'Harsh', cut: 3600, reimbursement: 1000 }] }],
    rows: [], allBalances: [{ name: 'Raga', balance: 1800 }, { name: 'Harsh', balance: 0 }],
    meta: { mode: 'manual', balancesBefore: [{ name: 'Raga', balance: 10000 }, { name: 'Harsh', balance: -1000 }], involvedByShow: [] },
  },
}

const input = (o: Partial<PackInput> = {}): PackInput => ({
  entries: [
    entry({ date: '2026-06-10', amount: 10000, category: 'show_fee', member_id: 'raga', show_id: 's1' }),
    entry({ date: '2026-06-10', amount: -1000, category: 'reimbursement', member_id: 'harsh', show_id: 's1' }),
    entry({ date: '2026-06-11', amount: 2000, category: 'merch', member_id: 'raga' }),
    entry({ date: '2026-06-12', amount: -3600, category: 'split', member_id: 'raga', show_id: 's1' }),
    entry({ date: '2026-06-13', amount: -500, category: 'transfer', member_id: 'raga' }),
    entry({ date: '2026-06-13', amount: 500, category: 'transfer', member_id: 'harsh' }),
    entry({ date: '2026-02-01', amount: 7000, category: 'misc', member_id: 'raga', created_at: '2026-02-01T10:00:00Z' }),
  ],
  shows: [show({ tds_applicable: true, tds_percentage: 10, tds_certificate_received: false, tds_filed: true })],
  runs: [run],
  pending: [{ from_member: 'raga', from_account: null, to_member: 'harsh', amount: 4600, description: 'Gig', created_at: '2026-06-12T10:00:00Z' }],
  memberNames: { raga: 'Raga', harsh: 'Harsh' },
  accountNames: {},
  categoryLabel: k => k ?? 'Uncategorised',
  today: '2026-12-01',
  ...o,
})

describe('financial year', () => {
  it('runs April to March', () => {
    expect(fyStartYear('2026-04-01')).toBe(2026)
    expect(fyStartYear('2027-03-31')).toBe(2026)
    expect(fyStartYear('2026-03-31')).toBe(2025)
    expect(fyRange(2026)).toEqual(['2026-04-01', '2027-03-31'])
    expect(fyLabel(2026)).toBe('FY 2026-27')
    expect(fyLabel(2099)).toBe('FY 2099-00')
  })
  it('lists the years with something in them, newest first', () => {
    expect(availableYears(input())).toEqual([2026, 2025])
  })
})

describe('showTds', () => {
  it('uses the amount written on the show, else works it out from the rate', () => {
    expect(showTds(show({ tds_applicable: true, tds_amount: 999 }), 9000)).toBe(999)
    expect(showTds(show({ tds_applicable: true, tds_percentage: 10 }), 9000)).toBe(1000)
    expect(showTds(show({ tds_applicable: false, tds_percentage: 10 }), 9000)).toBe(0)
  })
})

describe('buildCaPack', () => {
  const pack = buildCaPack(input(), 2026)

  it('sums the year, leaving out split payouts, moved money and other years', () => {
    expect(pack.summary.showIncomeReceived).toBe(10000)
    expect(pack.summary.tds).toBe(1111.11)
    expect(pack.summary.grossShowIncome).toBe(11111.11)
    expect(pack.summary.otherIncome).toEqual([{ label: 'merch', amount: 2000 }])
    expect(pack.summary.totalIncomeReceived).toBe(12000)
    expect(pack.summary.totalExpenses).toBe(1000)
    expect(pack.summary.net).toBe(11000)
    expect(pack.ledger).toHaveLength(6)
    expect(pack.monthly).toHaveLength(12)
    expect(pack.monthly[0].month).toBe('2026-04')
    expect(pack.monthly[11].month).toBe('2027-03')
    expect(pack.monthly[2]).toEqual({ month: '2026-06', income: 12000, expenses: 1000 })
    expect(pack.expenses).toHaveLength(1)
  })

  it('lists what each person got, keeping money paid back apart from their share', () => {
    expect(pack.earningsByMember).toEqual([
      { member: 'Raga', share: 3600, reimbursed: 0, splits: 1 },
      { member: 'Harsh', share: 3600, reimbursed: 1000, splits: 1 },
    ])
    expect(pack.summary.sharesToMembers).toBe(7200)
    expect(pack.summary.reimbursedToMembers).toBe(1000)
    expect(pack.summary.bandFundAdded).toBe(1800)
  })

  it('has one line per show with TDS and its split', () => {
    expect(pack.shows).toEqual([expect.objectContaining({
      title: 'Gig', received: 10000, tds: 1111.11, gross: 11111.11, expenses: 1000, net: 9000,
      bandFund: 1800, splitDate: '2026-06-12', certificateReceived: 'No', tdsFiled: 'Yes',
    })])
  })

  it('keeps the Band Fund before and after every split, and the year’s opening and closing', () => {
    expect(pack.fundLog).toEqual([
      { splitDate: '2026-06-12', shows: 'Gig', holder: 'Raga', before: 10000, after: 1800, change: -8200, source: 'Recorded at the split' },
      { splitDate: '2026-06-12', shows: 'Gig', holder: 'Harsh', before: -1000, after: 0, change: 1000, source: 'Recorded at the split' },
    ])
    expect(pack.fundTotals).toEqual([{ splitDate: '2026-06-12', shows: 'Gig', total: 1800 }])
    const raga = pack.balances.find(b => b.holder === 'Raga')
    expect(raga).toEqual({ holder: 'Raga', opening: 7000, closing: 14900, change: 7900 })
  })

  it('works the Band Fund out from entries when a split didn’t record it', () => {
    const old = { ...run, report: null, reconstructed: true }
    const p = buildCaPack(input({ runs: [old] }), 2026)
    expect(p.fundLog[0].source).toBe('Worked out from entries')
    expect(p.earnings[0]).toEqual(expect.objectContaining({ member: 'Harsh', share: 4600 }))
  })

  it('lists what is still open', () => {
    expect(pack.open.unpaidSplitPayments).toEqual([{ date: '2026-06-12', from: 'Raga', to: 'Harsh', amount: 4600, description: 'Gig' }])
    expect(pack.open.tdsCertificates).toEqual([{ date: '2026-06-10', title: 'Gig', tds: 1111.11 }])
    expect(pack.open.tdsNotFiled).toEqual([])
    const unpaid = buildCaPack(input({ shows: [show({ id: 's2', title: 'Unpaid', fee: 5000, fee_received: false })] }), 2026)
    expect(unpaid.open.feesNotReceived).toEqual([{ date: '2026-06-10', title: 'Unpaid', fee: 5000 }])
  })

  it('gives one person their own statement', () => {
    const s = memberStatement(pack, 'Harsh')
    expect(s.share).toBe(3600)
    expect(s.reimbursed).toBe(1000)
    expect(s.unpaid).toHaveLength(1)
  })
})
