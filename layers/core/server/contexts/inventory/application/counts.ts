import { Quantity } from '../../../shared/domain/quantity'
import { countReasonRequired, countSessionUnavailable } from '../domain/errors'
import { countDelta } from '../domain/stock'
import type { CountPorts } from './ports'
import { issue, receive } from './stock'

// Inventory counts (F5-T9): one open session per location, relative delta (D59), FIFO on both sides and decimals.

const sessionCode = (now: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `CNT-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}-${rand}`
}

export const startCount = async (ports: CountPorts, notes: string | null) =>
  ports.counts.openSession(await ports.repo.defaultLocation(), sessionCode(ports.now()), notes)

export const closeCount = async (ports: CountPorts, sessionId: string, notes: string | null) => {
  const closedAt = await ports.counts.closeSession(sessionId, notes)
  if (!closedAt) throw countSessionUnavailable()
  return { ok: true as const, closedAt }
}

export interface ApplyCountInput {
  sessionId: string
  productId: string
  counted: Quantity
  /** Stock the screen showed when counting; without it, the stock now (legacy behaviour). */
  systemQtyAtCount?: Quantity | null
  /** DP5-3: units found but not sellable; applying the line with them confirms their exit. */
  nonSellable: Quantity
  reason: string
  reconfirmed: boolean
  active?: boolean | null
}

/**
 * Applies one count line under the balance lock (§4.3): the difference to the stock seen when counting enters as a
 * new layer at the last purchase cost (D41) or leaves through FIFO; the non-sellable units leave afterwards.
 */
export const applyCount = async (ports: CountPorts, input: ApplyCountInput) => {
  const reason = input.reason.trim()
  if (!reason) throw countReasonRequired()
  const session = await ports.counts.session(input.sessionId)
  if (!session || session.status !== 'open') throw countSessionUnavailable()

  const location = session.locationId
  const balance = (await ports.repo.lockBalances([input.productId], location)).get(input.productId)!
  const system = input.systemQtyAtCount ?? balance.onHand
  // A retried request finds its own line applied: it answers that line instead of moving the stock twice.
  const applied = await ports.counts.appliedLine(session.id, input.productId)
  const same = (value: unknown, q: Quantity) => Quantity.of(String(value)).equals(q)
  // Without the stock seen when counting, the stock now already includes the first application: it cannot be compared.
  if (applied && (!input.systemQtyAtCount || same(applied.system_qty_at_count, system)) &&
    same(applied.counted, input.counted) && same(applied.non_sellable, input.nonSellable)) {
    return { ok: true as const, changed: false, item: applied }
  }
  const delta = countDelta(input.counted, system)
  const ref = { refTable: 'inventory_count', refId: session.id }
  if (delta.isNegative()) {
    await issue(ports, balance, location, Quantity.zero().minus(delta, { allowNegative: true }), { ...ref, type: 'adjustment_out' })
  } else if (!delta.isZero()) {
    const cost = (await ports.counts.lastPurchaseCost(input.productId, location)) ?? balance.avgCost
    await receive(ports, balance, location, delta, cost, { ...ref, type: 'adjustment_in' }, { source: 'adjustment' })
  }
  if (!input.nonSellable.isZero()) await issue(ports, balance, location, input.nonSellable, { ...ref, type: 'adjustment_out' })
  if (typeof input.active === 'boolean') await ports.counts.setProductActive(input.productId, input.active)

  const item = await ports.counts.saveLine({
    sessionId: session.id, productId: input.productId, systemQtyAtCount: system, counted: input.counted,
    nonSellable: input.nonSellable, delta, avgCost: balance.avgCost, reason, reconfirmed: input.reconfirmed
  })
  if (!delta.isZero() || !input.nonSellable.isZero()) {
    await ports.events.publish('StockAdjusted', {
      productId: input.productId, locationId: location, sessionId: session.id, delta: delta.toNumericString(),
      nonSellable: input.nonSellable.toNumericString(), onHand: balance.onHand.toNumericString()
    })
  }
  return { ok: true as const, changed: true, item }
}
