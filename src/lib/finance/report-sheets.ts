/**
 * The tables behind each ready-made report. One definition feeds the screen, Excel, PDF and CSV, so what you see
 * is exactly what you download.
 */
import { entryKind, rangeText, type PackEntry, type Report } from './report'
import type { Sheet } from '@/lib/xlsx'

export type Preset = 'overview' | 'shows' | 'splits' | 'earnings' | 'expenses' | 'fund' | 'tds' | 'open' | 'totals'

export const PRESETS: { key: Preset; label: string; blurb: string }[] = [
  { key: 'overview', label: 'Overview', blurb: 'The period at a glance.' },
  { key: 'shows', label: 'By show', blurb: 'One line per show: what came in, what went out, the fund’s part and each person’s share.' },
  { key: 'splits', label: 'Split record', blurb: 'Every split: who got what, and what is paid or still pending.' },
  { key: 'earnings', label: 'Earnings by person', blurb: 'What each person got from splits, and what was paid back to them.' },
  { key: 'expenses', label: 'Expenses', blurb: 'Where the money went, and who paid.' },
  { key: 'fund', label: 'Band Fund', blurb: 'Everyone’s Band Fund before and after each split.' },
  { key: 'tds', label: 'TDS tracker', blurb: 'TDS on each show, and whether the certificate and filing are done.' },
  { key: 'open', label: 'Still open', blurb: 'Money not received or not paid yet, as of today.' },
  { key: 'totals', label: 'Totals by…', blurb: 'Money in and out grouped by category, tag, project, person, month or show.' },
]

export interface ReportNames {
  band: string
  fundName: string
  memberNames: Record<string, string>
  accountNames: Record<string, string>
  showTitles: Record<string, string>
  projectNames: Record<string, string>
  categoryLabel: (key: string | null) => string
  generated: string
}

const money = (header: string) => ({ header, kind: 'money' as const })
const round = (x: number) => Math.round(x * 100) / 100

export function reportSheets(preset: Preset, r: Report, n: ReportNames): Sheet[] {
  const period = `${r.label} (${rangeText(r.range)})`
  const intro = (title: string, note?: string) => [`${n.band}: ${title}`, period, ...(note ? [note] : [])]
  const who = (e: PackEntry) => (e.account_id ? n.accountNames[e.account_id] ?? 'Band account' : e.member_id ? n.memberNames[e.member_id] ?? 'Former member' : '')
  const showOf = (e: PackEntry) => (e.show_id ? n.showTitles[e.show_id] ?? 'Deleted show' : '')
  const s = r.summary

  switch (preset) {
    case 'overview': case 'totals': {
      const rows: (string | number | null)[][] = [
        ['Show income', null],
        ['Show payments received', s.showIncomeReceived],
        ['TDS deducted on shows in this period', s.tds],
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
        ['Splits made', `${s.splits}`],
        ['Shares paid to members (their income)', s.sharesToMembers],
        ['Paid back to members for money they spent', s.reimbursedToMembers],
        [`Added to the ${n.fundName}`, s.bandFundAdded],
        ['Shows', `${s.showsPlayed}`],
      ]
      return [{ name: 'Summary', intro: intro('Summary', `Generated ${n.generated}.`), columns: [{ header: 'Item', width: 46 }, money('Amount')], rows }]
    }

    case 'shows':
      return [
        {
          name: 'Shows',
          intro: intro('Breakdown by show', 'Each show’s own money, whatever dates its entries have. Shows are picked by the show date.'),
          columns: [
            { header: 'Date', kind: 'date' }, { header: 'Show', width: 32 }, { header: 'Venue', width: 22 }, { header: 'Contact', width: 18 },
            money('Booked fee'), money('Received'), { header: 'TDS %', kind: 'percent' }, money('TDS'), money('Gross (received + TDS)'),
            { header: 'TDS certificate' }, { header: 'TDS filed' }, money('Expenses'), money('Net'), money(n.fundName), { header: 'Split date', kind: 'date' }, { header: 'Payment reference', width: 20 },
          ],
          rows: r.shows.map(x => [x.date, x.title, x.venue, x.contact, x.bookedFee, x.received, x.tdsPercent, x.tds, x.gross, x.certificateReceived, x.tdsFiled, x.expenses, x.net, x.bandFund, x.splitDate, x.paymentRef]),
          total: ['', 'Total', '', '', null, round(r.shows.reduce((t, x) => t + x.received, 0)), null, round(r.shows.reduce((t, x) => t + x.tds, 0)), round(r.shows.reduce((t, x) => t + x.gross, 0)), '', '', round(r.shows.reduce((t, x) => t + x.expenses, 0)), round(r.shows.reduce((t, x) => t + x.net, 0)), null, '', ''],
        },
        {
          name: 'Each person’s share',
          intro: intro('Each person’s share, show by show'),
          columns: [{ header: 'Date', kind: 'date' }, { header: 'Show', width: 32 }, { header: 'Person', width: 22 }, money('Share (income)'), money('Paid back')],
          rows: r.showShares.map(x => [x.date, x.show, x.person, x.share, x.reimbursed]),
        },
      ]

    case 'splits':
      return [
        {
          name: 'Splits',
          intro: intro('Split record'),
          columns: [{ header: 'Date', kind: 'date' }, { header: 'Show(s)', width: 40 }, money('Total net'), money(n.fundName), { header: 'Transfers', kind: 'number' }, { header: 'Paid', kind: 'number' }, { header: 'Pending', kind: 'number' }, { header: 'Note', width: 26 }],
          rows: r.splits.map(x => [x.date, x.shows, x.totalNet, x.bandFund, x.transfers, x.paid, x.pending, x.rebuilt ? 'Rebuilt from old records' : '']),
        },
        {
          name: 'Payments',
          intro: intro('Who pays whom'),
          columns: [{ header: 'Split date', kind: 'date' }, { header: 'Show(s)', width: 34 }, { header: 'From', width: 20 }, { header: 'To', width: 20 }, money('Amount'), { header: 'Status', width: 18 }],
          rows: r.splitPayments.map(x => [x.splitDate, x.shows, x.from, x.to, x.amount, x.status]),
        },
      ]

    case 'earnings':
      return [
        {
          name: 'By person',
          intro: intro('What each person got', 'Share is their income from the band. Paid back is money they spent for the band and got back, not income.'),
          columns: [{ header: 'Person', width: 22 }, money('Share (income)'), money('Paid back'), { header: 'Splits', kind: 'number' }],
          rows: r.earningsByMember.map(m => [m.member, m.share, m.reimbursed, m.splits]),
          total: ['Total', r.summary.sharesToMembers, r.summary.reimbursedToMembers, null],
        },
        {
          name: 'By split',
          intro: intro('Every share, split by split'),
          columns: [{ header: 'Person', width: 22 }, { header: 'Split date', kind: 'date' }, { header: 'Show(s)', width: 40 }, money('Share (income)'), money('Paid back'), { header: 'Note', width: 44 }],
          rows: r.earnings.map(l => [l.member, l.splitDate, l.shows, l.share, l.reimbursed, l.note ?? '']),
        },
      ]

    case 'expenses':
      return [
        {
          name: 'By category',
          intro: intro('Expenses'),
          columns: [{ header: 'Category', width: 26 }, money('Spent')],
          rows: s.expenses.map(o => [o.label, o.amount]),
          total: ['Total', s.totalExpenses],
        },
        {
          name: 'Every expense',
          intro: intro('Every expense'),
          columns: [{ header: 'Date', kind: 'date' }, { header: 'Category', width: 18 }, { header: 'Description', width: 40 }, { header: 'Paid by', width: 20 }, { header: 'Show', width: 28 }, money('Amount')],
          rows: r.expenses.map(e => [e.date, n.categoryLabel(e.category), e.description, who(e), showOf(e), -e.amount]),
          total: ['', '', 'Total', '', '', s.totalExpenses],
        },
      ]

    case 'fund':
      return [
        {
          name: `${n.fundName} by split`,
          intro: intro(`${n.fundName} held by each person, before and after every split`, '"After" is once everyone in that split has been paid.'),
          columns: [{ header: 'Split date', kind: 'date' }, { header: 'Show(s)', width: 36 }, { header: 'Held by', width: 22 }, money('Before'), money('After'), money('Change'), { header: 'Source', width: 24 }],
          rows: r.fundLog.map(l => [l.splitDate, l.shows, l.holder, l.before, l.after, l.change, l.source]),
        },
        {
          name: `${n.fundName} balances`,
          intro: intro(`${n.fundName} at the start and end of the period`),
          columns: [{ header: 'Held by', width: 24 }, money('At the start'), money('At the end'), money('Change')],
          rows: r.balances.map(b => [b.holder, b.opening, b.closing, b.change]),
          total: ['Total', round(r.balances.reduce((t, b) => t + b.opening, 0)), round(r.balances.reduce((t, b) => t + b.closing, 0)), round(r.balances.reduce((t, b) => t + b.change, 0))],
        },
      ]

    case 'tds':
      return [{
        name: 'TDS',
        intro: intro('TDS by show'),
        columns: [{ header: 'Date', kind: 'date' }, { header: 'Show', width: 32 }, money('Received'), { header: 'TDS %', kind: 'percent' }, money('TDS'), money('Gross (received + TDS)'), { header: 'Certificate' }, { header: 'Filed' }],
        rows: r.tds.map(t => [t.date, t.title, t.received, t.percent, t.tds, t.gross, t.certificate ? 'Yes' : 'No', t.filed ? 'Yes' : 'No']),
        total: ['', 'Total', round(r.tds.reduce((t, x) => t + x.received, 0)), null, round(r.tds.reduce((t, x) => t + x.tds, 0)), round(r.tds.reduce((t, x) => t + x.gross, 0)), '', ''],
      }]

    case 'open':
      return [{
        name: 'Still open',
        intro: intro('Not settled yet', `As of ${n.generated}, whatever period is picked.`),
        columns: [{ header: 'What', width: 28 }, { header: 'Date', kind: 'date' }, { header: 'Details', width: 44 }, money('Amount')],
        rows: [
          ...r.open.feesNotReceived.map(f => ['Show fee not received', f.date, f.title, f.fee]),
          ...r.open.unpaidSplitPayments.map(p => ['Split payment not paid', p.date, `${p.from} to ${p.to}: ${p.description}`, p.amount]),
          ...r.open.tdsCertificates.map(t => ['TDS certificate to collect', t.date, t.title, t.tds]),
          ...r.open.tdsNotFiled.map(t => ['TDS not filed', t.date, t.title, t.tds]),
          ...r.open.negativeBalances.map(b => [`${n.fundName} below zero`, '', b.holder, b.balance]),
        ],
      }]
  }
}

/** Every table, plus the full ledger: the "download everything" file. */
export function everythingSheets(r: Report, n: ReportNames): Sheet[] {
  const ledger: Sheet = {
    name: 'Ledger',
    intro: [`${n.band}: Every entry`, `${r.label} (${rangeText(r.range)})`, 'Split payouts and moved money aren’t income or spending; they show money changing hands.', 'Balances are in the order entries were recorded, as in History.'],
    columns: [{ header: 'Date', kind: 'date' }, { header: 'Type', width: 14 }, { header: 'Category', width: 18 }, { header: 'Description', width: 40 }, { header: 'Person or account', width: 20 }, { header: 'Show', width: 28 }, { header: 'Project', width: 18 }, { header: 'Tags', width: 18 }, money('Amount'), money('Balance after'), money('Fund after')],
    rows: r.ledger.map(e => [
      e.date, entryKind(e), n.categoryLabel(e.category), e.description,
      e.account_id ? n.accountNames[e.account_id] ?? 'Band account' : e.member_id ? n.memberNames[e.member_id] ?? 'Former member' : '',
      e.show_id ? n.showTitles[e.show_id] ?? 'Deleted show' : '',
      e.project_id ? n.projectNames[e.project_id] ?? 'Deleted project' : '', e.tags.map(t => `#${t}`).join(' '),
      e.amount, r.ledgerBalances.get(e.id)?.holder ?? null, r.ledgerBalances.get(e.id)?.fund ?? null,
    ]),
  }
  return [
    ...(['overview', 'shows', 'splits', 'earnings', 'expenses', 'fund', 'tds', 'open'] as Preset[]).flatMap(p => reportSheets(p, r, n)),
    ledger,
  ]
}
