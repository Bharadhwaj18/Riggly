import autoTable from 'jspdf-autotable'
import { PdfDoc, TABLE_THEME, COLORS, MARGIN, CONTENT_W } from './pdfDoc'
import { todayISO, IST_TIME_ZONE } from '@/lib/shows'
import { APP_NAME, APP_SLUG } from '@/lib/brand'
import { formatMoneyPdf } from '@/lib/finance/settings'
import type { Report, memberStatement } from '@/lib/finance/report'
import { fmtDate, rangeText } from '@/lib/finance/report'
import type { Sheet, Cell } from '@/lib/xlsx'
import { statementColumns, type StatementRow, type StatementTotals } from '@/lib/finance/statement'

/** How a workspace names and formats its money in reports. Missing values keep the old defaults. */
export interface ReportMoney { currency?: string; fundName?: string; ruleText?: string }

function applyReportMoney(m?: ReportMoney) {
  currency = m?.currency ?? 'INR'
  fund = m?.fundName ?? 'Band Fund'
}

// jsPDF's built-in Helvetica only covers the Windows-1252 repertoire — the
// Rupee sign (₹), the true minus sign (−), and arrows (→/←) all fall
// outside it and render as garbage glyphs. Stick to "Rs." and a plain
// ASCII hyphen everywhere text is drawn into the PDF.
// Set at the start of each report. Building a PDF is synchronous, so one report never sees another's.
let currency = 'INR'
let fund = 'Band Fund'

function fmt(n: number) {
  return formatMoneyPdf(n, currency)
}
/** A balance or a net: a minus when it's below zero, nothing in front otherwise. */
function plain(n: number) {
  return `${n < 0 ? '-' : ''}${fmt(n)}`
}
function signed(n: number) {
  return `${n >= 0 ? '+' : '-'} ${fmt(n)}`
}
function today(at: Date = new Date()) {
  return at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: IST_TIME_ZONE })
}

/**
 * Column widths for a table with many columns: numbers and dates get exactly the room they need (so an amount never
 * breaks over two lines) and the text columns share what is left. Headings wrap.
 */
function fitColumns(pdf: PdfDoc, head: string[], body: string[][], fixed: boolean[], right: boolean[], fontSize: number, pad: number) {
  const wide = (text: string, bold: boolean) => {
    pdf.doc.setFont('helvetica', bold ? 'bold' : 'normal')
    pdf.doc.setFontSize(fontSize)
    return pdf.doc.getTextWidth(text)
  }
  return Object.fromEntries(head.map((h, i) => {
    if (!fixed[i]) return [i, { cellWidth: 'auto' as const }]
    const widest = Math.max(...h.split(' ').map(w => wide(w, true)), ...body.map(r => wide(r[i], true)))
    return [i, { cellWidth: widest + pad * 2 + 0.5, halign: right[i] ? 'right' as const : 'left' as const }]
  }))
}

/** The Finance page's "Export": the History table on paper, sideways so every column fits. */
export function buildTransactionStatementPdf(rows: StatementRow[], totals: StatementTotals | null, rangeLabel: string, memberLabel: string, money?: ReportMoney) {
  applyReportMoney(money)
  const pdf = new PdfDoc({
    title: `${APP_NAME} Finance Statement`,
    subtitleLines: [`${rangeLabel} · ${memberLabel}`, `Generated ${today()}`],
    footerNote: `${APP_NAME} Finance Statement`,
    landscape: true,
  })

  const cols = statementColumns(rows, { dropEmpty: true })
  const head = cols.map(c => c.header)
  const body = rows.map(r => cols.map(c => {
    const v = c.value(r)
    if (v === null) return '-'
    if (typeof v === 'number') return c.header === 'Amount' ? signed(v) : plain(v)
    return c.kind === 'date' ? fmtDate(v) : v
  }))
  const amountCol = head.indexOf('Amount')
  const fontSize = 8, pad = 2
  autoTable(pdf.doc, {
    ...TABLE_THEME,
    styles: { ...TABLE_THEME.styles, fontSize, cellPadding: { top: 1.8, bottom: 1.8, left: pad, right: pad } },
    startY: pdf.y + 2,
    head: [head],
    body,
    columnStyles: fitColumns(pdf, head, body, cols.map(c => c.kind !== 'text'), cols.map(c => c.kind === 'money'), fontSize, pad),
    didParseCell: data => {
      if (cols[data.column.index].kind === 'money') data.cell.styles.halign = 'right'
      if (data.section !== 'body') return
      const v = cols[data.column.index].value(rows[data.row.index])
      if (data.column.index === amountCol) {
        data.cell.styles.textColor = Number(v) >= 0 ? COLORS.positive : COLORS.negative
        data.cell.styles.fontStyle = 'bold'
      } else if (typeof v === 'number' && v < 0) data.cell.styles.textColor = COLORS.negative
    },
    didDrawPage: pdf.onAutoTablePageDrawn,
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY)

  pdf.divider(4, 5)
  if (totals) {
    pdf.keyValueRow('Money in', fmt(totals.money_in), { valueColor: COLORS.positive })
    pdf.keyValueRow('Money out', fmt(totals.money_out), { valueColor: COLORS.negative })
  }
  const net = totals ? totals.money_in - totals.money_out : rows.reduce((s, r) => s + r.amount, 0)
  pdf.keyValueRow(`Net (${rows.length} transaction${rows.length === 1 ? '' : 's'})`, signed(net), {
    bold: true,
    size: 10.5,
    valueColor: net >= 0 ? COLORS.positive : COLORS.negative,
  })

  pdf.save(`${APP_SLUG}-finance-${todayISO()}.pdf`)
}

// ---- Split report -----------------------------------------------------

export interface SplitReportLine {
  showTitle: string
  entitlement: number
  cashPosition: number
  /** A category:'reimbursement' expense (fuel, etc.) for this show, always paid back in full on top of the cut. */
  guaranteedReimbursed: number
  isBandFundHolder: boolean
  bandFundAmount: number
  owedFromShow: number
}

export interface SplitReportRow {
  name: string
  lines: SplitReportLine[]
  owed: number
  /** Made whole once, batch-wide, if fronting money anywhere in this split left their real balance negative — not attributable to any one show, so it's its own column rather than folded into a show's line. */
  balanceTopUp: number
  selfPaid: number
  outgoing: { to: string; amount: number }[]
  incoming: { from: string; amount: number }[]
  newFundBalance: number
}

export interface SplitReportShow {
  showTitle: string
  net: number
  transactions: { description: string; memberName: string | null; amount: number }[]
  /** `reimbursement` is the guaranteed (fuel etc.) portion paid on top of `cut`, funded from this show's Band Fund cut rather than the shared pool. */
  cuts: { name: string; cut: number; reimbursement: number }[]
  bandFundHolderName: string
  bandFundAmount: number
}

export interface BandFundBalance { name: string; balance: number }

export function buildSplitReportPdf(
  showTitles: string[],
  bandPct: number,
  shows: SplitReportShow[],
  rows: SplitReportRow[],
  totalNet: number,
  totalBandFund: number,
  allBalances: BandFundBalance[],
  money?: ReportMoney,
  /** When the split was confirmed. Split history passes it, so a report downloaded later is the same document. */
  splitAt?: string
) {
  applyReportMoney(money)
  const rule = money?.ruleText ?? `${bandPct}% to the ${fund}, then the rest equally among everyone who played`
  const zero = fmt(0)
  const madeOn = splitAt ? new Date(splitAt) : new Date()
  const pdf = new PdfDoc({
    title: `${APP_NAME} Split Report`,
    subtitleLines: [showTitles.join(', '), `${fund} ${bandPct}% · Generated ${today(madeOn)}`],
    footerNote: `${APP_NAME} Split Report`,
  })

  pdf.paragraph(
    `This report covers ${shows.length} show${shows.length === 1 ? '' : 's'}. Each show's money is split: ${rule}. ` +
    `A guaranteed expense (fuel, parking — ` +
    `logged as a reimbursement) is always paid back in full, on top of the cut, for that show. Anyone else who ` +
    `spent their own money on a show is made whole separately: if fronting it anywhere in this split still leaves ` +
    `their real ${fund} balance below ${zero} once every show here is netted together, they're topped up back to ` +
    `exactly ${zero} — shown as its own "Balance Top-up" column below, since it isn't any one show's expense to ` +
    `attribute. Every payment (including someone covering their own share from their own ${fund}) is a ` +
    `straightforward payer-to-recipient debit — nobody is ever credited: money paid out becomes personal the ` +
    `moment it's paid. Each show below is broken down on its own; the overall settlement and everyone's combined ` +
    `${fund} appear at the end.`,
    { gap: 6 }
  )

  // ---- One full section per show -------------------------------------
  for (const s of shows) {
    pdf.showHeading(s.showTitle, fmt(s.net))

    if (s.transactions.length > 0) {
      pdf.subHeading('Cost breakdown')
      const { doc } = pdf
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      for (const t of s.transactions) {
        pdf.ensure(4)
        const label = `${t.description}${t.memberName ? ` (${t.memberName})` : ''}`
        doc.setTextColor(COLORS.sub)
        doc.text(label, MARGIN.left + 2, pdf.y)
        doc.setTextColor(t.amount >= 0 ? COLORS.positive : COLORS.negative)
        const vw = doc.getTextWidth(signed(t.amount))
        doc.text(signed(t.amount), MARGIN.left + CONTENT_W - vw, pdf.y)
        pdf.y += 4
      }
      pdf.y += 3
    }

    pdf.subHeading('Who\'s getting what')
    const whoRows: string[][] = s.cuts.map(c => [
      c.reimbursement > 0.01 ? `${c.name} (incl. ${fmt(c.reimbursement)} paid from pocket)` : c.name,
      fmt(c.cut + c.reimbursement),
    ])
    whoRows.push([`${fund} (${bandPct}%) — kept by ${s.bandFundHolderName}`, fmt(s.bandFundAmount)])
    autoTable(pdf.doc, {
      ...TABLE_THEME,
      startY: pdf.y,
      head: [['Who', 'Amount']],
      body: whoRows,
      columnStyles: { 0: { cellWidth: 'auto' }, 1: { cellWidth: 'wrap', halign: 'right' } },
      didParseCell: data => {
        if (data.section === 'body' && data.row.index === whoRows.length - 1) {
          data.cell.styles.textColor = COLORS.accentDark
          data.cell.styles.fontStyle = 'bold'
        }
      },
      didDrawPage: pdf.onAutoTablePageDrawn,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 8)

    // This show's own line for every person it involved.
    const showLines = rows
      .map(r => ({ r, line: r.lines.find(l => l.showTitle === s.showTitle) }))
      .filter((x): x is { r: SplitReportRow; line: SplitReportLine } => !!x.line)

    pdf.subHeading('At a glance')
    autoTable(pdf.doc, {
      ...TABLE_THEME,
      startY: pdf.y,
      head: [['Member', 'Cut', 'Paid back', 'Owed from this show']],
      body: showLines.map(({ r, line }) => [
        r.name,
        fmt(line.entitlement),
        line.guaranteedReimbursed > 0 ? fmt(line.guaranteedReimbursed) : '—',
        fmt(line.owedFromShow),
      ]),
      columnStyles: {
        0: { cellWidth: 'auto' },
        1: { cellWidth: 'wrap', halign: 'right' },
        2: { cellWidth: 'wrap', halign: 'right' },
        3: { cellWidth: 'wrap', halign: 'right' },
      },
      didParseCell: data => {
        if (data.section === 'body' && data.column.index === 3) {
          data.cell.styles.textColor = COLORS.positive
          data.cell.styles.fontStyle = 'bold'
        }
      },
      didDrawPage: pdf.onAutoTablePageDrawn,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 8)

    pdf.subHeading('Full breakdown, person by person')
    for (const { r, line } of showLines) {
      const lines: { label: string; value: string; valueColor?: string; indent?: boolean; muted?: boolean }[] = []
      lines.push({ label: `${r.name}'s cut`, value: `+ ${fmt(line.entitlement)}`, indent: true })
      if (line.guaranteedReimbursed > 0.01) {
        lines.push({ label: `${r.name} paid from pocket (fuel etc. — paid back in full)`, value: `+ ${fmt(line.guaranteedReimbursed)}`, indent: true, valueColor: COLORS.accentDark })
      }
      if (line.cashPosition < 0) {
        lines.push({ label: `${r.name} paid out of pocket for the show`, value: `- ${fmt(line.cashPosition)}`, indent: true, muted: true })
      }
      if (line.cashPosition > 0) {
        lines.push({ label: `${r.name} collected cash for the show — goes back`, value: `- ${fmt(line.cashPosition)}`, indent: true, valueColor: COLORS.negative })
      }
      if (line.isBandFundHolder) {
        lines.push({ label: `${r.name} is holding this show’s ${fund} share`, value: `+ ${fmt(line.bandFundAmount)}`, indent: true, valueColor: COLORS.accentDark })
      }
      pdf.card({
        title: r.name,
        lines,
        total: { label: 'Owed from this show', value: fmt(line.owedFromShow), valueColor: COLORS.positive },
      })
    }

    pdf.divider(2, 4)
    pdf.keyValueRow('Total from this show', signed(s.net), { bold: true, size: 10 })
    pdf.keyValueRow(fund, fmt(s.bandFundAmount), { valueColor: COLORS.accentDark })
    pdf.keyValueRow('To artists', fmt(s.net - s.bandFundAmount))
    pdf.y += 5
  }

  // ---- Overall breakdown, across every show in this split -------------
  pdf.sectionHeading('Overall breakdown')

  const hasSettlement = rows.some(r => r.selfPaid > 0 || r.outgoing.length > 0)
  if (hasSettlement) {
    pdf.subHeading('Settlement — who pays whom')
    const settleRows: string[][] = []
    for (const r of rows) {
      if (r.selfPaid > 0) settleRows.push([r.name, `${r.name} (self, from ${fund})`, fmt(r.selfPaid)])
      for (const p of r.outgoing) settleRows.push([r.name, p.to, fmt(p.amount)])
    }
    autoTable(pdf.doc, {
      ...TABLE_THEME,
      startY: pdf.y,
      head: [['Pays', 'To', 'Amount']],
      body: settleRows,
      columnStyles: { 0: { cellWidth: 'auto' }, 1: { cellWidth: 'auto' }, 2: { cellWidth: 'wrap', halign: 'right' } },
      didDrawPage: pdf.onAutoTablePageDrawn,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 8)
  }

  pdf.subHeading('Everyone\'s cut, show by show')
  autoTable(pdf.doc, {
    ...TABLE_THEME,
    startY: pdf.y,
    head: [['Member', ...shows.map(s => s.showTitle), 'Balance Top-up', 'Total']],
    body: rows.map(r => [
      r.name,
      ...shows.map(s => {
        const line = r.lines.find(l => l.showTitle === s.showTitle)
        return line ? fmt(line.owedFromShow) : '—'
      }),
      r.balanceTopUp > 0.01 ? fmt(r.balanceTopUp) : '—',
      fmt(r.owed),
    ]),
    columnStyles: { 0: { cellWidth: 'auto' } },
    didParseCell: data => {
      if (data.section === 'body' && data.column.index > 0) data.cell.styles.halign = 'right'
      if (data.section === 'body' && data.column.index === shows.length + 2) {
        data.cell.styles.textColor = COLORS.accentDark
        data.cell.styles.fontStyle = 'bold'
      }
    },
    didDrawPage: pdf.onAutoTablePageDrawn,
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 8)

  pdf.subHeading(`${fund} balances — everyone`)
  pdf.paragraph(`Every member's ${fund} after this split, whether or not they played these shows.`, { size: 8.5, gap: 3 })
  autoTable(pdf.doc, {
    ...TABLE_THEME,
    startY: pdf.y,
    head: [['Member', fund]],
    body: allBalances.map(b => [b.name, b.balance < 0 ? `- ${fmt(b.balance)}` : fmt(b.balance)]),
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 'wrap', halign: 'right' },
    },
    didParseCell: data => {
      if (data.section === 'body' && data.column.index === 1) {
        data.cell.styles.textColor = allBalances[data.row.index]?.balance < 0 ? COLORS.negative : COLORS.accentDark
        data.cell.styles.fontStyle = 'bold'
      }
    },
    didDrawPage: pdf.onAutoTablePageDrawn,
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 8)

  pdf.divider(2, 5)
  pdf.keyValueRow('Total from these shows', signed(totalNet), { bold: true, size: 10.5 })
  pdf.keyValueRow(fund, fmt(totalBandFund), { valueColor: COLORS.accentDark })
  pdf.keyValueRow('To artists', fmt(totalNet - totalBandFund))

  pdf.save(`${APP_SLUG}-split-${madeOn.toLocaleDateString('en-CA', { timeZone: IST_TIME_ZONE })}.pdf`)
}

// ---- Grouped report (Finance → Reports) ---------------------------------

export interface GroupedReportRow { label: string; moneyIn: number; moneyOut: number; net: number }

/** Money in, out and net per group (category, tag, project...) for a period. */
export function buildGroupedReportPdf(input: {
  periodLabel: string
  groupLabel: string
  rows: GroupedReportRow[]
  totals: { moneyIn: number; moneyOut: number; net: number; payouts: number }
  note?: string
  money?: ReportMoney
}) {
  applyReportMoney(input.money)
  const pdf = new PdfDoc({
    title: `${APP_NAME} Money Report`,
    subtitleLines: [`${input.periodLabel} · by ${input.groupLabel.toLowerCase()}`, `Generated ${today()}`],
    footerNote: `${APP_NAME} Money Report`,
  })

  autoTable(pdf.doc, {
    ...TABLE_THEME,
    startY: pdf.y + 2,
    head: [[input.groupLabel, 'Money in', 'Money out', 'Net']],
    body: input.rows.map(r => [r.label, fmt(r.moneyIn), fmt(r.moneyOut), signed(r.net)]),
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 'wrap', halign: 'right' },
      2: { cellWidth: 'wrap', halign: 'right' },
      3: { cellWidth: 'wrap', halign: 'right' },
    },
    didParseCell: data => {
      if (data.section === 'body' && data.column.index === 3) {
        data.cell.styles.textColor = input.rows[data.row.index].net >= 0 ? COLORS.positive : COLORS.negative
        data.cell.styles.fontStyle = 'bold'
      }
    },
    didDrawPage: pdf.onAutoTablePageDrawn,
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY)

  pdf.divider(4, 5)
  pdf.keyValueRow('Money in', fmt(input.totals.moneyIn), { valueColor: COLORS.positive })
  pdf.keyValueRow('Money out', fmt(input.totals.moneyOut), { valueColor: COLORS.negative })
  pdf.keyValueRow('Net', signed(input.totals.net), { bold: true, size: 10.5, valueColor: input.totals.net >= 0 ? COLORS.positive : COLORS.negative })
  if (input.totals.payouts > 0) {
    pdf.keyValueRow('Paid out to members (splits)', fmt(input.totals.payouts))
  }
  if (input.note) pdf.paragraph(input.note, { size: 8, gap: 2 })

  pdf.save(`${APP_SLUG}-report-${todayISO()}.pdf`)
}

// ---- Ready-made reports ------------------------------------------------

function cellText(v: Cell, kind: string | undefined) {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'number') return kind === 'money' ? plain(v) : kind === 'percent' ? `${v}%` : String(v)
  return kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDate(v) : v
}

/** Any report's tables as a PDF: the same tables, with the same columns, as the screen and the Excel file. Wide ones turn the page sideways. */
export function buildSheetsPdf(input: { title: string; period: string; sheets: Sheet[]; fileName: string; money?: ReportMoney }) {
  applyReportMoney(input.money)
  const pdf = new PdfDoc({ title: input.title, subtitleLines: [input.period, `Generated ${today()}`], footerNote: `${APP_NAME} · ${input.title}`, landscape: input.sheets.some(s => s.columns.length > 6) })
  const many = input.sheets.length > 1
  input.sheets.forEach((sheet, si) => {
    const cols = sheet.columns
    if (many || si > 0) pdf.sectionHeading(sheet.name)
    if (sheet.rows.length === 0) { pdf.paragraph('Nothing to show for this period.', { gap: 2 }); return }
    const rows = sheet.total ? [...sheet.rows, sheet.total] : sheet.rows
    const head = cols.map(c => c.header)
    const body = rows.map(r => cols.map((c, i) => cellText(r[i], c.kind)))
    const isNumber = cols.map(c => c.kind === 'money' || c.kind === 'number' || c.kind === 'percent')
    const fontSize = cols.length > 12 ? 6 : cols.length > 6 ? 8 : 9
    const pad = cols.length > 12 ? 1 : cols.length > 6 ? 2 : 3
    autoTable(pdf.doc, {
      ...TABLE_THEME,
      styles: { ...TABLE_THEME.styles, fontSize, cellPadding: { top: 2.2, bottom: 2.2, left: pad, right: pad } },
      startY: pdf.y + 1,
      head: [head],
      body,
      columnStyles: fitColumns(pdf, head, body, cols.map((c, i) => isNumber[i] || c.kind === 'date'), isNumber, fontSize, pad),
      didParseCell: data => {
        if (isNumber[data.column.index]) data.cell.styles.halign = 'right'
        if (sheet.total && data.section === 'body' && data.row.index === rows.length - 1) data.cell.styles.fontStyle = 'bold'
      },
      didDrawPage: pdf.onAutoTablePageDrawn,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 6)
  })
  pdf.save(input.fileName)
}

/** One person's earnings from the band for the period, to hand to their own CA. */
export function buildMemberStatementPdf(report: Report, st: ReturnType<typeof memberStatement>, opts: { band: string; money?: ReportMoney }) {
  applyReportMoney(opts.money)
  const pdf = new PdfDoc({
    title: `${st.member}: earnings from ${opts.band}`,
    subtitleLines: [`${report.label} · ${rangeText(report.range)}`, `Generated ${today()}`],
    footerNote: `${APP_NAME} · ${st.member} · ${report.label}`,
  })
  pdf.keyValueRow('Share from the band (income)', fmt(st.share), { bold: true, size: 10.5 })
  pdf.keyValueRow('Paid back for money spent for the band (not income)', fmt(st.reimbursed))
  if (st.fund) {
    pdf.keyValueRow(`${fund} at the start of the period`, signed(st.fund.opening))
    pdf.keyValueRow(`${fund} at the end of the period`, signed(st.fund.closing))
  }
  const table = (head: string[], body: string[][], right: number[]) => {
    autoTable(pdf.doc, {
      ...TABLE_THEME,
      startY: pdf.y + 1,
      head: [head],
      body,
      columnStyles: Object.fromEntries(head.map((_, i) => [i, right.includes(i) ? { halign: 'right' as const, cellWidth: 'wrap' as const } : { cellWidth: 'auto' as const }])),
      didDrawPage: pdf.onAutoTablePageDrawn,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pdf.syncAfterAutoTable((pdf.doc as any).lastAutoTable.finalY + 6)
  }
  if (st.lines.length) {
    pdf.sectionHeading('Split by split')
    table(['Split date', 'Show(s)', 'Share', 'Paid back'], st.lines.map(l => [fmtDate(l.splitDate), l.note ? `${l.shows} (${l.note})` : l.shows, fmt(l.share), fmt(l.reimbursed)]), [2, 3])
  } else {
    pdf.paragraph('No splits for this person in this period.', { gap: 2 })
  }
  if (st.unpaid.length) {
    pdf.sectionHeading('Still to be paid to you')
    table(['Date', 'From', 'Amount'], st.unpaid.map(p => [fmtDate(p.date), p.from, fmt(p.amount)]), [2])
  }
  pdf.paragraph("The share is what the band split to this person. Amounts are as recorded in the band's books.", { size: 8, gap: 2 })
  const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  pdf.save(`${APP_SLUG}-${slug(st.member)}-${slug(report.label)}.pdf`)
}
