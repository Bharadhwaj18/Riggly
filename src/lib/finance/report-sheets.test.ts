import { describe, expect, it } from 'vitest'
import { buildReport, resolvePeriod, type PackEntry } from './report'
import { everythingSheets, type ReportNames } from './report-sheets'

const entry = (o: Partial<PackEntry>): PackEntry => ({
  id: 'x', date: '2026-06-10', amount: 0, category: null, description: '', member_id: 'a', show_id: null, account_id: null,
  created_at: '2026-06-10T10:00:00Z', tags: [], project_id: null, ...o,
})
const names: ReportNames = {
  band: 'Test Band', fundName: 'Band Fund', memberNames: { a: 'Asha' }, accountNames: {}, showTitles: {}, projectNames: { p: 'Album' },
  categoryLabel: k => k ?? 'Uncategorised', generated: '1 July 2026',
}

describe('the full ledger', () => {
  const report = buildReport({
    entries: [
      entry({ id: 'old', date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', amount: 1000 }),
      entry({ id: 'new', amount: -250, description: 'Mixing', project_id: 'p', tags: ['studio'] }),
    ],
    shows: [], runs: [], pending: [], memberNames: names.memberNames, accountNames: {}, categoryLabel: names.categoryLabel, today: '2026-12-01',
  }, resolvePeriod('this-fy', '2026-12-01'))
  const ledger = everythingSheets(report, names).find(s => s.name === 'Ledger')!

  it('carries project, tags and balances, counting money from before the period', () => {
    expect(ledger.rows).toHaveLength(1)
    const row = Object.fromEntries(ledger.columns.map((c, i) => [c.header, ledger.rows[0][i]]))
    expect(row).toMatchObject({ Description: 'Mixing', 'Person or account': 'Asha', Project: 'Album', Tags: '#studio', Amount: -250, 'Balance after': 750, 'Fund after': 750 })
  })
  it('has a value for every column', () => {
    for (const s of everythingSheets(report, names)) for (const r of s.rows) expect(r).toHaveLength(s.columns.length)
  })
})
