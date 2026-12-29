// Every order and sale as one list: website orders, posted orders, one-off and family sales, giveaways and show sales.
// Also the filters for that list and the spreadsheet made from it. Kept free of React so it can be tested on its own.

import { orderRef } from '@/lib/copy'
import { round2, saleTakings, type MerchMove, type MerchSale } from '@/lib/merch'
import { indiaDay, isStage, STAGE_LABELS } from '@/lib/merch-order-stages'
import type { Cell, Sheet, SheetColumn } from '@/lib/xlsx'
import type { Database } from '@/types/database'

type OrderIn = Database['public']['Tables']['merch_online_orders']['Row']
type ShowRef = { id: string; title: string; show_date: string | null } | null
type MoveIn = Pick<MerchMove, 'id' | 'variant_id' | 'qty' | 'reason' | 'date' | 'created_at' | 'created_by' | 'sale_id' | 'order_id' | 'kit_id' | 'note' | 'unit_price'> & { show?: ShowRef }
type SaleIn = MerchSale & { show?: ShowRef }

export type OrderKind = 'website' | 'posted' | 'oneoff' | 'family' | 'giveaway' | 'show'
export const KIND_LABELS: Record<OrderKind, string> = {
  website: 'Website', posted: 'Posted order', oneoff: 'One-off', family: 'Family', giveaway: 'Giveaway', show: 'Show',
}

/** An order's stage, or "handed over" for anything given to the person there and then. */
export type RowStage = keyof typeof ROW_STAGES
export const ROW_STAGES = { ...STAGE_LABELS, handed: 'Handed over', cancelled: 'Cancelled' }

export type RowMoney = keyof typeof MONEY_LABELS
export const MONEY_LABELS = { approved: 'Approved', pending: 'Waiting for approval', unpaid: 'Not paid', free: 'Free', cancelled: 'Cancelled' }

export interface AllOrderLine { item: string; size: string; qty: number; price: number | null }

export interface AllOrderRow {
  key: string
  /** What editing it changes. A lone stock move from before sales were kept can't be edited. */
  ref: { type: 'order'; id: string } | { type: 'sale'; id: string } | { type: 'giveaway'; ids: string[] } | { type: 'none' }
  number: string
  date: string
  created: string
  kind: OrderKind
  stage: RowStage
  customer: string
  phone: string
  email: string
  address: string
  city: string
  state: string
  pincode: string
  lines: AllOrderLine[]
  /** What was charged. A cancelled order keeps it here, but it's never added up. */
  total: number
  money: RowMoney
  method: string
  show: string
  recordedBy: string | null
  carrier: string
  tracking: string
  packed: string
  shipped: string
  delivered: string
  notes: string
}

const day = (iso: string | null | undefined) => (iso ? indiaDay(iso) : '')

function methodOf(s: SaleIn): string {
  return [['Cash', s.cash_amount], ['UPI', s.upi_amount], ['Card', s.card_amount], ['Online', s.online_amount]]
    .filter(([, n]) => Number(n) > 0).map(([name]) => name).join(' + ')
}

export function buildAllOrders({ orders, sales, moves, items, variants, kitShows }: {
  orders: OrderIn[]
  sales: SaleIn[]
  moves: MoveIn[]
  items: { id: string; name: string }[]
  variants: { id: string; item_id: string; label: string }[]
  kitShows: Record<string, ShowRef>
}): AllOrderRow[] {
  const itemName = new Map(items.map(i => [i.id, i.name]))
  const variantById = new Map(variants.map(v => [v.id, v]))
  const saleById = new Map(sales.map(s => [s.id, s]))
  const line = (m: MoveIn): AllOrderLine => {
    const v = variantById.get(m.variant_id)
    return { item: itemName.get(v?.item_id ?? '') ?? 'Removed item', size: v?.label ?? '', qty: -m.qty, price: m.unit_price == null ? null : Number(m.unit_price) }
  }
  const showOf = (x: { show?: ShowRef; kit_id: string | null }) => x.show ?? (x.kit_id ? kitShows[x.kit_id] ?? null : null)
  const blank = {
    customer: '', phone: '', email: '', address: '', city: '', state: '', pincode: '', method: '', show: '', recordedBy: null,
    carrier: '', tracking: '', packed: '', shipped: '', delivered: '', notes: '', stage: 'handed' as RowStage,
  }
  const rows: AllOrderRow[] = []

  const ordered = new Set<string>()
  for (const o of orders) {
    const sale = o.sale_id ? saleById.get(o.sale_id) : undefined
    if (o.sale_id) ordered.add(o.sale_id)
    const cancelled = o.status === 'cancelled'
    const free = o.payment === 'giveaway'
    rows.push({
      key: `order-${o.id}`, ref: { type: 'order', id: o.id }, number: orderRef(o.website_order_id),
      date: day(o.source === 'website' ? o.paid_at ?? o.created_at : o.created_at), created: o.created_at,
      kind: free ? 'giveaway' : o.source === 'website' ? 'website' : 'posted',
      stage: cancelled ? 'cancelled' : isStage(o.status) ? o.status : 'paid',
      customer: o.customer_name, phone: o.phone ?? '', email: o.email ?? '', address: o.address ?? '', city: o.city ?? '', state: o.state ?? '', pincode: o.pincode ?? '',
      lines: (Array.isArray(o.lines) ? (o.lines as { item?: string | null; label?: string | null; qty?: number; price?: number | null }[]) : [])
        .map(l => ({ item: l.item ?? 'Item', size: l.label ?? '', qty: Number(l.qty ?? 0), price: l.price == null ? null : Number(l.price) })),
      total: free ? 0 : Number(o.total),
      money: cancelled ? 'cancelled' : free ? 'free' : o.payment === 'unpaid' ? 'unpaid' : sale?.status === 'approved' ? 'approved' : 'pending',
      method: sale ? methodOf(sale) : o.source === 'website' ? 'Online' : '',
      show: '', recordedBy: o.source === 'website' ? null : o.created_by,
      carrier: o.carrier ?? '', tracking: o.tracking_number ?? '', packed: day(o.packed_at), shipped: day(o.shipped_at), delivered: day(o.delivered_at),
      notes: [o.notes, cancelled && o.cancel_reason ? `Cancelled: ${o.cancel_reason}` : ''].filter(Boolean).join(' · '),
    })
  }

  const linesBySale = new Map<string, AllOrderLine[]>()
  const giveaways = new Map<string, MoveIn[]>()
  for (const m of moves) {
    if (m.sale_id) {
      if (m.reason === 'sale') linesBySale.set(m.sale_id, [...(linesBySale.get(m.sale_id) ?? []), line(m)])
    } else if (m.order_id) continue // Part of an order that's already in the list.
    else if (m.reason === 'giveaway') {
      // Everything given away in one go was saved together, so it's one row.
      const key = [m.created_at, m.created_by, m.kit_id ?? '', m.note ?? ''].join('|')
      giveaways.set(key, [...(giveaways.get(key) ?? []), m])
    } else if (m.reason === 'sale') {
      const l = line(m), show = showOf(m)
      rows.push({
        ...blank, key: `move-${m.id}`, ref: { type: 'none' }, number: m.id.slice(0, 8), date: m.date, created: m.created_at,
        kind: show ? 'show' : 'oneoff', lines: [l], total: round2(l.qty * (l.price ?? 0)), money: 'approved', show: show?.title ?? '', recordedBy: m.created_by, notes: m.note ?? '',
      })
    }
  }

  for (const s of sales) {
    if (ordered.has(s.id)) continue
    const show = showOf(s)
    rows.push({
      ...blank, key: `sale-${s.id}`, ref: s.mode === 'online' || s.mode === 'order' ? { type: 'none' } : { type: 'sale', id: s.id },
      number: s.id.slice(0, 8), date: s.date, created: s.created_at,
      kind: s.sale_type === 'family' ? 'family' : s.mode === 'online' ? 'website' : s.mode === 'order' ? 'posted' : show || s.kit_id ? 'show' : 'oneoff',
      customer: s.customer_name ?? '', lines: linesBySale.get(s.id) ?? [], total: saleTakings(s),
      money: s.status === 'approved' || s.status === 'unpaid' ? s.status : 'pending', method: methodOf(s),
      show: show?.title ?? '', recordedBy: s.created_by, notes: s.notes ?? '',
    })
  }

  for (const [key, ms] of giveaways) {
    rows.push({
      ...blank, key: `giveaway-${key}`, ref: { type: 'giveaway', ids: ms.map(m => m.id) }, number: ms[0].id.slice(0, 8), date: ms[0].date, created: ms[0].created_at,
      kind: 'giveaway', lines: ms.map(line), total: 0, money: 'free', show: showOf(ms[0])?.title ?? '', recordedBy: ms[0].created_by, notes: ms[0].note ?? '',
    })
  }

  return rows.sort((a, b) => (a.date === b.date ? b.created.localeCompare(a.created) : b.date.localeCompare(a.date)))
}

export const lineText = (l: AllOrderLine): string => `${l.item}${l.size && l.size !== 'One size' ? ` ${l.size}` : ''}${l.qty > 1 ? ` ×${l.qty}` : ''}`
export const itemsText = (r: AllOrderRow): string => r.lines.map(lineText).join(', ')

// ---- Filters --------------------------------------------------------------------------------------------------------------

export interface AllOrdersFilter { query: string; kind: OrderKind | ''; stage: RowStage | ''; money: RowMoney | ''; from: string; to: string }
export const NO_FILTER: AllOrdersFilter = { query: '', kind: '', stage: '', money: '', from: '', to: '' }

export function filterAllOrders(rows: AllOrderRow[], f: AllOrdersFilter): AllOrderRow[] {
  const words = f.query.trim().toLowerCase().replace(/^#/, '').split(/\s+/).filter(Boolean)
  return rows.filter(r => {
    if ((f.kind && r.kind !== f.kind) || (f.stage && r.stage !== f.stage) || (f.money && r.money !== f.money)) return false
    if ((f.from && r.date < f.from) || (f.to && r.date > f.to)) return false
    if (!words.length) return true
    const text = [r.number, r.customer, r.phone, r.email, r.address, r.city, r.state, r.pincode, r.show, r.tracking, r.notes, itemsText(r)].join(' ').toLowerCase()
    return words.every(w => text.includes(w))
  })
}

/** Orders, units and money in a list, leaving out anything cancelled. */
export function allOrdersTotals(rows: AllOrderRow[]) {
  const live = rows.filter(r => r.stage !== 'cancelled')
  return {
    orders: live.length,
    cancelled: rows.length - live.length,
    units: live.reduce((n, r) => n + r.lines.reduce((q, l) => q + l.qty, 0), 0),
    amount: round2(live.reduce((n, r) => n + r.total, 0)),
  }
}

// ---- Export ----------------------------------------------------------------------------------------------------------------

/** Shares an order's total between its items by price, to the paisa, so adding up the column gives the real money. */
export function shareTotal(total: number, lines: Pick<AllOrderLine, 'qty' | 'price'>[]): number[] {
  const byPrice = lines.map(l => Math.max(0, l.qty) * Math.max(0, l.price ?? 0))
  const weights = byPrice.some(w => w > 0) ? byPrice : lines.map(l => Math.max(0, l.qty))
  const sum = weights.reduce((a, b) => a + b, 0)
  let left = Math.round(total * 100), rest = sum
  return weights.map((w, i) => {
    const part = i === lines.length - 1 ? left : rest > 0 ? Math.round((left * w) / rest) : 0
    left -= part
    rest -= w
    return part / 100
  })
}

const ORDER_COLUMNS: SheetColumn[] = [{ header: 'Order', width: 12 }, { header: 'Date', kind: 'date' }, { header: 'Type', width: 13 }, { header: 'Stage', width: 14 }, { header: 'Customer', width: 22 }]
const ITEM_COLUMNS: SheetColumn[] = [{ header: 'Item', width: 24 }, { header: 'Size', width: 10 }, { header: 'Qty', kind: 'number' }, { header: 'Price each', kind: 'money' }]
const REST_COLUMNS: SheetColumn[] = [
  { header: 'Amount', kind: 'money' }, { header: 'Money', width: 20 }, { header: 'Paid by', width: 14 }, { header: 'Show', width: 22 }, { header: 'City', width: 16 }, { header: 'State', width: 16 },
  { header: 'Courier', width: 12 }, { header: 'Tracking', width: 18 }, { header: 'Packed', kind: 'date' }, { header: 'Shipped', kind: 'date' }, { header: 'Delivered', kind: 'date' },
  { header: 'Recorded by', width: 18 }, { header: 'Notes', width: 32 },
]
const CONTACT_COLUMNS: SheetColumn[] = [{ header: 'Phone', width: 16 }, { header: 'Email', width: 26 }, { header: 'Address', width: 36 }, { header: 'Pincode', width: 10 }]

/**
 * The list as spreadsheet tabs: one row per item (for working things out) and one row per order. Phone numbers, emails
 * and addresses are only included when asked for. A cancelled order's amount is 0, so columns add up to real money.
 */
export function allOrdersSheets(rows: AllOrderRow[], { contacts, nameOf }: { contacts: boolean; nameOf: (id: string) => string }): { items: Sheet; orders: Sheet } {
  const start = (r: AllOrderRow): Cell[] => [r.number, r.date, KIND_LABELS[r.kind], ROW_STAGES[r.stage], r.customer]
  const rest = (r: AllOrderRow, amount: number): Cell[] => [
    amount, MONEY_LABELS[r.money], r.method, r.show, r.city, r.state, r.carrier, r.tracking, r.packed, r.shipped, r.delivered,
    r.recordedBy ? nameOf(r.recordedBy) : '', r.notes, ...(contacts ? [r.phone, r.email, r.address, r.pincode] : []),
  ]
  const restColumns = [...REST_COLUMNS, ...(contacts ? CONTACT_COLUMNS : [])]
  const amountOf = (r: AllOrderRow) => (r.stage === 'cancelled' ? 0 : r.total)
  return {
    items: {
      name: 'Items sold', columns: [...ORDER_COLUMNS, ...ITEM_COLUMNS, ...restColumns],
      rows: rows.flatMap(r => {
        // Money taken with no items noted still gets its row.
        if (!r.lines.length) return [[...start(r), '', '', null, null, ...rest(r, amountOf(r))]]
        const shares = shareTotal(amountOf(r), r.lines)
        return r.lines.map((l, i) => [...start(r), l.item, l.size, l.qty, l.price, ...rest(r, shares[i])])
      }),
    },
    orders: {
      name: 'Orders', columns: [...ORDER_COLUMNS, { header: 'Items', width: 40 }, { header: 'Units', kind: 'number' }, ...restColumns],
      rows: rows.map(r => [...start(r), itemsText(r), r.lines.reduce((n, l) => n + l.qty, 0), ...rest(r, amountOf(r))]),
    },
  }
}

/**
 * A sheet as text to paste into Google Sheets. Customers type their own details on the website, so text that Sheets would
 * run as a formula, or turn into a number (order 1234e567, a phone number), gets the ' that means "this is only text".
 */
export function sheetForPasting(sheet: Sheet): string {
  const cell = (v: Cell, i: number): string => {
    if (v === null || v === undefined) return ''
    if (typeof v === 'number') return String(v)
    const text = v.replace(/[\s\u0000-\u001F]+/g, ' ').trim()
    const date = sheet.columns[i]?.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)
    return !date && /^[=+\-@'"\d.]/.test(text) ? `'${text}` : text
  }
  return [sheet.columns.map(c => c.header).join('\t'), ...sheet.rows.map(r => r.map(cell).join('\t'))].join('\n')
}
