import { NotFoundError, ValidationError } from '../../../shared/domain/errors'
import { parseBig } from '../../../shared/domain/quantity'
import type { Quantity } from '../../../shared/domain/quantity'

// Purchase lines as create_purchase computes them (P2, P3, P7, P10), plus the purchase date of F5-T7 (P11).

const HALF_UP = 1 // big.js: ties away from zero, like Postgres numeric rounding

export const invalidQty = () => new ValidationError('Cantidad inválida')
export const invalidCost = () => new ValidationError('Costo inválido')
export const productNotFound = () => new NotFoundError('Producto no encontrado')
export const supplierNotFound = () => new NotFoundError('Proveedor no encontrado')
export const purchaseNotFound = () => new NotFoundError('Compra no encontrada')
export const invalidPurchaseLine = () => new ValidationError('Detalle de compra inválido')
export const futureDate = () => new ValidationError('La fecha de compra no puede ser futura')

export interface PurchaseLine {
  productId: string
  unitName: string
  qtyUom: Quantity
  factor: string
  qtyBase: Quantity
  unitCostUom: string
  /** cost / factor at full precision: numeric(12,4) rounds it when stored, the average cost uses it as is (P5). */
  unitCostBase: string
  /** qty × cost before rounding (P10 adds these); the stored line total is it rounded to 2 decimals (P7). */
  rawTotal: string
}

export const purchaseLine = (productId: string, unit: { unit: string; factor: string }, qty: Quantity, unitCost: string): PurchaseLine => {
  const cost = parseBig(unitCost)
  if (qty.isZero()) throw invalidQty()
  if (cost.lt(0)) throw invalidCost()
  const qtyBase = qty.convert(unit.factor)
  if (qtyBase.isZero()) throw invalidQty()
  return {
    productId, unitName: unit.unit, qtyUom: qty, factor: unit.factor, qtyBase, unitCostUom: unitCost,
    unitCostBase: cost.div(parseBig(unit.factor)).toString(), rawTotal: qty.toBig().times(cost).toString()
  }
}

export const lineTotal = (line: PurchaseLine) => parseBig(line.rawTotal).round(2, HALF_UP).toFixed(2)

/** P10: the sum of the unrounded lines, rounded once. */
export const purchaseTotal = (lines: readonly PurchaseLine[]) =>
  lines.reduce((sum, l) => sum.plus(parseBig(l.rawTotal)), parseBig(0)).round(2, HALF_UP).toFixed(2)

/** P11 (changed on purpose): the date is optional and never in the future. */
export const purchaseDate = (date: Date | null | undefined, now: Date) => {
  if (date && date.getTime() > now.getTime()) throw futureDate()
  return date ?? now
}
