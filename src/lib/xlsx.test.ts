import { describe, expect, it } from 'vitest'
import { buildXlsx, crc32, sheetName } from './xlsx'

const text = (b: Uint8Array) => new TextDecoder().decode(b)

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})

describe('sheetName', () => {
  it('keeps names Excel accepts and unique', () => {
    const taken = new Set<string>()
    expect(sheetName('Show / TDS', taken)).toBe('Show   TDS')
    expect(sheetName('x'.repeat(40), taken)).toHaveLength(31)
    expect(sheetName('Summary', taken)).toBe('Summary')
    expect(sheetName('summary', taken)).toBe('summary 2')
  })
})

describe('buildXlsx', () => {
  const file = buildXlsx([{
    name: 'Ledger', intro: ['Title'],
    columns: [{ header: 'Date', kind: 'date' }, { header: 'What' }, { header: 'Amount', kind: 'money' }],
    rows: [['2026-06-10', 'Fee & <tip>', 1234.5]],
    total: [null, 'Total', 1234.5],
  }])
  const body = text(file)

  it('is a zip with the parts Excel needs', () => {
    expect(file[0]).toBe(0x50); expect(file[1]).toBe(0x4b)
    for (const part of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) expect(body).toContain(part)
  })

  it('writes dates as dates, money as numbers and escapes text', () => {
    expect(body).toContain('<v>46183</v>')
    expect(body).toContain('<v>1234.5</v>')
    expect(body).toContain('Fee &amp; &lt;tip&gt;')
  })
})
