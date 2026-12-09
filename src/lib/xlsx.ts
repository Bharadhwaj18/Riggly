/**
 * A small Excel (.xlsx) writer: several sheets of plain rows, with a bold header row, money and date formats,
 * and column widths. An .xlsx file is a zip of XML files; this stores them uncompressed, which every spreadsheet
 * app reads. Enough for reports, without pulling in a spreadsheet library.
 */

export type CellKind = 'text' | 'money' | 'number' | 'percent' | 'date'
export type Cell = string | number | null | undefined

export interface SheetColumn {
  header: string
  kind?: CellKind
  width?: number
  /** Left out of the PDF (which is narrower than a spreadsheet) when false. Always in Excel, CSV and on screen. */
  pdf?: boolean
}
export interface Sheet {
  /** Tab name. Excel allows 31 characters and no : \ / ? * [ ] */
  name: string
  /** Lines above the table, e.g. a title and the period. */
  intro?: string[]
  columns: SheetColumn[]
  rows: Cell[][]
  /** A bold last row, e.g. totals. */
  total?: Cell[]
}

// Style ids, matching the cellXfs list in styles.xml below.
const STYLE = { text: 0, header: 1, money: 2, number: 3, percent: 4, date: 5, bold: 6, boldMoney: 7, title: 8 } as const

const enc = new TextEncoder()

function esc(s: string) {
  // Characters XML 1.0 can't hold at all are dropped.
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function sheetName(name: string, taken: Set<string>) {
  const base = name.replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31) || 'Sheet'
  let out = base, n = 2
  while (taken.has(out.toLowerCase())) out = `${base.slice(0, 28)} ${n++}`
  taken.add(out.toLowerCase())
  return out
}

function colLetter(i: number) {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Days since 1899-12-30, which is how Excel stores a date. */
function excelDate(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return null
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000)
}

function cellXml(ref: string, value: Cell, kind: CellKind, bold: boolean) {
  if (value === null || value === undefined || value === '') return ''
  if (kind === 'date' && typeof value === 'string') {
    const d = excelDate(value)
    if (d !== null) return `<c r="${ref}" s="${STYLE.date}"><v>${d}</v></c>`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const s = kind === 'money' ? (bold ? STYLE.boldMoney : STYLE.money) : kind === 'percent' ? STYLE.percent : kind === 'number' ? STYLE.number : bold ? STYLE.bold : STYLE.text
    return `<c r="${ref}" s="${s}"><v>${kind === 'percent' ? value / 100 : value}</v></c>`
  }
  return `<c r="${ref}" t="inlineStr" s="${bold ? STYLE.bold : STYLE.text}"><is><t xml:space="preserve">${esc(String(value))}</t></is></c>`
}

function sheetXml(sheet: Sheet) {
  const lines: string[] = []
  let r = 1
  for (const line of sheet.intro ?? []) {
    lines.push(`<row r="${r}"><c r="A${r}" t="inlineStr" s="${r === 1 ? STYLE.title : STYLE.text}"><is><t xml:space="preserve">${esc(line)}</t></is></c></row>`)
    r++
  }
  if (sheet.intro?.length) r++
  const headerRow = r
  lines.push(`<row r="${r}">${sheet.columns.map((c, i) => `<c r="${colLetter(i)}${r}" t="inlineStr" s="${STYLE.header}"><is><t xml:space="preserve">${esc(c.header)}</t></is></c>`).join('')}</row>`)
  r++
  const all = sheet.total ? [...sheet.rows, sheet.total] : sheet.rows
  all.forEach((row, ri) => {
    const bold = !!sheet.total && ri === all.length - 1
    lines.push(`<row r="${r}">${row.map((v, i) => cellXml(`${colLetter(i)}${r}`, v, sheet.columns[i]?.kind ?? 'text', bold)).join('')}</row>`)
    r++
  })
  const cols = sheet.columns.map((c, i) => {
    const w = c.width ?? (c.kind === 'money' ? 14 : c.kind === 'date' ? 12 : Math.min(48, Math.max(10, c.header.length + 2)))
    return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
  }).join('')
  const last = `${colLetter(Math.max(0, sheet.columns.length - 1))}${Math.max(headerRow, r - 1)}`
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${lines.join('')}</sheetData>${sheet.rows.length ? `<autoFilter ref="A${headerRow}:${last}"/>` : ''}</worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="165" formatCode="dd mmm yyyy"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF14392B"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6EBE4"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

/** Sheets as CSV text: each sheet's name, its header and its rows, with a blank line between sheets. */
export function sheetsCsv(sheets: Sheet[]): string {
  const q = (v: Cell) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : `"${v.replace(/"/g, '""')}"`)
  return sheets.map(s => [
    ...(sheets.length > 1 ? [q(s.name)] : []),
    s.columns.map(c => q(c.header)).join(','),
    ...s.rows.map(r => r.map(q).join(',')),
    ...(s.total ? [s.total.map(q).join(',')] : []),
  ].join('\n')).join('\n\n')
}

/** Builds the .xlsx file's bytes. */
export function buildXlsx(sheets: Sheet[]): Uint8Array {
  const taken = new Set<string>()
  const names = sheets.map(s => sheetName(s.name, taken))
  const files: { path: string; data: string }[] = [
    { path: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { path: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { path: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { path: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { path: 'xl/styles.xml', data: STYLES },
    ...sheets.map((s, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ]
  return zipStore(files.map(f => ({ path: f.path, data: enc.encode(f.data) })))
}

// ---- zip (stored, no compression) ---------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zipStore(files: { path: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.path)
    const crc = crc32(f.data)
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true)
    lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true)
    lv.setUint32(14, crc, true); lv.setUint32(18, f.data.length, true); lv.setUint32(22, f.data.length, true)
    lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true)
    local.set(name, 30)
    parts.push(local, f.data)

    const cd = new Uint8Array(46 + name.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true)
    cv.setUint32(16, crc, true); cv.setUint32(20, f.data.length, true); cv.setUint32(24, f.data.length, true)
    cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true)
    cd.set(name, 46)
    central.push(cd)
    offset += local.length + f.data.length
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true)
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true)
  const all = [...parts, ...central, end]
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of all) { out.set(p, at); at += p.length }
  return out
}
