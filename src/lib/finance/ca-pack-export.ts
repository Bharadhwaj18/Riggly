/** Turns a CA pack into Excel tabs. */
import { entryKind, type CaPack, type PackEntry } from './ca-pack'
import type { Sheet } from '@/lib/xlsx'

export interface PackNames {
  band: string
  fundName: string
  memberNames: Record<string, string>
  accountNames: Record<string, string>
  showTitles: Record<string, string>
  categoryLabel: (key: string | null) => string
  generated: string
}

const money = (header: string) => ({ header, kind: 'money' as const })

export function caPackSheets(pack: CaPack, n: PackNames): Sheet[] {
  const period = `${pack.label} (1 April ${pack.from.slice(0, 4)} to 31 March ${pack.to.slice(0, 4)})`
  const intro = (title: string, note?: string) => [`${n.band}: ${title}`, period, ...(note ? [note] : [])]
  const s = pack.summary
  const who = (e: PackEntry) => (e.account_id ? n.accountNames[e.account_id] ?? 'Band account' : e.member_id ? n.memberNames[e.member_id] ?? 'Former member' : '')
  const showOf = (e: PackEntry) => (e.show_id ? n.showTitles[e.show_id] ?? 'Deleted show' : '')

  const summaryRows: (string | number | null)[][] = [
    ['Show income', null],
    ['Show payments received', s.showIncomeReceived],
    ['TDS deducted on shows played this year', s.tds],
    ['Gross show income (received + TDS)', s.grossShowIncome],
    [null, null],
    ['Other income', null],
    ...s.otherIncome.map(o => [o.label, o.amount]),
    ['Total money received', s.totalIncomeReceived],
    [null, null],
    ['Expenses', null],
    ...s.expenses.map(o => [o.label, o.amount]),
    ['Total expenses', s.totalExpenses],
    [null, null],
    ['Net (received minus expenses)', s.net],
    [null, null],
    ['Shared out', null],
    [`Splits made`, s.splits],
    ['Shares paid to members (their income)', s.sharesToMembers],
    ['Paid back to members for money they spent', s.reimbursedToMembers],
    [`Added to the ${n.fundName}`, s.bandFundAdded],
    ['Shows played', s.showsPlayed],
  ]

  return [
    {
      name: 'Summary',
      intro: intro('Year summary for the CA', `Generated ${n.generated}. Amounts in the workspace currency.`),
      columns: [{ header: 'Item', width: 46 }, money('Amount')],
      rows: summaryRows.map(r => (typeof r[1] === 'number' && (r[0] === 'Splits made' || r[0] === 'Shows played') ? [r[0], String(r[1])] : r)),
    },
    {
      name: 'Member earnings',
      intro: intro('What each person got from splits', 'Share is their income from the band. Paid back is money they spent for the band and got back, not income.'),
      columns: [{ header: 'Person', width: 22 }, money('Share (income)'), money('Paid back'), { header: 'Splits', kind: 'number' }],
      rows: pack.earningsByMember.map(m => [m.member, m.share, m.reimbursed, m.splits]),
      total: ['Total', pack.summary.sharesToMembers, pack.summary.reimbursedToMembers, null],
    },
    {
      name: 'Earnings by split',
      intro: intro('Every share, split by split'),
      columns: [{ header: 'Person', width: 22 }, { header: 'Split date', kind: 'date' }, { header: 'Show(s)', width: 40 }, money('Share (income)'), money('Paid back'), { header: 'Note', width: 44 }],
      rows: pack.earnings.map(l => [l.member, l.splitDate, l.shows, l.share, l.reimbursed, l.note ?? '']),
    },
    {
      name: 'Shows and TDS',
      intro: intro('One line per show played this year'),
      columns: [
        { header: 'Date', kind: 'date' }, { header: 'Show', width: 32 }, { header: 'Venue', width: 22 }, { header: 'Contact', width: 18 },
        money('Booked fee'), money('Received'), { header: 'TDS %', kind: 'percent' }, money('TDS'), money('Gross (received + TDS)'),
        { header: 'TDS certificate received' }, { header: 'TDS filed' }, money('Expenses'), money('Net'), money(n.fundName), { header: 'Split date', kind: 'date' }, { header: 'Payment reference', width: 20 },
      ],
      rows: pack.shows.map(x => [x.date, x.title, x.venue, x.contact, x.bookedFee, x.received, x.tdsPercent, x.tds, x.gross, x.certificateReceived, x.tdsFiled, x.expenses, x.net, x.bandFund, x.splitDate, x.paymentRef]),
      total: ['', 'Total', '', '', null, round(pack.shows.reduce((t, x) => t + x.received, 0)), null, pack.summary.tds, round(pack.shows.reduce((t, x) => t + x.gross, 0)), '', '', round(pack.shows.reduce((t, x) => t + x.expenses, 0)), round(pack.shows.reduce((t, x) => t + x.net, 0)), null, '', ''],
    },
    {
      name: 'Expenses',
      intro: intro('Every expense'),
      columns: [{ header: 'Date', kind: 'date' }, { header: 'Category', width: 18 }, { header: 'Description', width: 40 }, { header: 'Paid by', width: 20 }, { header: 'Show', width: 28 }, money('Amount')],
      rows: pack.expenses.map(e => [e.date, n.categoryLabel(e.category), e.description, who(e), showOf(e), -e.amount]),
      total: ['', '', 'Total', '', '', pack.summary.totalExpenses],
    },
    {
      name: 'Ledger',
      intro: intro('Every entry this year', 'Split payouts and moved money aren’t income or spending; they show money changing hands.'),
      columns: [{ header: 'Date', kind: 'date' }, { header: 'Type', width: 14 }, { header: 'Category', width: 18 }, { header: 'Description', width: 40 }, { header: 'Person or account', width: 20 }, { header: 'Show', width: 28 }, money('Amount')],
      rows: pack.ledger.map(e => [e.date, entryKind(e), n.categoryLabel(e.category), e.description, who(e), showOf(e), e.amount]),
    },
    {
      name: `${n.fundName} by split`,
      intro: intro(`${n.fundName} held by each person, before and after every split`, '"After" is once everyone in that split has been paid.'),
      columns: [{ header: 'Split date', kind: 'date' }, { header: 'Show(s)', width: 36 }, { header: 'Held by', width: 22 }, money('Before'), money('After'), money('Change'), { header: 'Source', width: 24 }],
      rows: pack.fundLog.map(l => [l.splitDate, l.shows, l.holder, l.before, l.after, l.change, l.source]),
    },
    {
      name: `${n.fundName} balances`,
      intro: intro(`${n.fundName} at the start and end of the year`),
      columns: [{ header: 'Held by', width: 24 }, money('Opening (1 April)'), money('Closing (31 March)'), money('Change')],
      rows: pack.balances.map(b => [b.holder, b.opening, b.closing, b.change]),
      total: ['Total', round(pack.balances.reduce((t, b) => t + b.opening, 0)), round(pack.balances.reduce((t, b) => t + b.closing, 0)), round(pack.balances.reduce((t, b) => t + b.change, 0))],
    },
    {
      name: 'Still open',
      intro: intro('Not settled yet', `As of ${n.generated}.`),
      columns: [{ header: 'What', width: 26 }, { header: 'Date', kind: 'date' }, { header: 'Details', width: 44 }, money('Amount')],
      rows: [
        ...pack.open.feesNotReceived.map(f => ['Show fee not received', f.date, f.title, f.fee]),
        ...pack.open.unpaidSplitPayments.map(p => ['Split payment not paid', p.date, `${p.from} to ${p.to}: ${p.description}`, p.amount]),
        ...pack.open.tdsCertificates.map(t => ['TDS certificate to collect', t.date, t.title, t.tds]),
        ...pack.open.tdsNotFiled.map(t => ['TDS not filed', t.date, t.title, t.tds]),
      ],
    },
  ]
}

const round = (x: number) => Math.round(x * 100) / 100
