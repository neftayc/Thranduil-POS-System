// TEMPORAL: se elimina en la Fase 4 (pricing.setBasePrice).
import { and, desc, eq, sql } from 'drizzle-orm'

import { productPrices, products } from '../../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../../shared/infrastructure/unitOfWork'
import type { LegacyBasePricePort } from '../../application/ports'

const tenant = sql`public.current_tenant()`

// Steps 8 and 9 of upsert_product_catalog: retail price history in PEN (a new current row only when the price
// changed) and the copy in products.sale_price.
export const makeLegacyBasePrice = (tx: Tx): LegacyBasePricePort => ({
  async setRetailPrice(productId, price) {
    const amount = price.toNumericString()
    const [current] = await tx.select({ id: productPrices.id, salePrice: productPrices.salePrice }).from(productPrices)
      .where(and(eq(productPrices.tenantId, tenant), eq(productPrices.productId, productId),
        eq(productPrices.priceList, 'retail'), eq(productPrices.currency, 'PEN'), eq(productPrices.isCurrent, true)))
      .orderBy(desc(productPrices.validFrom), desc(productPrices.createdAt))
      .limit(1)
    if (current?.salePrice !== amount) {
      if (current) {
        await tx.update(productPrices).set({ isCurrent: false, validTo: sql`now()` }).where(eq(productPrices.id, current.id))
      }
      await tx.insert(productPrices).values({
        productId, priceList: 'retail', regularPrice: amount, salePrice: amount, currency: 'PEN',
        createdBy: sql`public.current_app_user()`
      })
    }
    await tx.update(products).set({ salePrice: amount }).where(and(eq(products.tenantId, tenant), eq(products.id, productId)))
  }
})
