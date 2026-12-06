import { parseBig } from '../../../shared/domain/quantity'
import type { Quantity } from '../../../shared/domain/quantity'
import { insufficientStock, notAStockItem } from './errors'
import type { Allocation, CostLayer, ItemKind, StockBalance } from './model'

const COST_SCALE = 4
const HALF_UP = 1 // big.js: ties away from zero, like Postgres numeric rounding
const ZERO = '0.0000'
const cost = (value: ReturnType<typeof parseBig>) => value.round(COST_SCALE, HALF_UP).toFixed(COST_SCALE)

/** INV9: only stock items have stock; services have none and kits move through their components. */
export const assertStockItem = (kind: ItemKind) => {
  if (kind !== 'stock_item') throw notAStockItem(kind)
}

/** P5 / INV10: weighted average on every inbound; 0 when the resulting stock is 0. */
export const applyInbound = (balance: StockBalance, qty: Quantity, unitCost: string): StockBalance => {
  const onHand = balance.onHand.plus(qty)
  if (onHand.isZero()) return { onHand, avgCost: ZERO }
  const value = balance.onHand.toBig().times(parseBig(balance.avgCost)).plus(qty.toBig().times(parseBig(unitCost)))
  return { onHand, avgCost: cost(value.div(onHand.toBig())) }
}

/** Undoes an inbound (purchase correction): the inverse of P5, never below zero; 0 when no stock is left. */
export const reverseInbound = (balance: StockBalance, qty: Quantity, unitCost: string, product: string): StockBalance => {
  if (balance.onHand.lessThan(qty)) throw insufficientStock(product)
  const onHand = balance.onHand.minus(qty)
  if (onHand.isZero()) return { onHand, avgCost: ZERO }
  const value = balance.onHand.toBig().times(parseBig(balance.avgCost)).minus(qty.toBig().times(parseBig(unitCost)))
  return { onHand, avgCost: value.lt(0) ? ZERO : cost(value.div(onHand.toBig())) }
}

/** INV3 / INV10: an outbound never leaves the stock negative and keeps the average cost. */
export const applyOutbound = (balance: StockBalance, qty: Quantity, product: string): StockBalance => {
  if (balance.onHand.lessThan(qty)) throw insufficientStock(product)
  return { onHand: balance.onHand.minus(qty), avgCost: balance.avgCost }
}

/** INV5: takes `qty` from the layers in FIFO order (layer date, then FIFO order); fails if they do not cover it. */
export const consumeFifo = (layers: readonly CostLayer[], qty: Quantity, product: string) => {
  const ordered = [...layers].sort((a, b) => a.layerDate.getTime() - b.layerDate.getTime() || Number(BigInt(a.fifoOrder) - BigInt(b.fifoOrder)))
  const allocations: Allocation[] = []
  let left = qty
  for (const layer of ordered) {
    if (left.isZero()) break
    if (layer.qtyRemaining.isZero()) continue
    const take = layer.qtyRemaining.lessThan(left) ? layer.qtyRemaining : left
    allocations.push({ layerId: layer.id, qty: take, unitCost: layer.unitCost })
    left = left.minus(take)
  }
  if (!left.isZero()) throw insufficientStock(product)
  const total = allocations.reduce((sum, a) => sum.plus(a.qty.toBig().times(parseBig(a.unitCost))), parseBig(0))
  return { allocations, unitCost: qty.isZero() ? ZERO : cost(total.div(qty.toBig())) }
}

/** INV4: a new reservation only fits in what is available (on hand minus active reservations). */
export const assertAvailable = (onHand: Quantity, reserved: Quantity, qty: Quantity, product: string) => {
  if (onHand.minus(reserved, { allowNegative: true }).lessThan(qty)) throw insufficientStock(product)
}

/** D59: a count line applies the difference to the stock seen when counting, not an absolute value. */
export const countDelta = (counted: Quantity, systemQtyAtCount: Quantity) => counted.minus(systemQtyAtCount, { allowNegative: true })
