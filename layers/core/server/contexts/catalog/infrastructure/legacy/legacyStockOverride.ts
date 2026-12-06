// TEMPORAL: se elimina en la Fase 5 (stock inicial y ajustes como movimientos, D20/D41).
import { and, eq, sql } from 'drizzle-orm'

import { inventoryBalances, products } from '../../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../../shared/infrastructure/unitOfWork'
import type { LegacyStockOverridePort } from '../../application/ports'

const tenant = sql`public.current_tenant()`

// Step 7 of upsert_product_catalog: the balance row exists, the minimum stock is copied, and stock and cost are
// overwritten when given, in the balance and in the product's copy, without a stock movement (R3).
export const makeLegacyStockOverride = (tx: Tx): LegacyStockOverridePort => ({
  async apply(productId, { minStock, stockOnHand, avgCost }) {
    const min = minStock.toNumericString()
    const stock = stockOnHand?.toNumericString()
    await tx.insert(inventoryBalances)
      .values({ productId, locationId: sql`public.default_location_id(${tenant})`, stockOnHand: stock ?? '0', avgCost: avgCost ?? '0', minStock: min })
      .onConflictDoUpdate({
        target: [inventoryBalances.tenantId, inventoryBalances.productId, inventoryBalances.locationId],
        set: { minStock: min, updatedAt: sql`now()`, ...(stock && { stockOnHand: stock }), ...(avgCost && { avgCost }) }
      })
    await tx.update(products)
      .set({ minStock: min, ...(stock && { stockOnHand: stock }), ...(avgCost && { avgCost }) })
      .where(and(eq(products.tenantId, tenant), eq(products.id, productId)))
  }
})
