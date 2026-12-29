// The stages an order goes through: pending, packed, shipped, delivered. Kept free of React so it can be tested alone.
// "Pending" is saved as 'paid', its name since before there were stages: the website and the phone app rely on it.

export const ORDER_STAGES = ['paid', 'packed', 'shipped', 'delivered'] as const
export type OrderStage = (typeof ORDER_STAGES)[number]

export const STAGE_LABELS: Record<OrderStage, string> = { paid: 'Pending order', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered' }

type Staged = { status: string; shipped_at: string | null; packed_at?: string | null }

export const isStage = (status: string): status is OrderStage => (ORDER_STAGES as readonly string[]).includes(status)

/** False until the order stages SQL has been run: before that, orders come without the column and can only be shipped. */
export const stagesOn = (o: object): boolean => 'packed_at' in o

/** Still has to be packed or sent. */
export const needsSending = (o: { status: string }): boolean => o.status === 'paid' || o.status === 'packed'

export interface Step { to: OrderStage; label: string; /** Needs the courier form, which also emails the customer. */ ship: boolean }

/** The button that moves an order along, or null when it's done or cancelled. */
export function nextStep(o: Staged): Step | null {
  if (!stagesOn(o)) return o.status === 'paid' ? { to: 'shipped', label: 'Mark shipped', ship: true } : null
  if (o.status === 'paid') return { to: 'packed', label: 'Mark packed', ship: false }
  // Already sent once and moved back by mistake: the customer has had their email, so it only changes the stage.
  if (o.status === 'packed') return { to: 'shipped', label: 'Mark shipped', ship: !o.shipped_at }
  if (o.status === 'shipped') return { to: 'delivered', label: 'Mark delivered', ship: false }
  return null
}

/** The stage before this one, for undoing a mistake. */
export function backStep(o: Staged): OrderStage | null {
  if (!stagesOn(o) || !isStage(o.status)) return null
  return ORDER_STAGES[ORDER_STAGES.indexOf(o.status) - 1] ?? null
}

/** What a stage change can be, so a made-up one never reaches the database. */
export const canMove = (from: string, to: string): boolean => isStage(from) && isStage(to) && from !== to

/** Whether an order has a ticket on the board: until it's delivered, and then to the end of that day in India. */
export function onBoard(o: { status: string; delivered_at?: string | null }, today: string): boolean {
  if (o.status !== 'delivered') return isStage(o.status)
  return !!o.delivered_at && indiaDay(o.delivered_at) >= today
}

/** The day something happened in India, as YYYY-MM-DD. */
export function indiaDay(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}
