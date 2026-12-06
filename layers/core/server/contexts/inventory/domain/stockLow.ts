import type { Quantity } from '../../../shared/domain/quantity'

/** F5-T12: an outbound that takes the stock from above `minStock` to it or below; once below, it does not repeat. */
export const crossesMinStock = (before: Quantity, after: Quantity, minStock: Quantity) =>
  !minStock.isZero() && before.greaterThan(minStock) && after.lessThanOrEqual(minStock)
