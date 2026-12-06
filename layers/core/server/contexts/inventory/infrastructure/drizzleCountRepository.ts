import { and, desc, eq, sql } from 'drizzle-orm'

import { inventoryCountItems, inventoryCountSessions, products, purchaseItems, purchases } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { CountRepository, CountSession } from '../application/ports'

const tenant = sql`public.current_tenant()`
const user = sql`nullif(current_setting('app.user_id', true), '')::uuid`
// The count line as the inventory page reads it (column names).
const t = inventoryCountItems
const item = {
  id: t.id, session_id: t.sessionId, product_id: t.productId, stock_system: t.stockSystem, system_qty_at_count: t.systemQtyAtCount,
  counted: t.counted, non_sellable: t.nonSellable, stock_final: t.stockFinal, delta_qty: t.deltaQty, avg_cost: t.avgCost,
  reason: t.reason, reconfirmed: t.reconfirmed, applied: t.applied, applied_at: t.appliedAt, counted_at: t.countedAt, updated_at: t.updatedAt
}
const columns = { id: inventoryCountSessions.id, code: inventoryCountSessions.code, status: inventoryCountSessions.status, locationId: inventoryCountSessions.locationId }

export const makeDrizzleCountRepository = (tx: Tx): CountRepository => ({
  async openSession(locationId, code, notes) {
    const [created] = await tx.insert(inventoryCountSessions).values({ code, notes, locationId, createdBy: user })
      .onConflictDoNothing({ target: [inventoryCountSessions.tenantId, inventoryCountSessions.locationId], where: sql`status = 'open'` })
      .returning(columns)
    if (created) return { session: created as CountSession, alreadyOpen: false }
    const [open] = await tx.select(columns).from(inventoryCountSessions).where(and(eq(inventoryCountSessions.tenantId, tenant),
      eq(inventoryCountSessions.locationId, locationId), eq(inventoryCountSessions.status, 'open')))
    return { session: open as CountSession, alreadyOpen: true }
  },

  async session(id) {
    const [row] = await tx.select(columns).from(inventoryCountSessions)
      .where(and(eq(inventoryCountSessions.tenantId, tenant), eq(inventoryCountSessions.id, id))).for('share')
    return (row as CountSession | undefined) ?? null
  },

  async appliedLine(sessionId, productId) {
    const [row] = await tx.select(item).from(t)
      .where(and(eq(t.tenantId, tenant), eq(t.sessionId, sessionId), eq(t.productId, productId), eq(t.applied, true)))
    return row ?? null
  },

  async saveLine(l) {
    const values = {
      stockSystem: l.systemQtyAtCount.toNumericString(), systemQtyAtCount: l.systemQtyAtCount.toNumericString(),
      counted: l.counted.toNumericString(), stockFinal: l.counted.toNumericString(), nonSellable: l.nonSellable.toNumericString(),
      deltaQty: l.delta.toNumericString(), avgCost: l.avgCost, reason: l.reason, reconfirmed: l.reconfirmed,
      applied: true, appliedAt: sql`now()`, appliedBy: user, countedAt: sql`now()`, updatedAt: sql`now()`
    }
    const [row] = await tx.insert(inventoryCountItems).values({ sessionId: l.sessionId, productId: l.productId, ...values })
      .onConflictDoUpdate({ target: [inventoryCountItems.sessionId, inventoryCountItems.productId], set: values })
      .returning(item)
    return row!
  },

  async closeSession(id, notes) {
    const [row] = await tx.update(inventoryCountSessions)
      .set({ status: 'closed', closedAt: sql`now()`, closedBy: user, notes, updatedAt: sql`now()` })
      .where(and(eq(inventoryCountSessions.tenantId, tenant), eq(inventoryCountSessions.id, id), eq(inventoryCountSessions.status, 'open')))
      .returning({ closedAt: inventoryCountSessions.closedAt })
    return row?.closedAt ?? null
  },

  async lastPurchaseCost(productId, locationId) {
    const [row] = await tx.select({ cost: purchaseItems.costUnit }).from(purchaseItems)
      .innerJoin(purchases, eq(purchases.id, purchaseItems.purchaseId))
      .where(and(eq(purchaseItems.tenantId, tenant), eq(purchaseItems.productId, productId), eq(purchases.locationId, locationId)))
      .orderBy(desc(purchases.purchaseDate), desc(purchaseItems.createdAt)).limit(1)
    return row?.cost ?? null
  },

  async setProductActive(productId, active) {
    await tx.update(products).set({ active }).where(and(eq(products.tenantId, tenant), eq(products.id, productId)))
  }
})
