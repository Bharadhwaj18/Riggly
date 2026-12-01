export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Everyone whose cash position/reimbursement needs tracking for a show —
 * not just the "involved" members (who get an equal-split cut), but also
 * anyone with a transaction for this show who isn't involved, e.g. someone
 * who fronted an expense (fuel, a deposit) for a show they didn't perform
 * in. Without this union, a non-involved member's reimbursement gets
 * silently dropped: nothing in computeShowSettlement's amountOwed for
 * them, no line anywhere in the split screen or report — they just never
 * show up as owed anything.
 */
export function settlementMemberIds(involvedMemberIds: string[], transactionMemberIds: string[]): string[] {
  return [...new Set([...involvedMemberIds, ...transactionMemberIds])]
}

export interface EntitlementResult {
  /** memberId -> their share of this show's net, including any off-the-top cut they're paid */
  memberShares: Record<string, number>
  bandFundAmount: number
  /** memberId -> the off-the-top part of their share (empty when there are no cuts) */
  cutShares: Record<string, number>
}

export interface SplitRules {
  /** memberId -> parts or percentage; anyone missing has 1. All equal is the plain equal split. */
  weights?: Record<string, number>
  /**
   * memberId -> a set amount per show. When given, these are paid first and whatever is left goes to
   * the fund (the fund % is ignored). If the show made less than the amounts add up to, each is
   * reduced by the same proportion; a loss is shared equally, the same as the plain split.
   */
  fixed?: Record<string, number>
  /** Percentages of a profitable show's net paid to a member before anything else. */
  cuts?: { memberId: string; percent: number }[]
}

/**
 * Splits one show's net amount into member shares + the Band Fund cut.
 * Off-the-top cuts come out first (only when the show made money), then the
 * Band Fund % of what's left, then the rest among the involved members by
 * shares (equal when nobody has more than one). Any member id present in
 * `overrides` gets that exact amount instead, and the rest is recomputed
 * over whoever's left so the pool still balances.
 */
export function computeEntitlements(
  netAmount: number,
  involvedMemberIds: string[],
  bandFundPct: number,
  overrides: Record<string, number> = {},
  rules: SplitRules = {}
): EntitlementResult {
  const cutShares: Record<string, number> = {}
  let cutTotal = 0
  if (netAmount > 0) {
    for (const cut of rules.cuts ?? []) {
      const amount = round2((netAmount * cut.percent) / 100)
      if (amount <= 0) continue
      cutShares[cut.memberId] = round2((cutShares[cut.memberId] ?? 0) + amount)
      cutTotal = round2(cutTotal + amount)
    }
  }
  const afterCuts = round2(netAmount - cutTotal)

  if (rules.fixed) return fixedEntitlements(afterCuts, involvedMemberIds, rules.fixed, overrides, cutShares)

  // With nobody sharing the show, everything left goes to the fund rather than to no one.
  const bandFundAmount = involvedMemberIds.length === 0 ? afterCuts : round2((afterCuts * bandFundPct) / 100)
  const memberPool = round2(afterCuts - bandFundAmount)

  const weightOf = (id: string) => {
    const w = rules.weights?.[id]
    return w !== undefined && Number.isFinite(w) && w >= 0 ? w : 1
  }
  const overriddenIds = involvedMemberIds.filter(id => overrides[id] !== undefined)
  const overriddenTotal = overriddenIds.reduce((sum, id) => sum + overrides[id], 0)
  const remainingIds = involvedMemberIds.filter(id => overrides[id] === undefined)
  const remainingPool = round2(memberPool - overriddenTotal)
  const totalWeight = remainingIds.reduce((sum, id) => sum + weightOf(id), 0)

  const memberShares: Record<string, number> = {}
  for (const id of involvedMemberIds) {
    memberShares[id] = overrides[id] !== undefined
      ? overrides[id]
      : totalWeight > 0 ? round2((remainingPool * weightOf(id)) / totalWeight) : 0
  }
  for (const [id, amount] of Object.entries(cutShares)) {
    memberShares[id] = round2((memberShares[id] ?? 0) + amount)
  }

  return { memberShares, bandFundAmount, cutShares }
}

function fixedEntitlements(
  pool: number,
  involvedMemberIds: string[],
  fixed: Record<string, number>,
  overrides: Record<string, number>,
  cutShares: Record<string, number>
): EntitlementResult {
  const memberShares: Record<string, number> = {}
  const overriddenTotal = involvedMemberIds.filter(id => overrides[id] !== undefined).reduce((sum, id) => sum + overrides[id], 0)
  const remainingIds = involvedMemberIds.filter(id => overrides[id] === undefined)
  const available = round2(pool - overriddenTotal)
  const wanted = round2(remainingIds.reduce((sum, id) => sum + Math.max(0, fixed[id] ?? 0), 0))

  let bandFundAmount = 0
  if (available <= 0) {
    // A loss (or nothing left): shared equally, as in the plain split.
    const each = remainingIds.length > 0 ? round2(available / remainingIds.length) : 0
    for (const id of remainingIds) memberShares[id] = each
    if (remainingIds.length === 0) bandFundAmount = available
  } else if (available >= wanted) {
    for (const id of remainingIds) memberShares[id] = round2(Math.max(0, fixed[id] ?? 0))
    bandFundAmount = round2(available - wanted)
  } else {
    const scale = available / wanted
    for (const id of remainingIds) memberShares[id] = round2(Math.max(0, fixed[id] ?? 0) * scale)
  }
  for (const id of involvedMemberIds) if (overrides[id] !== undefined) memberShares[id] = overrides[id]
  for (const [id, amount] of Object.entries(cutShares)) memberShares[id] = round2((memberShares[id] ?? 0) + amount)
  return { memberShares, bandFundAmount, cutShares }
}

/**
 * How much to top up a member's real current Band Fund balance back to
 * ₹0. Only meaningful for someone who fronted money somewhere in this
 * batch — their balance already has every front and every collection
 * from every selected show netted into it (it's their actual balance,
 * not a hypothetical "before this show" figure), so if it's still ≥ ₹0
 * after all that nets out, nothing ever needs to move: their own money
 * already covered it. If it's negative, top it up to exactly ₹0 — never
 * more, since anything beyond that isn't this batch's shortfall to fix.
 */
export function computeBalanceTopUp(currentBalance: number): number {
  return round2(Math.max(0, -currentBalance))
}

export interface Payment {
  from: string
  to: string
  amount: number
}

const EPSILON = 0.01

interface Balance { memberId: string; amount: number }

/**
 * Tries to assign every recipient (owed) to exactly one payer (ower) —
 * never splitting a single recipient's payment across multiple payers —
 * by exhaustively searching for a way to partition the owed amounts into
 * groups that each exactly consume one ower's capacity. A payer can still
 * cover several different recipients; only the receiving side is
 * guaranteed single-sourced. Exhaustive, but the list is at most a
 * handful of band members, so this is instant in practice. Returns null
 * if no such clean partition exists at all.
 */
function tryExactPartition(owed: Balance[], owers: Balance[]): Payment[] | null {
  const capacities = owers.map(o => o.amount)
  const assignedTo: number[] = new Array(owed.length).fill(-1)

  function backtrack(index: number): boolean {
    if (index === owed.length) {
      return capacities.every(c => Math.abs(c) < EPSILON)
    }
    for (let i = 0; i < capacities.length; i++) {
      if (capacities[i] >= owed[index].amount - EPSILON) {
        capacities[i] = round2(capacities[i] - owed[index].amount)
        assignedTo[index] = i
        if (backtrack(index + 1)) return true
        capacities[i] = round2(capacities[i] + owed[index].amount)
        assignedTo[index] = -1
      }
    }
    return false
  }

  if (!backtrack(0)) return null

  return owed
    .map((o, idx) => ({ from: owers[assignedTo[idx]].memberId, to: o.memberId, amount: round2(o.amount) }))
    .filter(p => p.amount > EPSILON)
}

/**
 * Falls back from tryExactPartition when a clean assignment isn't possible —
 * the classic largest-ower-against-largest-owed greedy pass, repeated. Still
 * minimizes the total number of payments, but may split one recipient's
 * payment across more than one payer where amounts don't divide cleanly.
 */
function greedySettlement(owed: Balance[], owers: Balance[]): Payment[] {
  const remainingOwed = owed.map(o => ({ ...o }))
  const remainingOwers = owers.map(o => ({ ...o }))
  const payments: Payment[] = []
  let i = 0
  let j = 0

  while (i < remainingOwers.length && j < remainingOwed.length) {
    const amount = round2(Math.min(remainingOwers[i].amount, remainingOwed[j].amount))
    if (amount > EPSILON) payments.push({ from: remainingOwers[i].memberId, to: remainingOwed[j].memberId, amount })
    remainingOwers[i].amount = round2(remainingOwers[i].amount - amount)
    remainingOwed[j].amount = round2(remainingOwed[j].amount - amount)
    if (remainingOwers[i].amount <= EPSILON) i++
    if (remainingOwed[j].amount <= EPSILON) j++
  }

  return payments
}

/**
 * Consolidates payments through whoever holds the most pre-existing Band
 * Fund, instead of splitting a recipient's payment across payers. That hub
 * pays recipients directly using their own capacity plus whatever they can
 * safely absorb (via their own fund buffer) from other payers' capacity —
 * an absorbed portion never becomes a real payment for anyone: the other
 * payer's share simply isn't assigned to them, and the hub's own direct
 * payment to the recipient already covers it, permanently, with nothing
 * paid back to the hub for it. Any of another payer's capacity the hub's
 * buffer *can't* absorb still gets paid — directly to whichever recipient
 * needs it, never routed through the hub. Returns null when there's nobody
 * to consolidate through (fewer than two payers).
 */
function tryHubSettlement(owed: Balance[], owers: Balance[], fundBalances: Record<string, number>): Payment[] | null {
  if (owers.length < 2) return null

  const hub = owers[0] // owers is already sorted by fund balance descending — the biggest fund holder
  let hubCapacity = hub.amount
  let hubBuffer = fundBalances[hub.memberId] ?? 0

  const combinedPayers: Balance[] = []
  for (const other of owers.slice(1)) {
    const absorbed = round2(Math.min(hubBuffer, other.amount))
    hubBuffer = round2(hubBuffer - absorbed)
    hubCapacity = round2(hubCapacity + absorbed)
    const stillReal = round2(other.amount - absorbed)
    if (stillReal > EPSILON) combinedPayers.push({ memberId: other.memberId, amount: stillReal })
  }
  combinedPayers.unshift({ memberId: hub.memberId, amount: hubCapacity })

  return tryExactPartition(owed, combinedPayers) ?? greedySettlement(owed, combinedPayers)
}

/**
 * Routes every involved member's amountOwed to one or more payers, as a
 * direct debit list — payer -> recipient, amount. Every payment (including
 * someone covering their own amount, `from === to`) becomes exactly one
 * ledger debit on the payer; nobody is ever credited, since money paid out
 * to a recipient becomes personal the moment it's paid and this app only
 * tracks Band Fund. A member's own spare capacity from this batch's shows,
 * then their pre-existing Band Fund, both count toward covering their own
 * amountOwed first (self-pay); whatever's left routes to other payers with
 * spare capacity — preferring a clean assignment where each recipient is
 * paid by exactly one payer, then consolidating through whoever holds the
 * most pre-existing Band Fund (tryHubSettlement), and only splitting a
 * recipient's payment across payers as a last resort.
 */
export function routeSettlement(
  amountOwed: Record<string, number>,
  capacity: Record<string, number>,
  fundBalances: Record<string, number> = {}
): Payment[] {
  const remainingOwed: Record<string, number> = { ...amountOwed }
  const remainingCapacity: Record<string, number> = { ...capacity }
  const remainingFund: Record<string, number> = { ...fundBalances }
  const payments: Payment[] = []

  // Self-pay: a member's own spare capacity from this batch, then their own
  // pre-existing Band Fund, cover as much of their own amountOwed as
  // possible before anyone else needs to be involved at all.
  for (const id of Object.keys(remainingOwed)) {
    const owed = remainingOwed[id] ?? 0
    if (owed <= EPSILON) continue

    const ownCapacity = Math.max(0, remainingCapacity[id] ?? 0)
    const fromCapacity = round2(Math.min(ownCapacity, owed))
    remainingCapacity[id] = round2((remainingCapacity[id] ?? 0) - fromCapacity)

    const stillOwed = round2(owed - fromCapacity)
    const fromFund = stillOwed > EPSILON ? round2(Math.min(remainingFund[id] ?? 0, stillOwed)) : 0
    if (fromFund > EPSILON) remainingFund[id] = round2((remainingFund[id] ?? 0) - fromFund)

    const selfPaid = round2(fromCapacity + fromFund)
    if (selfPaid > EPSILON) {
      payments.push({ from: id, to: id, amount: selfPaid })
      remainingOwed[id] = round2(owed - selfPaid)
    }
  }

  const payers = Object.entries(remainingCapacity)
    .filter(([, n]) => n > EPSILON)
    .map(([memberId, amount]) => ({ memberId, amount: round2(amount) }))
    .sort((a, b) => (remainingFund[b.memberId] ?? 0) - (remainingFund[a.memberId] ?? 0))

  const recipients = Object.entries(remainingOwed)
    .filter(([, n]) => n > EPSILON)
    .map(([memberId, amount]) => ({ memberId, amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount)

  if (payers.length === 0 || recipients.length === 0) return payments

  const exact = tryExactPartition(recipients, payers)
  if (exact) return [...payments, ...exact]

  const hub = tryHubSettlement(recipients, payers, remainingFund)
  if (hub) return [...payments, ...hub]

  return [...payments, ...greedySettlement(recipients, payers)]
}

export interface ShowSettlementInput {
  involvedMemberIds: string[]
  /** memberId -> their cut of this show */
  entitlements: Record<string, number>
  /** the plain Band Fund % cut for this show — not inflated by any absorbed savings, those just fall out naturally as leftover capacity */
  bandFundAmount: number
  /** who keeps the Band Fund's cut for this show — typically whoever collected it */
  bandFundHolderId: string
  /** raw cash each involved member handled for this show (credits positive, expenses negative) */
  cashPositions: Record<string, number>
  /** memberId -> a guaranteed (category:'reimbursement') expense for this show, always paid back in full on top of their cut. A general fronted expense that isn't tagged 'reimbursement' doesn't go here — see computeBalanceTopUp for how that's made whole, once, batch-wide. */
  reimbursements?: Record<string, number>
}

export interface ShowSettlementResult {
  /** memberId -> spare cash this show leaves them holding, beyond their own Band Fund obligation if they're the holder. Can be negative (e.g. they fronted an expense). */
  capacity: Record<string, number>
  /** memberId -> what they're owed from this show — their cut plus any guaranteed reimbursement. */
  amountOwed: Record<string, number>
}

/**
 * One show's contribution to the batch: how much spare cash each involved
 * member is left holding (capacity), and how much each is owed (their cut,
 * plus any guaranteed reimbursement for that show). Pool these across every
 * show in a batch (poolShowSettlements), then add computeBalanceTopUp on
 * top once per member, batch-wide, before calling routeSettlement.
 */
export function computeShowSettlement(input: ShowSettlementInput): ShowSettlementResult {
  const capacity: Record<string, number> = {}
  const amountOwed: Record<string, number> = {}
  for (const id of input.involvedMemberIds) {
    let cap = round2(input.cashPositions[id] ?? 0)
    if (id === input.bandFundHolderId) cap = round2(cap - input.bandFundAmount)
    capacity[id] = cap
    amountOwed[id] = round2((input.entitlements[id] ?? 0) + (input.reimbursements?.[id] ?? 0))
  }
  return { capacity, amountOwed }
}

/** Sums per-show capacity and amountOwed from multiple shows into one pooled settlement input. */
export function poolShowSettlements(results: ShowSettlementResult[]): ShowSettlementResult {
  const capacity: Record<string, number> = {}
  const amountOwed: Record<string, number> = {}
  for (const r of results) {
    for (const [id, v] of Object.entries(r.capacity)) capacity[id] = round2((capacity[id] ?? 0) + v)
    for (const [id, v] of Object.entries(r.amountOwed)) amountOwed[id] = round2((amountOwed[id] ?? 0) + v)
  }
  return { capacity, amountOwed }
}
