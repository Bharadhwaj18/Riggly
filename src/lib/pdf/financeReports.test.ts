import { writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildSheetsPdf, buildTransactionStatementPdf } from './financeReports'
import { PdfDoc } from './pdfDoc'
import { reportSheets, type ReportNames } from '@/lib/finance/report-sheets'
import type { Report } from '@/lib/finance/report'
import type { StatementRow } from '@/lib/finance/statement'

// Set PDF_OUT to a folder to keep the files and look at them.
function printed(make: () => void) {
  let text = ''
  vi.spyOn(PdfDoc.prototype, 'save').mockImplementation(function (this: PdfDoc, name: string) {
    this.finalize()
    text = this.doc.output()
    if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}/${name}`, Buffer.from(this.doc.output('arraybuffer')))
  })
  make()
  return text
}
afterEach(() => vi.restoreAllMocks())

const sideways = (pdf: string) => /MediaBox \[0 0 841\.\d+ 595\.\d+\]/.test(pdf)

describe('the Finance statement', () => {
  const row = (i: number): StatementRow => ({
    date: '2026-06-10', description: i % 3 ? 'Strings and picks' : 'Cab from the venue after load-out, split between two cars', member: 'Asha', amount: i % 2 ? 125000.5 : -4500,
    member_balance: i % 4 ? 123456.5 : -2000, fund_after: 1234567, show: i % 2 ? 'Cafe Night at the Long Name Hall' : '', category: 'Equipment', project: '', tags: i % 5 ? [] : ['gear'],
  })
  const pdf = printed(() => buildTransactionStatementPdf(Array.from({ length: 40 }, (_, i) => row(i)), { money_in: 100, money_out: 40 }, 'All time', 'All members'))

  it('is sideways, with the balances and no empty columns', () => {
    expect(sideways(pdf)).toBe(true)
    for (const t of ['Fund after', 'Category', 'Tags', '1,23,457', '-Rs. 2,000', '12,34,567', 'Money in', 'Money out']) expect(pdf).toContain(t)
    expect(pdf).not.toContain('(Project)')
  })
})

describe('a report’s tables', () => {
  const names = { band: 'Test Band', fundName: 'Band Fund', memberNames: {}, accountNames: {}, showTitles: {}, projectNames: {}, categoryLabel: () => '', generated: '' } as ReportNames
  const show = {
    date: '2026-06-10', title: 'Cafe Night at the Long Name Hall', venue: 'Long Name Hall, Indiranagar', contact: 'Asha Example', bookedFee: 125000, received: 112500, tdsPercent: 10, tds: 12500, gross: 125000,
    certificateReceived: 'Yes', tdsFiled: 'No', expenses: 20500.5, net: 91999.5, bandFund: 18400, splitDate: '2026-06-12', paymentRef: 'UTR000000000000',
  }
  const report = { label: 'This year', range: { from: '2026-04-01', to: '2027-03-31' }, summary: {}, shows: [show, show], showShares: [] } as unknown as Report

  it('prints every column the screen shows', () => {
    const sheets = reportSheets('shows', report, names)
    const pdf = printed(() => buildSheetsPdf({ title: 'By show', period: 'This year', sheets, fileName: 'by-show.pdf' }))
    expect(sideways(pdf)).toBe(true)
    for (const t of ['Venue', 'Contact', 'Booked', 'certificate', 'filed', 'reference', 'Long Name Hall', 'UTR000000000000']) expect(pdf).toContain(t)
  })
  it('keeps narrow tables upright', () => {
    const pdf = printed(() => buildSheetsPdf({ title: 'Small', period: '', fileName: 'small.pdf', sheets: [{ name: 'A', columns: [{ header: 'What' }, { header: 'Amount', kind: 'money' }], rows: [['Fee', 1], ['Loss', -750]] }] }))
    expect(pdf).toContain('-Rs. 750')
    expect(sideways(pdf)).toBe(false)
  })
})
