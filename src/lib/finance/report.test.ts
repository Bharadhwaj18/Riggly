import { describe, expect, it } from 'vitest'
import { buildReport, delta, fyLabel, fyRange, fyStartYear, memberStatement, previousRange, resolvePeriod, showTds, type PackEntry, type PackInput, type PackRun, type PackShow } from './report'

let n = 0
const entry = (o: Partial<PackEntry>): PackEntry => ({
  id: `e${n++}`, date: '2026-06-10', amount: 0, category: null, description: '', member_id: null, show_id: null, account_id: null,
  created_at: '2026-06-10T10:00:00Z', tags: [], project_id: null, ...o,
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
  pending: [{ id: 'p1', from_member: 'raga', from_account: null, to_member: 'harsh', amount: 4600, description: 'Gig', created_at: '2026-06-12T10:00:00Z' }],
  memberNames: { raga: 'Raga', harsh: 'Harsh' },
  accountNames: {},
  categoryLabel: k => k ?? 'Uncategorised',
  today: '2026-12-01',
  ...o,
})

const fy = resolvePeriod('this-fy', '2026-12-01')

describe('financial year', () => {
  it('runs April to March', () => {
    expect(fyStartYear('2026-04-01')).toBe(2026)
    expect(fyStartYear('2027-03-31')).toBe(2026)
    expect(fyStartYear('2026-03-31')).toBe(2025)
    expect(fyRange(2026)).toEqual(['2026-04-01', '2027-03-31'])
    expect(fyLabel(2026)).toBe('FY 2026-27')
    expect(fyLabel(2099)).toBe('FY 2099-00')
  })
})

describe('periods', () => {
  it('resolves the presets from today', () => {
    expect(resolvePeriod('this-month', '2026-12-01')).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'December 2026' })
    expect(resolvePeriod('last-month', '2026-12-01')).toMatchObject({ from: '2026-11-01', to: '2026-11-30' })
    expect(resolvePeriod('last-month', '2027-01-15')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' })
    expect(resolvePeriod('this-quarter', '2026-12-01')).toMatchObject({ from: '2026-10-01', to: '2026-12-31' })
    expect(resolvePeriod('this-fy', '2027-02-01')).toMatchObject({ from: '2026-04-01', to: '2027-03-31', label: 'FY 2026-27' })
    expect(resolvePeriod('last-fy', '2026-12-01')).toMatchObject({ from: '2025-04-01', to: '2026-03-31' })
    expect(resolvePeriod('this-year', '2026-12-01')).toMatchObject({ from: '2026-01-01', to: '2026-12-31', label: '2026' })
  })
  it('takes custom dates and picked shows', () => {
    expect(resolvePeriod('custom', '2026-12-01', { from: '2026-05-01', to: '2026-05-20' })).toMatchObject({ from: '2026-05-01', to: '2026-05-20' })
    expect(resolvePeriod('shows', '2026-12-01', undefined, ['a', 'b'])).toMatchObject({ label: '2 shows', showIds: ['a', 'b'] })
  })
  it('finds the stretch before, and nothing for all time or picked shows', () => {
    expect(previousRange(resolvePeriod('this-month', '2026-12-01'), 'this-month')?.range).toMatchObject({ from: '2026-11-01', to: '2026-11-30' })
    expect(previousRange(resolvePeriod('this-quarter', '2026-12-01'), 'this-quarter')?.range).toMatchObject({ from: '2026-07-01', to: '2026-09-30' })
    expect(previousRange(resolvePeriod('this-fy', '2026-12-01'), 'this-fy')?.range).toMatchObject({ from: '2025-04-01', to: '2026-03-31' })
    expect(previousRange(resolvePeriod('custom', '2026-12-01', { from: '2026-05-11', to: '2026-05-20' }), 'custom')?.range).toMatchObject({ from: '2026-05-01', to: '2026-05-10' })
    expect(previousRange(resolvePeriod('all', '2026-12-01'), 'all')).toBeNull()
    expect(previousRange(resolvePeriod('shows', '2026-12-01', undefined, ['a']), 'shows')).toBeNull()
  })
  it('says up, down, same or new', () => {
    expect(delta(112, 100)).toEqual({ dir: 'up', pct: 12 })
    expect(delta(60, 100)).toEqual({ dir: 'down', pct: 40 })
    expect(delta(0, 0).dir).toBe('same')
    expect(delta(50, 0).dir).toBe('new')
  })
})

describe('showTds', () => {
  it('uses the amount written on the show, else works it out from the rate', () => {
    expect(showTds(show({ tds_applicable: true, tds_amount: 999 }), 9000)).toBe(999)
    expect(showTds(show({ tds_applicable: true, tds_percentage: 10 }), 9000)).toBe(1000)
    expect(showTds(show({ tds_applicable: false, tds_percentage: 10 }), 9000)).toBe(0)
  })
})

describe('buildReport', () => {
  const rep = buildReport(input(), fy)

  it('sums the period, leaving out split payouts, moved money and other periods', () => {
    expect(rep.summary.showIncomeReceived).toBe(10000)
    expect(rep.summary.tds).toBe(1111.11)
    expect(rep.summary.grossShowIncome).toBe(11111.11)
    expect(rep.summary.otherIncome).toEqual([{ label: 'merch', amount: 2000 }])
    expect(rep.summary.totalIncomeReceived).toBe(12000)
    expect(rep.summary.totalExpenses).toBe(1000)
    expect(rep.summary.net).toBe(11000)
    expect(rep.ledger).toHaveLength(6)
    expect(rep.expenses).toHaveLength(1)
  })

  it('charts by month for a long period and by week for a short one', () => {
    expect(rep.series.granularity).toBe('month')
    expect(rep.series.points).toHaveLength(12)
    expect(rep.series.points[2]).toMatchObject({ key: '2026-06', income: 12000, expenses: 1000 })
    const short = buildReport(input(), resolvePeriod('custom', '2026-12-01', { from: '2026-06-01', to: '2026-06-30' }))
    expect(short.series.granularity).toBe('week')
    expect(short.series.points.reduce((t, p) => t + p.income, 0)).toBe(12000)
  })

  it('works for any range, including all time', () => {
    const all = buildReport(input(), resolvePeriod('all', '2026-12-01'))
    expect(all.summary.totalIncomeReceived).toBe(19000)
    const may = buildReport(input(), resolvePeriod('this-month', '2026-05-15'))
    expect(may.summary.totalIncomeReceived).toBe(0)
    expect(may.ledger).toHaveLength(0)
  })

  it('lists what each person got, keeping money paid back apart from their share', () => {
    expect(rep.earningsByMember).toEqual([
      { member: 'Raga', share: 3600, reimbursed: 0, splits: 1 },
      { member: 'Harsh', share: 3600, reimbursed: 1000, splits: 1 },
    ])
    expect(rep.summary.sharesToMembers).toBe(7200)
    expect(rep.summary.reimbursedToMembers).toBe(1000)
    expect(rep.summary.bandFundAdded).toBe(1800)
  })

  it('counts earnings by split date', () => {
    const june = buildReport(input(), resolvePeriod('custom', '2026-12-01', { from: '2026-06-12', to: '2026-06-12' }))
    expect(june.earningsByMember).toHaveLength(2)
    const before = buildReport(input(), resolvePeriod('custom', '2026-12-01', { from: '2026-06-01', to: '2026-06-11' }))
    expect(before.earningsByMember).toHaveLength(0)
  })

  it('has one line per show with TDS and its split', () => {
    expect(rep.shows).toEqual([expect.objectContaining({
      title: 'Gig', received: 10000, tds: 1111.11, gross: 11111.11, expenses: 1000, net: 9000,
      bandFund: 1800, splitDate: '2026-06-12', certificateReceived: 'No', tdsFiled: 'Yes',
    })])
  })

  it('keeps the Band Fund before and after every split, and the period’s opening and closing', () => {
    expect(rep.fundLog).toEqual([
      { splitDate: '2026-06-12', shows: 'Gig', holder: 'Raga', before: 10000, after: 1800, change: -8200, source: 'Recorded at the split' },
      { splitDate: '2026-06-12', shows: 'Gig', holder: 'Harsh', before: -1000, after: 0, change: 1000, source: 'Recorded at the split' },
    ])
    expect(rep.fundTotals).toEqual([{ splitDate: '2026-06-12', shows: 'Gig', total: 1800 }])
    expect(rep.balances.find(b => b.holder === 'Raga')).toEqual({ holder: 'Raga', opening: 7000, closing: 14900, change: 7900 })
  })

  it('works the Band Fund out from entries when a split didn’t record it', () => {
    const old = { ...run, report: null, reconstructed: true }
    const p = buildReport(input({ runs: [old] }), fy)
    expect(p.fundLog[0].source).toBe('Worked out from entries')
    expect(p.earnings[0]).toEqual(expect.objectContaining({ member: 'Harsh', share: 4600 }))
  })

  it('lists what is still open', () => {
    expect(rep.open.unpaidSplitPayments).toEqual([{ date: '2026-06-12', from: 'Raga', to: 'Harsh', amount: 4600, description: 'Gig' }])
    expect(rep.open.tdsCertificates).toEqual([{ date: '2026-06-10', title: 'Gig', tds: 1111.11 }])
    expect(rep.open.tdsNotFiled).toEqual([])
    const unpaid = buildReport(input({ shows: [show({ id: 's2', title: 'Unpaid', fee: 5000, fee_received: false })] }), fy)
    expect(unpaid.open.feesNotReceived).toEqual([{ date: '2026-06-10', title: 'Unpaid', fee: 5000 }])
  })

  it('narrows to a category', () => {
    const merch = buildReport(input(), fy, { category: 'merch' })
    expect(merch.summary.totalIncomeReceived).toBe(2000)
    expect(merch.summary.totalExpenses).toBe(0)
  })

  it('narrows to a person: their own entries and their own shares', () => {
    const harsh = buildReport(input(), fy, { memberId: 'harsh' })
    expect(harsh.summary.totalExpenses).toBe(1000)
    expect(harsh.summary.totalIncomeReceived).toBe(0)
    expect(harsh.earningsByMember.map(e => e.member)).toEqual(['Harsh'])
  })

  it('narrows to picked shows, whatever their dates', () => {
    const picked = buildReport(input(), resolvePeriod('shows', '2026-12-01', undefined, ['s1']))
    expect(picked.summary.showIncomeReceived).toBe(10000)
    expect(picked.summary.otherIncome).toEqual([])
    expect(picked.shows).toHaveLength(1)
    const none = buildReport(input(), resolvePeriod('shows', '2026-12-01', undefined, ['nope']))
    expect(none.shows).toHaveLength(0)
    expect(none.summary.totalIncomeReceived).toBe(0)
  })

  it('shows a member only their own side', () => {
    const mine = buildReport(input(), fy, {}, { onlyMember: { id: 'harsh', name: 'Harsh' } })
    expect(mine.earningsByMember.map(e => e.member)).toEqual(['Harsh'])
    expect(mine.fundLog.every(l => l.holder === 'Harsh')).toBe(true)
    expect(mine.balances.every(b => b.holder === 'Harsh')).toBe(true)
  })

  it('gives one person their own statement', () => {
    const s = memberStatement(rep, 'Harsh')
    expect(s.share).toBe(3600)
    expect(s.reimbursed).toBe(1000)
    expect(s.unpaid).toHaveLength(1)
  })
})
