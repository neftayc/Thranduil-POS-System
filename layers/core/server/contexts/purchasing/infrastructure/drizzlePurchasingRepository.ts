import { and, eq, sql } from 'drizzle-orm'

import { purchaseItems, purchases, suppliers } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { PurchasingRepository } from '../application/ports'
import { lineTotal } from '../domain/purchase'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`

export const makeDrizzlePurchasingRepository = (tx: Tx): PurchasingRepository => ({
  async supplierExists(id) {
    const rows = await tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.tenantId, tenant), eq(suppliers.id, id)))
    return rows.length > 0
  },

  async insertPurchase(h) {
    const rows = await tx.insert(purchases).values({
      supplierId: h.supplierId, invoiceNo: h.invoiceNo, purchaseDate: h.purchaseDate.toISOString(), totalCost: h.total,
      clientRequestId: h.clientRequestId, createdBy: user, locationId: sql`public.default_location_id(${tenant})`
    }).onConflictDoNothing({ target: [purchases.tenantId, purchases.clientRequestId] }).returning({ id: purchases.id })
    return rows[0]?.id ?? null
  },

  async findByClientRequest(clientRequestId) {
    const [row] = await tx.select({ id: purchases.id }).from(purchases)
      .where(and(eq(purchases.tenantId, tenant), eq(purchases.clientRequestId, clientRequestId)))
    return row?.id ?? null
  },

  async insertLine(purchaseId, l) {
    const [row] = await tx.insert(purchaseItems).values({
      purchaseId, productId: l.productId, unitName: l.unitName, qtyUom: l.qtyUom.toNumericString(), factorToBase: l.factor,
      costUnitUom: l.unitCostUom, qty: l.qtyBase.toNumericString(), costUnit: l.unitCostBase, totalCost: lineTotal(l)
    }).returning({ id: purchaseItems.id })
    return row!.id
  }
})
