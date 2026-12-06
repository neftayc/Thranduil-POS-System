import { and, eq, sql } from 'drizzle-orm'

import { purchaseItemCorrections, purchaseItems, purchases, suppliers } from '../../../shared/infrastructure/db/schema'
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
  },

  async lines(purchaseId) {
    // The purchase row lock serializes corrections of the same purchase.
    const [purchase] = await tx.select({ id: purchases.id }).from(purchases)
      .where(and(eq(purchases.tenantId, tenant), eq(purchases.id, purchaseId))).for('update')
    if (!purchase) return null
    const rows = await tx.select({
      id: purchaseItems.id, productId: purchaseItems.productId, unitName: purchaseItems.unitName, qtyUom: purchaseItems.qtyUom,
      factor: purchaseItems.factorToBase, unitCostUom: purchaseItems.costUnitUom, qtyBase: purchaseItems.qty,
      unitCostBase: purchaseItems.costUnit, total: purchaseItems.totalCost
    }).from(purchaseItems).where(and(eq(purchaseItems.tenantId, tenant), eq(purchaseItems.purchaseId, purchaseId)))
    return rows.map((r) => ({ ...r, unitName: r.unitName ?? '', qtyUom: r.qtyUom ?? r.qtyBase, factor: r.factor ?? '1', unitCostUom: r.unitCostUom ?? r.unitCostBase }))
  },

  async correctLine(previous, l) {
    const { id, ...version } = previous
    await tx.insert(purchaseItemCorrections).values({ purchaseItemId: id, previous: version, correctedBy: user })
    await tx.update(purchaseItems).set({
      unitName: l.unitName, qtyUom: l.qtyUom.toNumericString(), factorToBase: l.factor, costUnitUom: l.unitCostUom,
      qty: l.qtyBase.toNumericString(), costUnit: l.unitCostBase, totalCost: lineTotal(l)
    }).where(and(eq(purchaseItems.tenantId, tenant), eq(purchaseItems.id, id)))
  },

  async refreshTotal(purchaseId) {
    const [row] = await tx.update(purchases)
      // P10: the unrounded lines, rounded once (as purchaseTotal).
      .set({ totalCost: sql`(select round(coalesce(sum(coalesce(qty_uom, qty) * coalesce(cost_unit_uom, cost_unit)), 0), 2)
                             from public.purchase_items where purchase_id = ${purchaseId})` })
      .where(and(eq(purchases.tenantId, tenant), eq(purchases.id, purchaseId))).returning({ total: purchases.totalCost })
    return row!.total
  }
})
